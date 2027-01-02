import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import {
  ModificationItemDecision,
  ModificationStatus,
  ModificationType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  RefundStatus,
  UserRoleType,
  VendorStatus,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import {
  asyncHandler,
  authenticate,
  canAccessVendorScope,
  hasPermission,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import {
  calculateDeliveryCharge,
  calculateDistanceKm,
  roundMoney,
} from '../../utils/geo';
import {
  canTransition,
  computeCommission,
  generateDeliveryOtp,
  generateOrderNumber,
  generateSubOrderNumber,
} from '../../utils/orderHelpers';
import { emitToRoom } from '../../services/socket.service';
import { notifyVendorNewOrder, sendNotification } from '../../services/notification.service';
import { autoAssignDeliveryPartner, getSettingNumber, wakeScheduler } from '../../services/scheduler.service';
import { logAudit } from '../../services/audit.service';

const router = Router();

const VENDOR_ORDER_INCLUDE = {
  items: { orderBy: { createdAt: 'asc' as const } },
  vendor: {
    select: {
      id: true,
      shopName: true,
      mobile: true,
      shopImageUrl: true,
      userId: true,
      location: true,
    },
  },
  order: {
    include: {
      customer: {
        include: {
          user: { select: { id: true, fullName: true, phone: true, email: true } },
        },
      },
      payments: true,
    },
  },
  statusHistory: { orderBy: { createdAt: 'asc' as const } },
  modifications: {
    include: { items: { orderBy: { createdAt: 'asc' as const } } },
    orderBy: { createdAt: 'desc' as const },
  },
  deliveryAssignments: {
    include: {
      deliveryPartner: {
        select: {
          id: true,
          fullName: true,
          mobile: true,
          vehicleType: true,
          vehicleRegistration: true,
          currentLatitude: true,
          currentLongitude: true,
          rating: true,
        },
      },
      trackingPoints: { orderBy: { recordedAt: 'desc' as const }, take: 25 },
    },
    orderBy: { createdAt: 'desc' as const },
  },
};

async function recalculateVendorOrderTotals(tx: any, vendorOrderId: string) {
  const vo = await tx.vendorOrder.findUniqueOrThrow({
    where: { id: vendorOrderId },
    include: { items: true, vendor: true },
  });

  const activeItems = vo.items.filter((i: any) => !i.isRemoved);
  const subtotal = roundMoney(activeItems.reduce((s: number, i: any) => s + Number(i.lineTotal), 0));
  const taxAmount = roundMoney(activeItems.reduce((s: number, i: any) => s + Number(i.taxAmount), 0));

  const rule =
    (await tx.commission.findFirst({ where: { scope: 'VENDOR', vendorId: vo.vendorId, isActive: true } })) ||
    (await tx.commission.findFirst({ where: { scope: 'GLOBAL', isActive: true } }));

  const commissionAmount = computeCommission(subtotal, rule);
  const totalAmount = roundMoney(Math.max(0, subtotal - vo.discountAmount + vo.deliveryCharge + vo.platformFee + taxAmount));
  const vendorPayableAmount = roundMoney(Math.max(0, subtotal - commissionAmount));

  return tx.vendorOrder.update({
    where: { id: vendorOrderId },
    data: {
      subtotal,
      taxAmount,
      commissionAmount,
      vendorPayableAmount,
      totalAmount,
    },
  });
}

// =========================================================
// CUSTOMER: Multi-Shop Transactional Checkout
// =========================================================
const checkoutSchema = z.object({
  addressId: z.string().min(1),
  paymentMethod: z.enum(['UPI', 'ONLINE', 'COD']),
  couponCode: z.string().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
});

router.post(
  '/checkout',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(checkoutSchema),
  asyncHandler(async (req, res) => {
    const customer = await prisma.customer.findUnique({
      where: { userId: req.user!.id },
      include: {
        user: true,
        cart: {
          include: {
            items: {
              include: {
                product: { include: { images: { orderBy: { sortOrder: 'asc' } }, vendor: { include: { location: true } } } },
                variant: true,
              },
            },
          },
        },
      },
    });

    if (!customer || !customer.cart || customer.cart.items.length === 0) {
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    const address = await prisma.customerAddress.findFirst({
      where: { id: req.body.addressId, customerId: customer.id },
    });
    if (!address) return res.status(404).json({ error: 'Selected delivery address not found.' });

    const platformFeeTotal = await getSettingNumber('platform_fee', 9);
    const vendorAcceptTimeoutSec = await getSettingNumber('vendor_order_timeout_sec', 180);
    const paymentMethod = req.body.paymentMethod as PaymentMethod;

    // Group cart items by vendor (multi-shop order splitting!)
    const byVendor = new Map<string, typeof customer.cart.items>();
    for (const item of customer.cart.items) {
      if (item.product.vendor.status !== VendorStatus.APPROVED) {
        return res.status(400).json({
          error: `Shop "${item.product.vendor.shopName}" is not currently accepting orders.`,
        });
      }
      const list = byVendor.get(item.product.vendorId) || [];
      list.push(item);
      byVendor.set(item.product.vendorId, list);
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Safely check & decrement stock for every item
      for (const item of customer.cart!.items) {
        if (item.variantId) {
          const updatedVariant = await tx.productVariant.updateMany({
            where: {
              id: item.variantId,
              isAvailable: true,
              stockQuantity: { gte: item.quantity },
            },
            data: { stockQuantity: { decrement: item.quantity } },
          });
          if (updatedVariant.count === 0) {
            throw Object.assign(
              new Error(`Insufficient stock for ${item.product.name} (${item.variant?.name}).`),
              { statusCode: 400 }
            );
          }
          await tx.inventory.updateMany({
            where: { variantId: item.variantId },
            data: { quantityOnHand: { decrement: item.quantity } },
          });
        } else {
          const updatedProduct = await tx.product.updateMany({
            where: {
              id: item.productId,
              isAvailable: true,
              stockQuantity: { gte: item.quantity },
            },
            data: { stockQuantity: { decrement: item.quantity } },
          });
          if (updatedProduct.count === 0) {
            throw Object.assign(
              new Error(`Insufficient stock for ${item.product.name}.`),
              { statusCode: 400 }
            );
          }
          await tx.inventory.updateMany({
            where: { productId: item.productId, variantId: null },
            data: { quantityOnHand: { decrement: item.quantity } },
          });
        }
        await tx.product.update({
          where: { id: item.productId },
          data: { totalSold: { increment: item.quantity } },
        });
      }

      // 2. Compute suborder totals
      const vendorEntries = Array.from(byVendor.entries());
      const globalSubtotal = roundMoney(
        customer.cart!.items.reduce(
          (s, i) => s + (i.variant ? i.variant.sellingPrice : i.product.sellingPrice) * i.quantity,
          0
        )
      );

      // Coupon validation
      let totalDiscount = 0;
      let appliedCoupon: any = null;
      if (req.body.couponCode) {
        const code = String(req.body.couponCode).trim().toUpperCase();
        const now = new Date();
        const coupon = await tx.coupon.findFirst({
          where: { code, isActive: true, startsAt: { lte: now }, expiresAt: { gt: now } },
        });
        if (coupon && globalSubtotal >= coupon.minOrderValue) {
          const uses = await tx.couponUsage.count({
            where: { couponId: coupon.id, customerId: customer.id },
          });
          if (
            uses < coupon.usageLimitPerUser &&
            (!coupon.usageLimitTotal || coupon.usedCount < coupon.usageLimitTotal)
          ) {
            totalDiscount =
              coupon.discountType === 'FIXED'
                ? coupon.discountValue
                : (globalSubtotal * coupon.discountValue) / 100;
            if (coupon.maxDiscountAmount) totalDiscount = Math.min(totalDiscount, coupon.maxDiscountAmount);
            totalDiscount = roundMoney(Math.min(totalDiscount, globalSubtotal));
            appliedCoupon = coupon;
          }
        }
      }

      const globalRule = await tx.commission.findFirst({ where: { scope: 'GLOBAL', isActive: true } });
      const perVendorPlatformFee = roundMoney(platformFeeTotal / vendorEntries.length);

      let orderDeliveryTotal = 0;
      let orderTaxTotal = 0;
      let orderGrandTotal = 0;

      const orderNumber = generateOrderNumber();

      // Create parent Order shell
      const parentOrder = await tx.order.create({
        data: {
          orderNumber,
          customerId: customer.id,
          addressId: address.id,
          deliveryAddress: {
            label: address.label,
            addressLine1: address.addressLine1,
            addressLine2: address.addressLine2,
            landmark: address.landmark,
            city: address.city,
            district: address.district,
            state: address.state,
            postalCode: address.postalCode,
            latitude: address.latitude,
            longitude: address.longitude,
          },
          subtotal: globalSubtotal,
          discountAmount: totalDiscount,
          couponCode: appliedCoupon?.code ?? null,
          deliveryCharge: 0,
          platformFee: platformFeeTotal,
          taxAmount: 0,
          totalAmount: 0,
          paymentMethod,
          paymentStatus: paymentMethod === PaymentMethod.COD ? PaymentStatus.PENDING : PaymentStatus.CAPTURED,
          notes: req.body.notes ?? null,
        },
      });

      const createdVendorOrders: any[] = [];

      for (let idx = 0; idx < vendorEntries.length; idx++) {
        const [vendorId, items] = vendorEntries[idx];
        const vendor = items[0].product.vendor;
        const dist = vendor.location
          ? calculateDistanceKm(address.latitude, address.longitude, vendor.location.latitude, vendor.location.longitude)
          : 2.0;
        const deliveryCharge = calculateDeliveryCharge(dist, vendor.baseDeliveryCharge);
        const subtotal = roundMoney(
          items.reduce((s, i) => s + (i.variant ? i.variant.sellingPrice : i.product.sellingPrice) * i.quantity, 0)
        );
        const taxAmount = roundMoney(
          items.reduce((s, i) => {
            const p = (i.variant ? i.variant.sellingPrice : i.product.sellingPrice) * i.quantity;
            return s + (p * i.product.taxPercent) / 100;
          }, 0)
        );
        const proportionalDiscount =
          globalSubtotal > 0 ? roundMoney((subtotal / globalSubtotal) * totalDiscount) : 0;

        const vendorRule =
          (await tx.commission.findFirst({ where: { scope: 'VENDOR', vendorId, isActive: true } })) ||
          globalRule;
        const commissionAmount = computeCommission(subtotal, vendorRule);
        const vendorPayableAmount = roundMoney(Math.max(0, subtotal - commissionAmount));
        const totalAmount = roundMoney(Math.max(0, subtotal - proportionalDiscount + deliveryCharge + perVendorPlatformFee + taxAmount));
        const deliveryEarning = roundMoney(Math.max(25, deliveryCharge * 0.85));

        orderDeliveryTotal = roundMoney(orderDeliveryTotal + deliveryCharge);
        orderTaxTotal = roundMoney(orderTaxTotal + taxAmount);
        orderGrandTotal = roundMoney(orderGrandTotal + totalAmount);

        const vo = await tx.vendorOrder.create({
          data: {
            orderId: parentOrder.id,
            vendorId,
            subOrderNumber: generateSubOrderNumber(orderNumber, idx),
            status: OrderStatus.VENDOR_NOTIFIED,
            subtotal,
            originalSubtotal: subtotal,
            discountAmount: proportionalDiscount,
            deliveryCharge,
            platformFee: perVendorPlatformFee,
            taxAmount,
            commissionAmount,
            vendorPayableAmount,
            deliveryEarning,
            totalAmount,
            originalTotalAmount: totalAmount,
            distanceKm: dist,
            deliveryOtp: generateDeliveryOtp(),
            vendorNotifiedAt: new Date(),
            vendorNotifyRetries: 1,
            vendorTimeoutAt: new Date(Date.now() + vendorAcceptTimeoutSec * 1000),
            items: {
              create: items.map((i) => {
                const unitPrice = i.variant ? i.variant.sellingPrice : i.product.sellingPrice;
                const lineTotal = roundMoney(unitPrice * i.quantity);
                const itemTax = roundMoney((lineTotal * i.product.taxPercent) / 100);
                return {
                  productId: i.productId,
                  variantId: i.variantId,
                  productName: i.product.name,
                  variantName: i.variant?.name ?? null,
                  sku: i.variant?.sku || i.product.sku,
                  imageUrl: i.variant?.imageUrl || i.product.images[0]?.url || null,
                  originalPrice: unitPrice,
                  originalQty: i.quantity,
                  unitPrice,
                  quantity: i.quantity,
                  taxPercent: i.product.taxPercent,
                  taxAmount: itemTax,
                  lineTotal,
                };
              }),
            },
            statusHistory: {
              createMany: {
                data: [
                  { fromStatus: null, toStatus: OrderStatus.ORDER_PLACED, actorUserId: req.user!.id, actorRole: 'CUSTOMER', note: 'Customer placed order' },
                  {
                    fromStatus: OrderStatus.ORDER_PLACED,
                    toStatus: OrderStatus.VENDOR_NOTIFIED,
                    actorRole: 'SYSTEM',
                    note: 'Instant alert sent to vendor with custom RocketWheel sound',
                  },
                ],
              },
            },
          },
          include: { items: true, vendor: true },
        });

        createdVendorOrders.push(vo);
      }

      const finalOrder = await tx.order.update({
        where: { id: parentOrder.id },
        data: {
          deliveryCharge: orderDeliveryTotal,
          taxAmount: orderTaxTotal,
          totalAmount: orderGrandTotal,
        },
      });

      // Record payment transaction
      await tx.payment.create({
        data: {
          orderId: parentOrder.id,
          provider: paymentMethod === PaymentMethod.COD ? 'COD' : 'RAZORPAY',
          providerOrderId: paymentMethod === PaymentMethod.COD ? null : `rzp_ord_${orderNumber}`,
          providerPaymentId: paymentMethod === PaymentMethod.COD ? null : `rzp_pay_${Date.now()}`,
          method: paymentMethod,
          amount: orderGrandTotal,
          status: paymentMethod === PaymentMethod.COD ? PaymentStatus.PENDING : PaymentStatus.CAPTURED,
          paidAt: paymentMethod === PaymentMethod.COD ? null : new Date(),
        },
      });

      // Track coupon usage
      if (appliedCoupon) {
        await tx.couponUsage.create({
          data: {
            couponId: appliedCoupon.id,
            customerId: customer.id,
            orderId: parentOrder.id,
            discount: totalDiscount,
          },
        });
        await tx.coupon.update({
          where: { id: appliedCoupon.id },
          data: { usedCount: { increment: 1 } },
        });
      }

      // Clear customer cart
      await tx.cartItem.deleteMany({ where: { cartId: customer.cart!.id } });

      return { finalOrder, createdVendorOrders };
    });

    // Fire instant notifications + custom sound alerts to every vendor in this multi-shop order
    for (const vo of result.createdVendorOrders) {
      await notifyVendorNewOrder(vo.vendorId, vo.vendor.userId, {
        vendorOrderId: vo.id,
        orderId: result.finalOrder.id,
        orderNumber: result.finalOrder.orderNumber,
        subOrderNumber: vo.subOrderNumber,
        customerName: customer.user.fullName,
        customerPhone: customer.user.phone,
        deliveryAddressSummary: `${address.addressLine1}, ${address.city}`,
        totalAmount: vo.totalAmount,
        itemCount: vo.items.length,
        items: vo.items.map((it: any) => ({
          productName: it.productName,
          variantName: it.variantName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          lineTotal: it.lineTotal,
        })),
      });
    }
    if (result.createdVendorOrders.length > 0) {
      wakeScheduler();
    }

    await sendNotification({
      userId: req.user!.id,
      title: 'Order Placed Successfully!',
      body: `Order ${result.finalOrder.orderNumber} split across ${result.createdVendorOrders.length} shop(s). Total ₹${result.finalOrder.totalAmount}.`,
      event: 'CUSTOMER_ORDER_CONFIRMED',
      payload: { orderId: result.finalOrder.id, orderNumber: result.finalOrder.orderNumber },
    });

    res.status(201).json({
      order: result.finalOrder,
      vendorOrders: result.createdVendorOrders,
    });
  })
);

// =========================================================
// CUSTOMER: My Orders
// =========================================================
router.get(
  '/my-orders',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await prisma.customer.findUnique({ where: { userId: req.user!.id } });
    if (!customer) return res.json([]);
    const orders = await prisma.order.findMany({
      where: { customerId: customer.id },
      include: {
        payments: true,
        refunds: true,
        vendorOrders: {
          include: {
            items: true,
            vendor: { select: { id: true, shopName: true, shopImageUrl: true, mobile: true, location: true } },
            modifications: { include: { items: true }, orderBy: { createdAt: 'desc' } },
            statusHistory: { orderBy: { createdAt: 'asc' } },
            deliveryAssignments: {
              include: {
                deliveryPartner: {
                  select: {
                    id: true,
                    fullName: true,
                    mobile: true,
                    vehicleType: true,
                    currentLatitude: true,
                    currentLongitude: true,
                  },
                },
                trackingPoints: { orderBy: { recordedAt: 'desc' }, take: 20 },
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(orders);
  })
);

// =========================================================
// VENDOR: List Own Incoming/Active/Past Suborders
// =========================================================
router.get(
  '/vendor',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? (req.query.status as OrderStatus) : undefined;
    const vendorOrders = await prisma.vendorOrder.findMany({
      where: {
        vendorId: req.user!.vendorId!,
        ...(status ? { status } : {}),
      },
      include: VENDOR_ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    res.json(vendorOrders);
  })
);

// =========================================================
// ADMIN: List All Vendor Orders (with sub-admin scope check)
// =========================================================
router.get(
  '/admin',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.user!.role !== UserRoleType.SUPER_ADMIN && !hasPermission(req.user!, 'ORDERS', 'VIEW')) {
      return res.status(403).json({ error: 'Forbidden: missing ORDERS:VIEW permission' });
    }
    const status = typeof req.query.status === 'string' && req.query.status ? (req.query.status as OrderStatus) : undefined;
    const group = typeof req.query.group === 'string' ? req.query.group : '';
    const vendorId = typeof req.query.vendorId === 'string' && req.query.vendorId ? req.query.vendorId : undefined;
    const partnerId = typeof req.query.partnerId === 'string' && req.query.partnerId ? req.query.partnerId : undefined;
    const paymentStatus = typeof req.query.paymentStatus === 'string' && req.query.paymentStatus ? (req.query.paymentStatus as PaymentStatus) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const fromDate = typeof req.query.fromDate === 'string' && req.query.fromDate ? new Date(req.query.fromDate) : undefined;
    const toDate = typeof req.query.toDate === 'string' && req.query.toDate ? new Date(`${req.query.toDate}T23:59:59.999Z`) : undefined;
    const withMeta = req.query.withMeta === 'true';

    const allScopedRaw = await prisma.vendorOrder.findMany({
      where: {
        ...(vendorId ? { vendorId } : {}),
        ...(paymentStatus ? { order: { paymentStatus } } : {}),
        ...(fromDate || toDate ? { createdAt: { ...(fromDate ? { gte: fromDate } : {}), ...(toDate ? { lte: toDate } : {}) } } : {}),
      },
      include: VENDOR_ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });

    const scopedAll = allScopedRaw.filter((vo) =>
      canAccessVendorScope(req.user!, vo.vendorId, vo.vendor.location?.city, vo.vendor.location?.state)
    );

    const GROUP_MAP: Record<string, OrderStatus[]> = {
      new: [OrderStatus.ORDER_PLACED, OrderStatus.PAYMENT_PENDING, OrderStatus.PAYMENT_CONFIRMED, OrderStatus.VENDOR_NOTIFIED],
      accepted: [OrderStatus.ACCEPTED_BY_VENDOR, OrderStatus.AWAITING_CUSTOMER_APPROVAL, OrderStatus.CONFIRMED, OrderStatus.PREPARING],
      ready: [OrderStatus.READY_FOR_PICKUP, OrderStatus.DELIVERY_PARTNER_ASSIGNED],
      picked_up: [OrderStatus.PICKED_UP, OrderStatus.ON_THE_WAY],
      delivered: [OrderStatus.DELIVERED],
      cancelled: [OrderStatus.CANCELLED, OrderStatus.REJECTED_BY_VENDOR, OrderStatus.REFUND_INITIATED, OrderStatus.REFUNDED],
    };

    const statusCounts = {
      all: scopedAll.length,
      new: scopedAll.filter((o) => GROUP_MAP.new.includes(o.status)).length,
      accepted: scopedAll.filter((o) => GROUP_MAP.accepted.includes(o.status)).length,
      ready: scopedAll.filter((o) => GROUP_MAP.ready.includes(o.status)).length,
      picked_up: scopedAll.filter((o) => GROUP_MAP.picked_up.includes(o.status)).length,
      delivered: scopedAll.filter((o) => GROUP_MAP.delivered.includes(o.status)).length,
      cancelled: scopedAll.filter((o) => GROUP_MAP.cancelled.includes(o.status)).length,
    };

    const filtered = scopedAll.filter((vo) => {
      if (status && vo.status !== status) return false;
      if (group && GROUP_MAP[group] && !GROUP_MAP[group].includes(vo.status)) return false;
      if (partnerId && !vo.deliveryAssignments.some((a) => a.deliveryPartnerId === partnerId)) return false;
      if (search) {
        const hay = `${vo.subOrderNumber} ${vo.order?.orderNumber || ''} ${vo.order?.customer?.user?.fullName || ''} ${vo.order?.customer?.user?.phone || ''} ${vo.vendor?.shopName || ''}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    if (withMeta) return res.json({ orders: filtered, statusCounts });
    res.json(filtered);
  })
);

// Get single VendorOrder detail (role-authorized)
router.get(
  '/vendor-orders/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const vo = await prisma.vendorOrder.findUnique({
      where: { id: req.params.id },
      include: VENDOR_ORDER_INCLUDE,
    });
    if (!vo) return res.status(404).json({ error: 'Order not found.' });

    const u = req.user!;
    const allowed =
      u.role === UserRoleType.SUPER_ADMIN ||
      (u.role === UserRoleType.SUB_ADMIN &&
        hasPermission(u, 'ORDERS', 'VIEW') &&
        canAccessVendorScope(u, vo.vendorId, vo.vendor.location?.city, vo.vendor.location?.state)) ||
      (u.role === UserRoleType.VENDOR && u.vendorId === vo.vendorId) ||
      (u.role === UserRoleType.CUSTOMER && vo.order.customerId === u.customerId) ||
      (u.role === UserRoleType.DELIVERY_PARTNER &&
        vo.deliveryAssignments.some((a) => a.deliveryPartnerId === u.deliveryPartnerId));

    if (!allowed) return res.status(403).json({ error: 'Forbidden: unauthorized order access.' });
    res.json(vo);
  })
);

// =========================================================
// VENDOR: Acknowledge / Accept / Reject Incoming Order
// =========================================================
router.post(
  '/vendor-orders/:id/acknowledge',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  asyncHandler(async (req, res) => {
    const vo = await prisma.vendorOrder.findFirst({
      where: { id: req.params.id, vendorId: req.user!.vendorId! },
    });
    if (!vo) return res.status(404).json({ error: 'Order not found.' });
    await prisma.vendorOrder.update({
      where: { id: vo.id },
      data: { vendorAckAt: new Date() },
    });
    res.json({ ok: true });
  })
);

router.post(
  '/vendor-orders/:id/respond',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  validateBody(
    z.object({
      action: z.enum(['ACCEPT', 'REJECT']),
      reason: z.string().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const vo = await prisma.vendorOrder.findFirst({
      where: { id: req.params.id, vendorId: req.user!.vendorId! },
      include: { order: { include: { customer: true } }, vendor: true, items: true },
    });
    if (!vo) return res.status(404).json({ error: 'Order not found.' });

    const { action, reason } = req.body;
    if (action === 'ACCEPT') {
      const updated = await prisma.vendorOrder.update({
        where: { id: vo.id },
        data: {
          status: OrderStatus.ACCEPTED_BY_VENDOR,
          vendorAckAt: new Date(),
          acceptedAt: new Date(),
          statusHistory: {
            create: {
              fromStatus: vo.status,
              toStatus: OrderStatus.ACCEPTED_BY_VENDOR,
              actorUserId: req.user!.id,
              actorRole: 'VENDOR',
              note: 'Vendor accepted incoming order',
            },
          },
        },
        include: VENDOR_ORDER_INCLUDE,
      });

      await sendNotification({
        userId: vo.order.customer.userId,
        title: `${vo.vendor.shopName} accepted your order`,
        body: `Order ${vo.subOrderNumber} has been accepted and is being reviewed for packing.`,
        event: 'VENDOR_ORDER_ACCEPTED',
        payload: { orderId: vo.orderId, vendorOrderId: vo.id },
      });

      emitToRoom(`order:${vo.orderId}`, 'order:status_updated', {
        vendorOrderId: vo.id,
        status: OrderStatus.ACCEPTED_BY_VENDOR,
      });
      emitToRoom(`vendor:${vo.vendorId}`, 'vendor:order_acknowledged', { vendorOrderId: vo.id });
      emitToRoom('admin:all', 'admin:order_event', { type: 'ACCEPTED', vendorOrderId: vo.id });

      return res.json(updated);
    }

    // REJECT: restore stock & initiate refund if paid online
    const updated = await prisma.$transaction(async (tx) => {
      for (const item of vo.items) {
        if (item.variantId) {
          await tx.productVariant.update({
            where: { id: item.variantId },
            data: { stockQuantity: { increment: item.quantity } },
          });
        } else {
          await tx.product.update({
            where: { id: item.productId },
            data: { stockQuantity: { increment: item.quantity } },
          });
        }
      }

      if (vo.order.paymentMethod !== PaymentMethod.COD && vo.order.paymentStatus === PaymentStatus.CAPTURED) {
        await tx.refund.create({
          data: {
            orderId: vo.orderId,
            vendorOrderId: vo.id,
            amount: vo.totalAmount,
            reason: reason || 'Vendor rejected order',
            isPartial: true,
            status: RefundStatus.INITIATED,
            initiatedById: req.user!.id,
          },
        });
      }

      return tx.vendorOrder.update({
        where: { id: vo.id },
        data: {
          status: OrderStatus.REJECTED_BY_VENDOR,
          vendorAckAt: new Date(),
          rejectedAt: new Date(),
          rejectionReason: reason || 'Items currently unavailable',
          statusHistory: {
            create: {
              fromStatus: vo.status,
              toStatus: OrderStatus.REJECTED_BY_VENDOR,
              actorUserId: req.user!.id,
              actorRole: 'VENDOR',
              note: reason || 'Vendor rejected order',
            },
          },
        },
        include: VENDOR_ORDER_INCLUDE,
      });
    });

    await sendNotification({
      userId: vo.order.customer.userId,
      title: `Order Rejected by ${vo.vendor.shopName}`,
      body: `Order ${vo.subOrderNumber} could not be fulfilled (${reason || 'unavailable'}). Refund initiated if prepaid.`,
      event: 'VENDOR_ORDER_REJECTED',
      payload: { orderId: vo.orderId, vendorOrderId: vo.id },
    });

    emitToRoom(`order:${vo.orderId}`, 'order:status_updated', {
      vendorOrderId: vo.id,
      status: OrderStatus.REJECTED_BY_VENDOR,
    });
    emitToRoom(`vendor:${vo.vendorId}`, 'vendor:order_acknowledged', { vendorOrderId: vo.id });

    res.json(updated);
  })
);

// =========================================================
// CRITICAL: VENDOR ORDER MODIFICATION SYSTEM
// Vendor proposes changes -> Customer MUST approve before packing!
// =========================================================
const modificationItemSchema = z.object({
  orderItemId: z.string().optional().nullable(),
  type: z.nativeEnum(ModificationType),
  replacementProductId: z.string().optional().nullable(),
  replacementVariantId: z.string().optional().nullable(),
  replacementProductName: z.string().optional().nullable(),
  replacementVariantName: z.string().optional().nullable(),
  replacementPrice: z.number().min(0).optional().nullable(),
  replacementQuantity: z.number().int().min(0).optional().nullable(),
  reason: z.string().max(250).optional().nullable(),
});

router.post(
  '/vendor-orders/:id/modifications',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  validateBody(
    z.object({
      vendorNote: z.string().max(400).optional().nullable(),
      items: z.array(modificationItemSchema).min(1),
    })
  ),
  asyncHandler(async (req, res) => {
    const vo = await prisma.vendorOrder.findFirst({
      where: { id: req.params.id, vendorId: req.user!.vendorId! },
      include: { items: true, order: { include: { customer: true } }, vendor: true },
    });
    if (!vo) return res.status(404).json({ error: 'Order not found.' });
    if (
      vo.status === OrderStatus.PREPARING ||
      vo.status === OrderStatus.READY_FOR_PICKUP ||
      vo.status === OrderStatus.PICKED_UP ||
      vo.status === OrderStatus.DELIVERED ||
      vo.status === OrderStatus.CANCELLED
    ) {
      return res.status(400).json({ error: 'Order can no longer be modified at this stage.' });
    }

    const modTimeoutSec = await getSettingNumber('customer_mod_timeout_sec', 300);

    // Estimate proposed total accurately
    let deltaSubtotal = 0;
    const enrichedItems = req.body.items.map((mi: any) => {
      const orig = mi.orderItemId ? vo.items.find((x) => x.id === mi.orderItemId) : null;
      const origLine = orig ? orig.lineTotal : 0;
      let newLine = 0;
      if (mi.type === 'REMOVE_ITEM' || mi.type === 'MARK_UNAVAILABLE') {
        newLine = 0;
      } else if (mi.type === 'ADD_REPLACEMENT') {
        newLine = roundMoney((mi.replacementPrice ?? 0) * (mi.replacementQuantity ?? 1));
      } else {
        newLine = roundMoney(
          (mi.replacementPrice ?? orig?.unitPrice ?? 0) * (mi.replacementQuantity ?? orig?.quantity ?? 1)
        );
      }
      deltaSubtotal += newLine - origLine;
      return {
        orderItemId: orig?.id ?? null,
        type: mi.type,
        originalProductName: orig?.productName ?? null,
        originalVariantName: orig?.variantName ?? null,
        originalPrice: orig?.unitPrice ?? null,
        originalQuantity: orig?.quantity ?? null,
        replacementProductId: mi.replacementProductId ?? null,
        replacementVariantId: mi.replacementVariantId ?? null,
        replacementProductName: mi.replacementProductName ?? null,
        replacementVariantName: mi.replacementVariantName ?? null,
        replacementPrice: mi.replacementPrice ?? null,
        replacementQuantity: mi.replacementQuantity ?? null,
        reason: mi.reason ?? null,
        customerDecision: ModificationItemDecision.PENDING,
      };
    });

    const proposedTotal = roundMoney(Math.max(0, vo.totalAmount + deltaSubtotal));

    const modification = await prisma.$transaction(async (tx) => {
      const mod = await tx.orderModification.create({
        data: {
          vendorOrderId: vo.id,
          requestedByUserId: req.user!.id,
          status: ModificationStatus.PENDING_CUSTOMER_APPROVAL,
          vendorNote: req.body.vendorNote ?? null,
          previousTotal: vo.totalAmount,
          proposedTotal,
          expiresAt: new Date(Date.now() + modTimeoutSec * 1000),
          items: { create: enrichedItems },
        },
        include: { items: true },
      });

      await tx.vendorOrder.update({
        where: { id: vo.id },
        data: {
          status: OrderStatus.AWAITING_CUSTOMER_APPROVAL,
          hasPendingMod: true,
          statusHistory: {
            create: {
              fromStatus: vo.status,
              toStatus: OrderStatus.AWAITING_CUSTOMER_APPROVAL,
              actorUserId: req.user!.id,
              actorRole: 'VENDOR',
              note: `Vendor proposed ${enrichedItems.length} item modification(s). Awaiting customer approval.`,
            },
          },
        },
      });

      return mod;
    });
    wakeScheduler();

    await sendNotification({
      userId: vo.order.customer.userId,
      title: `Action Required: ${vo.vendor.shopName} suggested changes`,
      body: `Order ${vo.subOrderNumber}: Please review ${enrichedItems.length} item update(s). New total ₹${proposedTotal}.`,
      event: 'MODIFICATION_APPROVAL_REQUEST',
      payload: {
        orderId: vo.orderId,
        vendorOrderId: vo.id,
        modificationId: modification.id,
        previousTotal: vo.totalAmount,
        proposedTotal,
      },
    });

    emitToRoom(`order:${vo.orderId}`, 'order:modification_requested', {
      vendorOrderId: vo.id,
      modification,
    });
    emitToRoom(`customer:${vo.order.customerId}`, 'order:modification_requested', {
      orderId: vo.orderId,
      vendorOrderId: vo.id,
      shopName: vo.vendor.shopName,
      subOrderNumber: vo.subOrderNumber,
      modification,
    });

    res.status(201).json(modification);
  })
);

// Customer responds to modification (accept all, reject all, or individual item decisions)
router.post(
  '/modifications/:modId/respond',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(
    z.object({
      action: z.enum(['ACCEPT_ALL', 'REJECT_ALL', 'ITEM_DECISIONS']),
      customerNote: z.string().max(400).optional().nullable(),
      decisions: z
        .array(
          z.object({
            modificationItemId: z.string(),
            decision: z.enum(['APPROVED', 'REJECTED', 'REMOVAL_APPROVED', 'ALTERNATIVE_REQUESTED']),
            note: z.string().optional().nullable(),
          })
        )
        .optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const mod = await prisma.orderModification.findUnique({
      where: { id: req.params.modId },
      include: {
        items: true,
        vendorOrder: {
          include: { items: true, order: { include: { customer: true } }, vendor: true },
        },
      },
    });
    if (!mod) return res.status(404).json({ error: 'Modification request not found.' });
    if (mod.vendorOrder.order.customer.userId !== req.user!.id) {
      return res.status(403).json({ error: 'Forbidden: not your order.' });
    }
    if (mod.status !== ModificationStatus.PENDING_CUSTOMER_APPROVAL) {
      return res.status(400).json({ error: 'This modification has already been responded to.' });
    }

    const { action, customerNote, decisions } = req.body;
    const prevTotal = mod.vendorOrder.totalAmount;

    const result = await prisma.$transaction(async (tx) => {
      let approvedCount = 0;
      let rejectedCount = 0;
      let needsAlternative = false;

      for (const mi of mod.items) {
        let decision: ModificationItemDecision = ModificationItemDecision.REJECTED;
        let altNote: string | null = null;

        if (action === 'ACCEPT_ALL') {
          decision =
            mi.type === ModificationType.REMOVE_ITEM || mi.type === ModificationType.MARK_UNAVAILABLE
              ? ModificationItemDecision.REMOVAL_APPROVED
              : ModificationItemDecision.APPROVED;
        } else if (action === 'REJECT_ALL') {
          decision = ModificationItemDecision.REJECTED;
        } else {
          const found = decisions?.find((d: any) => d.modificationItemId === mi.id);
          decision = (found?.decision as ModificationItemDecision) || ModificationItemDecision.REJECTED;
          altNote = found?.note ?? null;
        }

        await tx.orderModificationItem.update({
          where: { id: mi.id },
          data: {
            customerDecision: decision,
            customerAlternativeNote: altNote,
            decidedAt: new Date(),
          },
        });

        // Apply approved changes to OrderItem while preserving originalPrice & originalQty!
        if (decision === ModificationItemDecision.REMOVAL_APPROVED && mi.orderItemId) {
          await tx.orderItem.update({
            where: { id: mi.orderItemId },
            data: { isRemoved: true, isUnavailable: true, lineTotal: 0, taxAmount: 0, quantity: 0 },
          });
          approvedCount++;
        } else if (decision === ModificationItemDecision.APPROVED) {
          if (mi.type === ModificationType.ADD_REPLACEMENT) {
            const qty = mi.replacementQuantity || 1;
            const unitPrice = mi.replacementPrice || 0;
            const lineTotal = roundMoney(qty * unitPrice);
            await tx.orderItem.create({
              data: {
                vendorOrderId: mod.vendorOrderId,
                productId: mi.replacementProductId || mod.vendorOrder.items[0].productId,
                variantId: mi.replacementVariantId ?? null,
                productName: mi.replacementProductName || 'Replacement Item',
                variantName: mi.replacementVariantName ?? null,
                sku: `REP-${Date.now().toString(36).toUpperCase()}`,
                originalPrice: unitPrice,
                originalQty: 0,
                unitPrice,
                quantity: qty,
                lineTotal,
                isReplacement: true,
              },
            });
          } else if (mi.orderItemId) {
            const origItem = mod.vendorOrder.items.find((x) => x.id === mi.orderItemId);
            const qty = mi.replacementQuantity ?? origItem?.quantity ?? 1;
            const unitPrice = mi.replacementPrice ?? origItem?.unitPrice ?? 0;
            const lineTotal = roundMoney(qty * unitPrice);
            const taxAmount = roundMoney((lineTotal * (origItem?.taxPercent || 0)) / 100);
            await tx.orderItem.update({
              where: { id: mi.orderItemId },
              data: {
                productName: mi.replacementProductName || origItem?.productName,
                variantName: mi.replacementVariantName ?? origItem?.variantName,
                unitPrice,
                quantity: qty,
                lineTotal,
                taxAmount,
                isReplacement: Boolean(mi.replacementProductId || mi.replacementProductName),
              },
            });
          }
          approvedCount++;
        } else if (decision === ModificationItemDecision.ALTERNATIVE_REQUESTED) {
          needsAlternative = true;
          rejectedCount++;
        } else {
          rejectedCount++;
        }
      }

      const recalculated = await recalculateVendorOrderTotals(tx, mod.vendorOrderId);
      const modStatus =
        action === 'REJECT_ALL' || (approvedCount === 0 && !needsAlternative)
          ? ModificationStatus.REJECTED
          : approvedCount > 0 && rejectedCount > 0
          ? ModificationStatus.PARTIALLY_APPROVED
          : ModificationStatus.APPROVED;

      const updatedMod = await tx.orderModification.update({
        where: { id: mod.id },
        data: {
          status: modStatus,
          customerNote: customerNote ?? null,
          finalTotal: recalculated.totalAmount,
          respondedAt: new Date(),
        },
        include: { items: true },
      });

      const nextStatus = needsAlternative ? OrderStatus.ACCEPTED_BY_VENDOR : OrderStatus.CONFIRMED;
      await tx.vendorOrder.update({
        where: { id: mod.vendorOrderId },
        data: {
          hasPendingMod: false,
          status: nextStatus,
          statusHistory: {
            create: {
              fromStatus: OrderStatus.AWAITING_CUSTOMER_APPROVAL,
              toStatus: nextStatus,
              actorUserId: req.user!.id,
              actorRole: 'CUSTOMER',
              note: `Customer responded (${modStatus}). Total updated ₹${prevTotal} → ₹${recalculated.totalAmount}.`,
            },
          },
        },
      });

      // Automatic partial refund if prepaid order total decreased
      const diff = roundMoney(prevTotal - recalculated.totalAmount);
      if (
        diff > 0 &&
        mod.vendorOrder.order.paymentMethod !== PaymentMethod.COD &&
        mod.vendorOrder.order.paymentStatus === PaymentStatus.CAPTURED
      ) {
        await tx.refund.create({
          data: {
            orderId: mod.vendorOrder.orderId,
            vendorOrderId: mod.vendorOrderId,
            amount: diff,
            reason: `Approved order modification price difference (${mod.vendorOrder.subOrderNumber})`,
            isPartial: true,
            status: RefundStatus.INITIATED,
            initiatedById: req.user!.id,
          },
        });
      }

      return { updatedMod, recalculated, refundDiff: diff > 0 ? diff : 0 };
    });

    await sendNotification({
      userId: mod.vendorOrder.vendor.userId,
      title: `Customer responded to modification (${mod.vendorOrder.subOrderNumber})`,
      body: `Status: ${result.updatedMod.status.replace(/_/g, ' ')}. Final total ₹${result.recalculated.totalAmount}.`,
      event: 'MODIFICATION_RESPONDED',
      payload: { vendorOrderId: mod.vendorOrderId, modificationId: mod.id, status: result.updatedMod.status },
    });

    emitToRoom(`vendor:${mod.vendorOrder.vendorId}`, 'order:modification_responded', {
      vendorOrderId: mod.vendorOrderId,
      modification: result.updatedMod,
      newTotal: result.recalculated.totalAmount,
    });
    emitToRoom(`order:${mod.vendorOrder.orderId}`, 'order:status_updated', {
      vendorOrderId: mod.vendorOrderId,
      status: OrderStatus.CONFIRMED,
      newTotal: result.recalculated.totalAmount,
    });

    res.json(result);
  })
);

// =========================================================
// ORDER STATUS TRANSITION (Blocks packing if pending mod!)
// =========================================================
router.patch(
  '/vendor-orders/:id/status',
  authenticate,
  validateBody(
    z.object({
      status: z.nativeEnum(OrderStatus),
      note: z.string().max(300).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const vo = await prisma.vendorOrder.findUnique({
      where: { id: req.params.id },
      include: { vendor: true, order: { include: { customer: true } } },
    });
    if (!vo) return res.status(404).json({ error: 'Order not found.' });

    const isVendor = req.user!.role === UserRoleType.VENDOR && req.user!.vendorId === vo.vendorId;
    const isAdmin =
      req.user!.role === UserRoleType.SUPER_ADMIN ||
      (req.user!.role === UserRoleType.SUB_ADMIN && hasPermission(req.user!, 'ORDERS', 'EDIT'));
    if (!isVendor && !isAdmin) {
      return res.status(403).json({ error: 'Forbidden: cannot update order status.' });
    }

    const nextStatus = req.body.status as OrderStatus;

    // MANDATORY RULE: Cannot start final packing while modifications await customer approval!
    if (
      vo.hasPendingMod &&
      (nextStatus === OrderStatus.PREPARING || nextStatus === OrderStatus.READY_FOR_PICKUP)
    ) {
      return res.status(400).json({
        error: 'Cannot start packing while order modifications are awaiting customer approval.',
      });
    }

    if (!canTransition(vo.status, nextStatus) && req.user!.role !== UserRoleType.SUPER_ADMIN) {
      return res.status(400).json({
        error: `Invalid order status transition: ${vo.status} → ${nextStatus}`,
      });
    }

    const timeField: Record<string, Date> = {};
    if (nextStatus === OrderStatus.PREPARING) timeField.preparingAt = new Date();
    if (nextStatus === OrderStatus.READY_FOR_PICKUP) timeField.readyForPickupAt = new Date();
    if (nextStatus === OrderStatus.CANCELLED) timeField.cancelledAt = new Date();

    const updated = await prisma.vendorOrder.update({
      where: { id: vo.id },
      data: {
        status: nextStatus,
        ...timeField,
        ...(nextStatus === OrderStatus.CANCELLED ? { cancellationReason: req.body.note ?? 'Cancelled' } : {}),
        statusHistory: {
          create: {
            fromStatus: vo.status,
            toStatus: nextStatus,
            actorUserId: req.user!.id,
            actorRole: req.user!.role,
            note: req.body.note ?? null,
          },
        },
      },
      include: VENDOR_ORDER_INCLUDE,
    });

    // Trigger automatic intelligent delivery partner assignment when ready for pickup!
    if (nextStatus === OrderStatus.READY_FOR_PICKUP) {
      autoAssignDeliveryPartner(vo.id).catch((e) => console.error('[AUTO ASSIGN]', e));
    }

    await sendNotification({
      userId: vo.order.customer.userId,
      title: `Order Update: ${nextStatus.replace(/_/g, ' ')}`,
      body: `Your order ${vo.subOrderNumber} from ${vo.vendor.shopName} is now ${nextStatus.replace(/_/g, ' ').toLowerCase()}.`,
      event: 'ORDER_STATUS_UPDATED',
      payload: { orderId: vo.orderId, vendorOrderId: vo.id, status: nextStatus },
    });

    emitToRoom(`order:${vo.orderId}`, 'order:status_updated', {
      vendorOrderId: vo.id,
      status: nextStatus,
    });
    emitToRoom(`vendor:${vo.vendorId}`, 'order:status_updated', {
      vendorOrderId: vo.id,
      status: nextStatus,
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'ORDER_STATUS_CHANGE',
      module: 'ORDERS',
      entityType: 'VendorOrder',
      entityId: vo.id,
      details: { from: vo.status, to: nextStatus, note: req.body.note },
      ipAddress: req.ip,
    });

    res.json(updated);
  })
);

// Razorpay HMAC-verified webhook
router.post(
  '/webhooks/razorpay',
  asyncHandler(async (req, res) => {
    const signature = req.headers['x-razorpay-signature'] as string | undefined;
    if (!signature) return res.status(400).json({ error: 'Missing webhook signature.' });

    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_WEBHOOK_SECRET)
      .update(JSON.stringify(req.body))
      .digest('hex');

    if (signature !== expected) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    const entity = req.body?.payload?.payment?.entity;
    if (event === 'payment.captured' && entity?.order_id) {
      await prisma.payment.updateMany({
        where: { providerOrderId: entity.order_id },
        data: {
          status: PaymentStatus.CAPTURED,
          providerPaymentId: entity.id,
          paidAt: new Date(),
          rawPayload: req.body,
        },
      });
    }
    res.json({ received: true });
  })
);

export default router;
