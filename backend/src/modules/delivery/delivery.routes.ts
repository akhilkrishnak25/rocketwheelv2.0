import { Router } from 'express';
import { z } from 'zod';
import {
  DeliveryAssignmentStatus,
  DeliveryPartnerStatus,
  OrderStatus,
  PaymentStatus,
  UserRoleType,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  hasPermission,
  requirePermission,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import { autoAssignDeliveryPartner, wakeScheduler } from '../../services/scheduler.service';
import { emitToRoom } from '../../services/socket.service';
import { sendNotification } from '../../services/notification.service';
import { logAudit } from '../../services/audit.service';

const router = Router();

// =========================================================
// DELIVERY PARTNER SELF-SERVICE
// =========================================================
const registerSchema = z.object({
  fullName: z.string().min(2),
  mobile: z.string().min(8).max(20),
  email: z.string().email().optional().nullable(),
  address: z.string().min(5),
  idProofNumber: z.string().optional().nullable(),
  drivingLicenceNo: z.string().optional().nullable(),
  vehicleType: z.enum(['BIKE', 'SCOOTER', 'CYCLE', 'EV', 'AUTO']).default('BIKE'),
  vehicleRegistration: z.string().optional().nullable(),
  bankAccountName: z.string().optional().nullable(),
  bankAccountNumber: z.string().optional().nullable(),
  bankIfsc: z.string().optional().nullable(),
  upiId: z.string().optional().nullable(),
});

router.post(
  '/register',
  authenticate,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.deliveryPartner.findUnique({ where: { userId: req.user!.id } });
    if (existing) return res.status(409).json({ error: 'Delivery partner profile already exists.' });

    const partner = await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: req.user!.id }, data: { role: UserRoleType.DELIVERY_PARTNER } });
      return tx.deliveryPartner.create({
        data: {
          ...req.body,
          userId: req.user!.id,
          status: DeliveryPartnerStatus.SUBMITTED,
        },
      });
    });

    res.status(201).json(partner);
  })
);

router.get(
  '/me/dashboard',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({
      where: { userId: req.user!.id },
      include: {
        assignments: {
          include: {
            vendorOrder: {
              include: {
                vendor: { include: { location: true } },
                order: {
                  include: {
                    customer: { include: { user: { select: { fullName: true, phone: true } } } },
                  },
                },
                items: { where: { isRemoved: false } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        },
      },
    });
    if (!partner) return res.status(404).json({ error: 'Delivery partner profile not found.' });

    const todayStr = new Date().toISOString().slice(0, 10);
    const weekAgo = Date.now() - 7 * 86400000;

    const dailyEarnings = partner.assignments
      .filter((a) => a.status === 'DELIVERED' && a.deliveredAt && a.deliveredAt.toISOString().slice(0, 10) === todayStr)
      .reduce((s, a) => s + a.earningAmount, 0);

    const weeklyEarnings = partner.assignments
      .filter((a) => a.status === 'DELIVERED' && a.deliveredAt && a.deliveredAt.getTime() >= weekAgo)
      .reduce((s, a) => s + a.earningAmount, 0);

    res.json({
      partner: {
        id: partner.id,
        fullName: partner.fullName,
        mobile: partner.mobile,
        vehicleType: partner.vehicleType,
        vehicleRegistration: partner.vehicleRegistration,
        status: partner.status,
        isOnline: partner.isOnline,
        rating: partner.rating,
        totalDeliveries: partner.totalDeliveries,
        totalEarnings: partner.totalEarnings,
        availableBalance: partner.availableBalance,
        currentLatitude: partner.currentLatitude,
        currentLongitude: partner.currentLongitude,
      },
      offeredAssignments: partner.assignments.filter((a) => a.status === 'OFFERED'),
      activeAssignments: partner.assignments.filter((a) => a.status === 'ACCEPTED' || a.status === 'PICKED_UP'),
      completedAssignments: partner.assignments.filter((a) => a.status === 'DELIVERED'),
      dailyEarnings,
      weeklyEarnings,
    });
  })
);

router.patch(
  '/me/online',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ isOnline: z.boolean(), latitude: z.number().optional(), longitude: z.number().optional() })),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({ where: { userId: req.user!.id } });
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });
    if (partner.status !== DeliveryPartnerStatus.APPROVED && req.body.isOnline) {
      return res.status(403).json({ error: 'Admin approval is required before going online.' });
    }
    const updated = await prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: {
        isOnline: req.body.isOnline,
        ...(req.body.latitude != null ? { currentLatitude: req.body.latitude } : {}),
        ...(req.body.longitude != null ? { currentLongitude: req.body.longitude } : {}),
        lastLocationAt: new Date(),
      },
    });
    res.json(updated);
  })
);

router.post(
  '/me/location',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(
    z.object({
      latitude: z.number(),
      longitude: z.number(),
      assignmentId: z.string().optional().nullable(),
      heading: z.number().optional().nullable(),
      speed: z.number().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({ where: { userId: req.user!.id } });
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    await prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: {
        currentLatitude: req.body.latitude,
        currentLongitude: req.body.longitude,
        lastLocationAt: new Date(),
      },
    });

    if (req.body.assignmentId) {
      const assignment = await prisma.deliveryAssignment.findFirst({
        where: { id: req.body.assignmentId, deliveryPartnerId: partner.id },
        include: { vendorOrder: true },
      });
      if (assignment) {
        await prisma.deliveryTracking.create({
          data: {
            assignmentId: assignment.id,
            deliveryPartnerId: partner.id,
            latitude: req.body.latitude,
            longitude: req.body.longitude,
            heading: req.body.heading ?? null,
            speed: req.body.speed ?? null,
          },
        });
        emitToRoom(`order:${assignment.vendorOrder.orderId}`, 'delivery:location_update', {
          vendorOrderId: assignment.vendorOrderId,
          assignmentId: assignment.id,
          latitude: req.body.latitude,
          longitude: req.body.longitude,
          timestamp: new Date().toISOString(),
        });
      }
    }

    res.json({ ok: true });
  })
);

// Accept / Reject assignment offer
router.post(
  '/assignments/:id/respond',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ action: z.enum(['ACCEPT', 'REJECT']), reason: z.string().optional() })),
  asyncHandler(async (req, res) => {
    const assignment = await prisma.deliveryAssignment.findFirst({
      where: { id: req.params.id, deliveryPartnerId: req.user!.deliveryPartnerId! },
      include: { vendorOrder: { include: { vendor: true, order: { include: { customer: true } } } } },
    });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
    if (assignment.status !== DeliveryAssignmentStatus.OFFERED) {
      return res.status(400).json({ error: 'Assignment is no longer pending.' });
    }

    if (req.body.action === 'REJECT') {
      await prisma.deliveryAssignment.update({
        where: { id: assignment.id },
        data: { status: DeliveryAssignmentStatus.REJECTED, rejectionReason: req.body.reason ?? null, respondedAt: new Date() },
      });
      // Automatically reassign to next closest partner!
      const prev = await prisma.deliveryAssignment.findMany({
        where: { vendorOrderId: assignment.vendorOrderId },
        select: { deliveryPartnerId: true },
      });
      autoAssignDeliveryPartner(assignment.vendorOrderId, prev.map((x) => x.deliveryPartnerId)).catch(() => {});
      return res.json({ status: 'REJECTED', reassigned: true });
    }

    // Ensure order isn't cancelled
    if (assignment.vendorOrder.status === OrderStatus.CANCELLED) {
      return res.status(400).json({ error: 'Order has been cancelled.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const a = await tx.deliveryAssignment.update({
        where: { id: assignment.id },
        data: { status: DeliveryAssignmentStatus.ACCEPTED, respondedAt: new Date() },
      });
      await tx.vendorOrder.update({
        where: { id: assignment.vendorOrderId },
        data: {
          status: OrderStatus.DELIVERY_PARTNER_ASSIGNED,
          statusHistory: {
            create: {
              fromStatus: assignment.vendorOrder.status,
              toStatus: OrderStatus.DELIVERY_PARTNER_ASSIGNED,
              actorUserId: req.user!.id,
              actorRole: 'DELIVERY_PARTNER',
              note: 'Delivery partner accepted assignment',
            },
          },
        },
      });
      return a;
    });

    await sendNotification({
      userId: assignment.vendorOrder.order.customer.userId,
      title: 'Delivery Partner Assigned',
      body: `A RocketWheel partner is heading to ${assignment.vendorOrder.vendor.shopName} to pick up your order.`,
      event: 'DELIVERY_PARTNER_ASSIGNED',
      payload: { orderId: assignment.vendorOrder.orderId, vendorOrderId: assignment.vendorOrderId },
    });

    emitToRoom(`order:${assignment.vendorOrder.orderId}`, 'order:status_updated', {
      vendorOrderId: assignment.vendorOrderId,
      status: OrderStatus.DELIVERY_PARTNER_ASSIGNED,
    });
    res.json(updated);
  })
);

// Confirm order pickup
router.post(
  '/assignments/:id/pickup',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const assignment = await prisma.deliveryAssignment.findFirst({
      where: { id: req.params.id, deliveryPartnerId: req.user!.deliveryPartnerId! },
      include: { vendorOrder: { include: { vendor: true, order: { include: { customer: true } } } } },
    });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
    if (assignment.status !== DeliveryAssignmentStatus.ACCEPTED) {
      return res.status(400).json({ error: 'Accept the assignment before confirming pickup.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const a = await tx.deliveryAssignment.update({
        where: { id: assignment.id },
        data: { status: DeliveryAssignmentStatus.PICKED_UP, pickedUpAt: new Date() },
      });
      await tx.vendorOrder.update({
        where: { id: assignment.vendorOrderId },
        data: {
          status: OrderStatus.ON_THE_WAY,
          pickedUpAt: new Date(),
          statusHistory: {
            createMany: {
              data: [
                { fromStatus: assignment.vendorOrder.status, toStatus: OrderStatus.PICKED_UP, actorUserId: req.user!.id, actorRole: 'DELIVERY_PARTNER', note: 'Picked up from shop' },
                { fromStatus: OrderStatus.PICKED_UP, toStatus: OrderStatus.ON_THE_WAY, actorUserId: req.user!.id, actorRole: 'DELIVERY_PARTNER', note: 'Out for delivery' },
              ],
            },
          },
        },
      });
      return a;
    });

    await sendNotification({
      userId: assignment.vendorOrder.order.customer.userId,
      title: 'Order Picked Up & On the Way!',
      body: `Order ${assignment.vendorOrder.subOrderNumber} is on the way. Share delivery OTP ${assignment.vendorOrder.deliveryOtp} upon arrival.`,
      event: 'ORDER_DISPATCHED',
      payload: { orderId: assignment.vendorOrder.orderId, vendorOrderId: assignment.vendorOrderId },
    });

    emitToRoom(`order:${assignment.vendorOrder.orderId}`, 'order:status_updated', {
      vendorOrderId: assignment.vendorOrderId,
      status: OrderStatus.ON_THE_WAY,
    });
    res.json(updated);
  })
);

// Verify delivery OTP & complete delivery (credits vendor & delivery partner ledger!)
router.post(
  '/assignments/:id/complete',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ otp: z.string().min(4).max(6) })),
  asyncHandler(async (req, res) => {
    const assignment = await prisma.deliveryAssignment.findFirst({
      where: { id: req.params.id, deliveryPartnerId: req.user!.deliveryPartnerId! },
      include: { vendorOrder: { include: { vendor: true, order: { include: { customer: true } } } } },
    });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
    if (assignment.status !== DeliveryAssignmentStatus.PICKED_UP) {
      return res.status(400).json({ error: 'Confirm order pickup first.' });
    }
    if (assignment.vendorOrder.deliveryOtp && assignment.vendorOrder.deliveryOtp !== req.body.otp.trim()) {
      return res.status(400).json({ error: 'Invalid delivery OTP. Please confirm with customer.' });
    }

    const vo = assignment.vendorOrder;
    await prisma.$transaction(async (tx) => {
      await tx.deliveryAssignment.update({
        where: { id: assignment.id },
        data: { status: DeliveryAssignmentStatus.DELIVERED, deliveredAt: new Date(), otpVerifiedAt: new Date() },
      });

      await tx.vendorOrder.update({
        where: { id: vo.id },
        data: {
          status: OrderStatus.DELIVERED,
          deliveredAt: new Date(),
          statusHistory: {
            create: {
              fromStatus: vo.status,
              toStatus: OrderStatus.DELIVERED,
              actorUserId: req.user!.id,
              actorRole: 'DELIVERY_PARTNER',
              note: 'Delivery verified via OTP and completed',
            },
          },
        },
      });

      // Mark COD payments captured on delivery
      if (vo.order.paymentMethod === 'COD') {
        await tx.payment.updateMany({
          where: { orderId: vo.orderId },
          data: { status: PaymentStatus.CAPTURED, paidAt: new Date() },
        });
        await tx.order.update({
          where: { id: vo.orderId },
          data: { paymentStatus: PaymentStatus.CAPTURED },
        });
      }

      // Credit vendor balance + record ledger entries
      await tx.vendor.update({
        where: { id: vo.vendorId },
        data: {
          totalSales: { increment: vo.subtotal },
          availableBalance: { increment: vo.vendorPayableAmount },
          pendingSettlement: { increment: vo.vendorPayableAmount },
        },
      });

      await tx.ledgerEntry.createMany({
        data: [
          {
            vendorId: vo.vendorId,
            vendorOrderId: vo.id,
            type: 'ORDER_CREDIT',
            amount: vo.subtotal,
            direction: 'CREDIT',
            description: `Order ${vo.subOrderNumber} subtotal`,
          },
          {
            vendorId: vo.vendorId,
            vendorOrderId: vo.id,
            type: 'COMMISSION_DEBIT',
            amount: vo.commissionAmount,
            direction: 'DEBIT',
            description: `Platform commission for ${vo.subOrderNumber}`,
          },
          {
            vendorOrderId: vo.id,
            type: 'DELIVERY_EARNING',
            amount: assignment.earningAmount,
            direction: 'CREDIT',
            description: `Delivery partner earning for ${vo.subOrderNumber}`,
          },
        ],
      });

      // Credit delivery partner
      await tx.deliveryPartner.update({
        where: { id: assignment.deliveryPartnerId },
        data: {
          totalDeliveries: { increment: 1 },
          totalEarnings: { increment: assignment.earningAmount },
          availableBalance: { increment: assignment.earningAmount },
        },
      });
    });

    await sendNotification({
      userId: vo.order.customer.userId,
      title: 'Order Delivered!',
      body: `Your order ${vo.subOrderNumber} from ${vo.vendor.shopName} has been delivered. Enjoy!`,
      event: 'ORDER_DELIVERED',
      payload: { orderId: vo.orderId, vendorOrderId: vo.id },
    });

    emitToRoom(`order:${vo.orderId}`, 'order:status_updated', {
      vendorOrderId: vo.id,
      status: OrderStatus.DELIVERED,
    });
    res.json({ message: 'Delivery completed successfully!' });
  })
);

// =========================================================
// ADMIN / VENDOR: Manage Delivery Partners & Manual Assignment
// =========================================================
router.get(
  '/partners',
  authenticate,
  asyncHandler(async (req, res) => {
    const canView =
      req.user!.role === UserRoleType.SUPER_ADMIN ||
      req.user!.role === UserRoleType.VENDOR ||
      hasPermission(req.user!, 'DELIVERY_PARTNERS', 'VIEW');
    if (!canView) return res.status(403).json({ error: 'Forbidden' });

    const partners = await prisma.deliveryPartner.findMany({
      where: { deletedAt: null },
      include: { _count: { select: { assignments: true } } },
      orderBy: [{ isOnline: 'desc' }, { createdAt: 'desc' }],
    });
    res.json(partners);
  })
);

router.patch(
  '/partners/:id/status',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'APPROVE'),
  validateBody(z.object({ status: z.nativeEnum(DeliveryPartnerStatus), rejectionReason: z.string().optional() })),
  asyncHandler(async (req, res) => {
    const updated = await prisma.deliveryPartner.update({
      where: { id: req.params.id },
      data: {
        status: req.body.status,
        rejectionReason: req.body.status === 'REJECTED' ? req.body.rejectionReason || null : null,
        ...(req.body.status === 'APPROVED' ? { approvedAt: new Date() } : {}),
      },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: req.body.status,
      module: 'DELIVERY_PARTNERS',
      entityType: 'DeliveryPartner',
      entityId: updated.id,
      ipAddress: req.ip,
    });
    res.json(updated);
  })
);

router.post(
  '/assign',
  authenticate,
  validateBody(
    z.object({
      vendorOrderId: z.string().min(1),
      deliveryPartnerId: z.string().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const isAdmin =
      req.user!.role === UserRoleType.SUPER_ADMIN ||
      hasPermission(req.user!, 'ORDERS', 'MANAGE') ||
      hasPermission(req.user!, 'DELIVERY_PARTNERS', 'MANAGE');
    const isVendor = req.user!.role === UserRoleType.VENDOR;
    if (!isAdmin && !isVendor) return res.status(403).json({ error: 'Forbidden' });

    if (!req.body.deliveryPartnerId) {
      const assignment = await autoAssignDeliveryPartner(req.body.vendorOrderId);
      if (!assignment) return res.status(404).json({ error: 'No online delivery partners available.' });
      return res.json(assignment);
    }

    const vo = await prisma.vendorOrder.findUniqueOrThrow({
      where: { id: req.body.vendorOrderId },
      include: { vendor: { include: { location: true } }, order: true },
    });
    const partner = await prisma.deliveryPartner.findUniqueOrThrow({
      where: { id: req.body.deliveryPartnerId },
    });

    const assignment = await prisma.deliveryAssignment.create({
      data: {
        vendorOrderId: vo.id,
        deliveryPartnerId: partner.id,
        assignedByMode: isVendor ? 'VENDOR_MANUAL' : 'ADMIN_MANUAL',
        assignedByUserId: req.user!.id,
        status: DeliveryAssignmentStatus.OFFERED,
        earningAmount: vo.deliveryEarning || 30,
        distanceKm: vo.distanceKm,
        expiresAt: new Date(Date.now() + 120 * 1000),
      },
      include: { deliveryPartner: true },
    });

    await sendNotification({
      userId: partner.userId,
      title: 'New Delivery Assigned',
      body: `Pickup order ${vo.subOrderNumber} from ${vo.vendor.shopName}. Earn ₹${assignment.earningAmount}.`,
      event: 'DELIVERY_ASSIGNMENT_OFFERED',
      soundChannel: 'rocketwheel_delivery_alert',
      payload: { assignmentId: assignment.id, vendorOrderId: vo.id },
    });

    emitToRoom(`delivery:${partner.id}`, 'delivery:assignment_offer', { assignment });
    wakeScheduler();
    res.status(201).json(assignment);
  })
);

export default router;
