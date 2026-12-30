import { Router } from 'express';
import bcrypt from 'bcryptjs';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { OrderStatus, UserRoleType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import { roundMoney } from '../../utils/geo';
import { logAudit } from '../../services/audit.service';

const router = Router();

// All routes in vendor-hub require VENDOR role (strictly isolated to own vendorId!)
router.use(authenticate, requireRole(UserRoleType.VENDOR));

async function getVendorOrFail(userId: string) {
  const vendor = await prisma.vendor.findUnique({
    where: { userId },
    include: { location: true, shopCategory: true, documents: true },
  });
  if (!vendor) {
    throw Object.assign(new Error('Vendor profile not found.'), { statusCode: 404 });
  }
  return vendor;
}

// =========================================================
// 1. HOME OVERVIEW (Real-time metrics + 3 chart windows)
// =========================================================
router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const soonExpiry = new Date(Date.now() + 14 * 86400000);

    const [orders, products, posSales, reviews, unreadNotifs] = await Promise.all([
      prisma.vendorOrder.findMany({
        where: { vendorId: vendor.id },
        include: { items: true, order: { include: { customer: { include: { user: { select: { fullName: true } } } } } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.product.findMany({
        where: { vendorId: vendor.id, deletedAt: null },
        include: { images: { take: 1, orderBy: { sortOrder: 'asc' } }, category: { select: { name: true } } },
        orderBy: { totalSold: 'desc' },
      }),
      prisma.posSale.findMany({
        where: { vendorId: vendor.id },
        select: { totalAmount: true, createdAt: true },
      }),
      prisma.review.findMany({
        where: { targetType: 'VENDOR', targetId: vendor.id },
        select: { rating: true },
      }),
      prisma.notification.count({ where: { userId: req.user!.id, isRead: false } }),
    ]);

    const activeOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR);
    const todayOrders = orders.filter((o) => o.createdAt >= startOfToday);
    const todayPosSales = posSales.filter((s) => s.createdAt >= startOfToday).reduce((sum, s) => sum + s.totalAmount, 0);
    const todayOnlineSales = todayOrders
      .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR)
      .reduce((sum, o) => sum + o.vendorPayableAmount, 0);

    const counts: Record<string, number> = {};
    for (const o of orders) counts[o.status] = (counts[o.status] || 0) + 1;

    // Daily (7d)
    const dailyMap: Record<string, { label: string; sales: number; orders: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dailyMap[d] = { label: d.slice(5), sales: 0, orders: 0 };
    }
    for (const o of activeOrders) {
      const k = o.createdAt.toISOString().slice(0, 10);
      if (dailyMap[k]) {
        dailyMap[k].sales = roundMoney(dailyMap[k].sales + o.vendorPayableAmount);
        dailyMap[k].orders += 1;
      }
    }
    for (const s of posSales) {
      const k = s.createdAt.toISOString().slice(0, 10);
      if (dailyMap[k]) {
        dailyMap[k].sales = roundMoney(dailyMap[k].sales + s.totalAmount);
        dailyMap[k].orders += 1;
      }
    }

    // Weekly (4w)
    const weeklySeries = [3, 2, 1, 0].map((w) => {
      const end = new Date(Date.now() - w * 7 * 86400000);
      const start = new Date(end.getTime() - 7 * 86400000);
      const wSales =
        activeOrders.filter((o) => o.createdAt >= start && o.createdAt < end).reduce((s, o) => s + o.vendorPayableAmount, 0) +
        posSales.filter((p) => p.createdAt >= start && p.createdAt < end).reduce((s, p) => s + p.totalAmount, 0);
      const wCount =
        activeOrders.filter((o) => o.createdAt >= start && o.createdAt < end).length +
        posSales.filter((p) => p.createdAt >= start && p.createdAt < end).length;
      return { label: `Wk -${w}`, sales: roundMoney(wSales), orders: wCount };
    });

    // Monthly (6m)
    const monthlySeries: Array<{ label: string; sales: number; orders: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const dt = new Date();
      dt.setDate(1);
      dt.setMonth(dt.getMonth() - m);
      const y = dt.getFullYear();
      const mo = dt.getMonth();
      const label = dt.toLocaleString('en-US', { month: 'short' });
      const mOrders = activeOrders.filter((o) => o.createdAt.getFullYear() === y && o.createdAt.getMonth() === mo);
      const mPos = posSales.filter((p) => p.createdAt.getFullYear() === y && p.createdAt.getMonth() === mo);
      monthlySeries.push({
        label,
        sales: roundMoney(mOrders.reduce((s, o) => s + o.vendorPayableAmount, 0) + mPos.reduce((s, p) => s + p.totalAmount, 0)),
        orders: mOrders.length + mPos.length,
      });
    }

    const avgRating =
      reviews.length > 0
        ? roundMoney(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length)
        : vendor.rating;

    res.json({
      vendor: {
        id: vendor.id,
        shopName: vendor.shopName,
        ownerName: vendor.ownerName,
        status: vendor.status,
        isOpen: vendor.isOpen,
        emergencyClosed: vendor.emergencyClosed,
        rushHourMode: vendor.rushHourMode,
        preferredLanguage: vendor.preferredLanguage,
        categorySlug: vendor.shopCategory?.slug || 'general-stores',
        categoryName: vendor.shopCategory?.name || 'General Store',
        rating: avgRating,
        ratingCount: reviews.length || vendor.ratingCount,
      },
      kpis: {
        todaySales: roundMoney(todayOnlineSales + todayPosSales),
        todayOrders: todayOrders.length,
        totalOrders: orders.length,
        newOrders: (counts.VENDOR_NOTIFIED || 0) + (counts.ORDER_PLACED || 0),
        acceptedOrders: (counts.ACCEPTED_BY_VENDOR || 0) + (counts.CONFIRMED || 0),
        preparingOrders: counts.PREPARING || 0,
        readyOrders: counts.READY_FOR_PICKUP || 0,
        completedOrders: counts.DELIVERED || 0,
        cancelledOrders: (counts.CANCELLED || 0) + (counts.REJECTED_BY_VENDOR || 0),
        awaitingApproval: counts.AWAITING_CUSTOMER_APPROVAL || 0,
        pendingSettlement: vendor.pendingSettlement,
        availableBalance: vendor.availableBalance,
        totalEarnings: vendor.totalSales,
        lowStockCount: products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= 10).length,
        outOfStockCount: products.filter((p) => p.stockQuantity <= 0).length,
        expiringSoonCount: products.filter((p) => p.expiryDate && p.expiryDate <= soonExpiry).length,
        unreadNotifs,
      },
      lowStockProducts: products.filter((p) => p.stockQuantity <= 10).slice(0, 8),
      bestSellingProducts: products.slice(0, 6),
      recentOrders: orders.slice(0, 6),
      charts: {
        daily: Object.values(dailyMap),
        weekly: weeklySeries,
        monthly: monthlySeries,
      },
    });
  })
);

// =========================================================
// 2. ANALYTICS & BUSINESS INTELLIGENCE + EXCEL EXPORT
// =========================================================
router.get(
  '/analytics',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const [orders, products, posSales] = await Promise.all([
      prisma.vendorOrder.findMany({
        where: { vendorId: vendor.id },
        include: { items: true, order: { select: { customerId: true } } },
      }),
      prisma.product.findMany({
        where: { vendorId: vendor.id, deletedAt: null },
        include: { category: { select: { name: true } } },
      }),
      prisma.posSale.findMany({ where: { vendorId: vendor.id } }),
    ]);

    const validOrders = orders.filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR);
    const grossRevenue = roundMoney(validOrders.reduce((s, o) => s + o.subtotal, 0) + posSales.reduce((s, p) => s + p.totalAmount, 0));
    const totalOrders = validOrders.length + posSales.length;
    const avgOrderValue = totalOrders > 0 ? roundMoney(grossRevenue / totalOrders) : 0;
    const commissionPaid = roundMoney(validOrders.reduce((s, o) => s + o.commissionAmount, 0));

    // Profit estimate from vendor-entered purchaseCost
    const costMap = new Map(products.map((p) => [p.id, p.purchaseCost ?? p.sellingPrice * 0.75]));
    let totalCost = 0;
    for (const o of validOrders) {
      for (const it of o.items) {
        if (!it.isRemoved) totalCost += (costMap.get(it.productId) || it.unitPrice * 0.75) * it.quantity;
      }
    }
    const estimatedProfit = roundMoney(validOrders.reduce((s, o) => s + o.vendorPayableAmount, 0) - totalCost);

    // Peak ordering hours (0-23)
    const hourBuckets: Record<number, number> = {};
    for (const o of validOrders) {
      const h = o.createdAt.getHours();
      hourBuckets[h] = (hourBuckets[h] || 0) + 1;
    }
    const peakHours = Object.entries(hourBuckets)
      .map(([h, count]) => ({ hour: `${String(h).padStart(2, '0')}:00`, orders: count }))
      .sort((a, b) => a.hour.localeCompare(b.hour));

    // Repeat customers
    const custCounts: Record<string, number> = {};
    for (const o of validOrders) {
      const cid = o.order.customerId;
      custCounts[cid] = (custCounts[cid] || 0) + 1;
    }
    const uniqueCustomers = Object.keys(custCounts).length;
    const repeatCustomers = Object.values(custCounts).filter((c) => c > 1).length;

    // Category-wise sales
    const catSales: Record<string, number> = {};
    for (const p of products) {
      const cname = p.category?.name || 'Other';
      catSales[cname] = roundMoney((catSales[cname] || 0) + p.totalSold * p.sellingPrice);
    }

    const sortedBySold = [...products].sort((a, b) => b.totalSold - a.totalSold);

    res.json({
      summary: {
        grossRevenue,
        commissionPaid,
        estimatedProfit,
        totalOrders,
        avgOrderValue,
        cancelledOrders: orders.filter((o) => o.status === OrderStatus.CANCELLED || o.status === OrderStatus.REJECTED_BY_VENDOR).length,
        uniqueCustomers,
        repeatCustomers,
      },
      peakHours,
      categorySales: Object.entries(catSales).map(([name, revenue]) => ({ name, revenue })),
      bestSelling: sortedBySold.slice(0, 8),
      slowMoving: sortedBySold.slice(-8).reverse(),
    });
  })
);

router.get(
  '/analytics/export',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const orders = await prisma.vendorOrder.findMany({
      where: { vendorId: vendor.id },
      orderBy: { createdAt: 'desc' },
    });
    const rows = orders.map((o) => ({
      SubOrder: o.subOrderNumber,
      Date: o.createdAt.toISOString(),
      Status: o.status,
      Subtotal: o.subtotal,
      Commission: o.commissionAmount,
      Discount: o.discountAmount,
      NetPayable: o.vendorPayableAmount,
      CustomerTotal: o.totalAmount,
    }));
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'No orders yet' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vendor Report');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', `attachment; filename="rocketwheel-analytics-${vendor.shopName.replace(/\W+/g, '-')}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  })
);

// =========================================================
// 3. REAL-TIME INVENTORY, BATCH/EXPIRY & ADJUSTMENTS
// =========================================================
router.get(
  '/inventory',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const soon = new Date(Date.now() + 30 * 86400000);
    const [products, transactions] = await Promise.all([
      prisma.product.findMany({
        where: { vendorId: vendor.id, deletedAt: null },
        include: { category: { select: { name: true } }, variants: { where: { deletedAt: null } } },
        orderBy: { stockQuantity: 'asc' },
      }),
      prisma.inventoryTransaction.findMany({
        where: { vendorId: vendor.id },
        include: { product: { select: { name: true, sku: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    res.json({
      products,
      transactions,
      alerts: {
        lowStock: products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= 10),
        outOfStock: products.filter((p) => p.stockQuantity <= 0),
        expiringSoon: products.filter((p) => p.expiryDate && p.expiryDate <= soon),
      },
    });
  })
);

router.post(
  '/inventory/adjust',
  validateBody(
    z.object({
      productId: z.string().min(1),
      type: z.enum(['STOCK_IN', 'STOCK_OUT', 'DAMAGED', 'WASTAGE', 'ADJUSTMENT']),
      quantity: z.number().int().positive(),
      batchNumber: z.string().optional().nullable(),
      expiryDate: z.string().optional().nullable(),
      note: z.string().max(300).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const { productId, type, quantity, batchNumber, expiryDate, note } = req.body;
    const diff = type === 'STOCK_IN' ? quantity : -quantity;

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findFirst({ where: { id: productId, vendorId: vendor.id } });
      if (!product) throw Object.assign(new Error('Product not found in your shop.'), { statusCode: 404 });

      const newStock = Math.max(0, product.stockQuantity + diff);
      const updated = await tx.product.update({
        where: { id: product.id },
        data: {
          stockQuantity: newStock,
          isAvailable: newStock > 0, // Automatic unavailability at zero stock!
          ...(batchNumber ? { batchNumber } : {}),
          ...(expiryDate ? { expiryDate: new Date(expiryDate) } : {}),
        },
      });
      await tx.inventory.updateMany({
        where: { productId: product.id, variantId: null },
        data: { quantityOnHand: newStock },
      });
      const txn = await tx.inventoryTransaction.create({
        data: {
          vendorId: vendor.id,
          productId: product.id,
          type,
          quantityDiff: diff,
          stockAfter: newStock,
          batchNumber: batchNumber ?? null,
          expiryDate: expiryDate ? new Date(expiryDate) : null,
          note: note ?? `${type.replace(/_/g, ' ')} via Vendor App`,
          actorUserId: req.user!.id,
        },
      });
      return { product: updated, transaction: txn };
    });

    res.json(result);
  })
);

router.post(
  '/products/bulk-update',
  validateBody(
    z.object({
      updates: z.array(
        z.object({
          productId: z.string(),
          sellingPrice: z.number().min(0).optional(),
          stockQuantity: z.number().int().min(0).optional(),
          isAvailable: z.boolean().optional(),
        })
      ).min(1),
    })
  ),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    let updatedCount = 0;
    await prisma.$transaction(async (tx) => {
      for (const u of req.body.updates) {
        const resUpdate = await tx.product.updateMany({
          where: { id: u.productId, vendorId: vendor.id },
          data: {
            ...(u.sellingPrice !== undefined ? { sellingPrice: u.sellingPrice } : {}),
            ...(u.stockQuantity !== undefined ? { stockQuantity: u.stockQuantity, isAvailable: u.stockQuantity > 0 } : {}),
            ...(u.isAvailable !== undefined ? { isAvailable: u.isAvailable } : {}),
          },
        });
        updatedCount += resUpdate.count;
      }
    });
    res.json({ updatedCount });
  })
);

router.get(
  '/products/barcode/:code',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const code = req.params.code.trim();
    const product = await prisma.product.findFirst({
      where: {
        vendorId: vendor.id,
        deletedAt: null,
        OR: [{ barcode: code }, { sku: { equals: code, mode: 'insensitive' } }],
      },
      include: { images: { take: 1 } },
    });
    if (!product) return res.status(404).json({ error: 'No product matches this barcode or SKU.' });
    res.json(product);
  })
);

// =========================================================
// 4. MARKETING: VENDOR COUPONS & AD CAMPAIGNS
// =========================================================
router.get(
  '/coupons',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    res.json(await prisma.coupon.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' } }));
  })
);

router.post(
  '/coupons',
  validateBody(
    z.object({
      code: z.string().min(3).max(24),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      offerType: z.enum(['COUPON', 'BOGO', 'COMBO', 'HAPPY_HOUR', 'FESTIVAL', 'FIRST_ORDER']).default('COUPON'),
      discountType: z.enum(['PERCENTAGE', 'FIXED']),
      discountValue: z.number().positive(),
      minOrderValue: z.number().min(0).default(0),
      maxDiscountAmount: z.number().min(0).optional().nullable(),
      vendorSharePercent: z.number().min(0).max(100).default(100),
      expiresAt: z.string(),
    })
  ),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const coupon = await prisma.coupon.create({
      data: {
        ...req.body,
        code: req.body.code.toUpperCase().trim(),
        vendorId: vendor.id,
        expiresAt: new Date(req.body.expiresAt),
      },
    });
    res.status(201).json(coupon);
  })
);

router.patch(
  '/coupons/:id/toggle',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const c = await prisma.coupon.findFirst({ where: { id: req.params.id, vendorId: vendor.id } });
    if (!c) return res.status(404).json({ error: 'Coupon not found.' });
    res.json(await prisma.coupon.update({ where: { id: c.id }, data: { isPaused: !c.isPaused, isActive: c.isPaused } }));
  })
);

router.get(
  '/campaigns',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    res.json(await prisma.vendorCampaign.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' } }));
  })
);

router.post(
  '/campaigns',
  validateBody(
    z.object({
      title: z.string().min(2),
      type: z.enum(['SPONSORED_PRODUCT', 'SPONSORED_SHOP', 'BANNER', 'CATEGORY_AD', 'SEARCH_PROMO', 'FESTIVAL']),
      targetEntityId: z.string().optional().nullable(),
      budget: z.number().min(100),
      durationDays: z.number().int().min(1).max(90).default(7),
    })
  ),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const campaign = await prisma.vendorCampaign.create({
      data: {
        vendorId: vendor.id,
        title: req.body.title,
        type: req.body.type,
        targetEntityId: req.body.targetEntityId ?? null,
        budget: req.body.budget,
        endsAt: new Date(Date.now() + req.body.durationDays * 86400000),
        status: 'PENDING_APPROVAL',
      },
    });
    res.status(201).json(campaign);
  })
);

router.patch(
  '/campaigns/:id/toggle',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const c = await prisma.vendorCampaign.findFirst({ where: { id: req.params.id, vendorId: vendor.id } });
    if (!c) return res.status(404).json({ error: 'Campaign not found.' });
    const next = c.status === 'PAUSED' ? 'ACTIVE' : c.status === 'ACTIVE' ? 'PAUSED' : c.status;
    res.json(await prisma.vendorCampaign.update({ where: { id: c.id }, data: { status: next } }));
  })
);

// =========================================================
// 5. EARNINGS, SETTLEMENTS & FINANCIAL STATEMENTS
// =========================================================
router.get(
  '/earnings',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const [orders, settlements, ledger] = await Promise.all([
      prisma.vendorOrder.findMany({
        where: { vendorId: vendor.id },
        select: {
          id: true, subOrderNumber: true, status: true, subtotal: true,
          discountAmount: true, commissionAmount: true, deliveryCharge: true,
          taxAmount: true, vendorPayableAmount: true, totalAmount: true, createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.settlement.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' } }),
      prisma.ledgerEntry.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);

    const valid = orders.filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR);
    res.json({
      summary: {
        grossOrderValue: roundMoney(valid.reduce((s, o) => s + o.subtotal, 0)),
        totalCommission: roundMoney(valid.reduce((s, o) => s + o.commissionAmount, 0)),
        vendorDiscounts: roundMoney(valid.reduce((s, o) => s + o.discountAmount, 0)),
        totalTaxes: roundMoney(valid.reduce((s, o) => s + o.taxAmount, 0)),
        netPayableTotal: roundMoney(valid.reduce((s, o) => s + o.vendorPayableAmount, 0)),
        pendingSettlement: vendor.pendingSettlement,
        availableBalance: vendor.availableBalance,
        completedSettlements: roundMoney(settlements.filter((s) => s.status === 'PAID').reduce((sum, s) => sum + s.netPayable, 0)),
      },
      bankDetails: {
        bankAccountName: vendor.bankAccountName,
        bankAccountNumber: vendor.bankAccountNumber,
        bankIfsc: vendor.bankIfsc,
        bankName: vendor.bankName,
        upiId: vendor.upiId,
        gstNumber: vendor.gstNumber,
        panNumber: vendor.panNumber,
      },
      transactions: orders.slice(0, 60),
      settlements,
      ledger,
    });
  })
);

router.get(
  '/earnings/export',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const ledger = await prisma.ledgerEntry.findMany({
      where: { vendorId: vendor.id },
      orderBy: { createdAt: 'desc' },
    });
    const ws = XLSX.utils.json_to_sheet(
      ledger.length ? ledger.map((l) => ({ Date: l.createdAt.toISOString(), Type: l.type, Direction: l.direction, Amount: l.amount, Description: l.description })) : [{ Info: 'No ledger entries' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Payment Statement');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename="rocketwheel-payment-statement.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  })
);

// =========================================================
// 6. REVIEWS, REPLIES & REPORTING
// =========================================================
router.get(
  '/reviews',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const reviews = await prisma.review.findMany({
      where: { targetType: 'VENDOR', targetId: vendor.id },
      include: { user: { select: { fullName: true } }, vendorOrder: { select: { subOrderNumber: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(reviews);
  })
);

router.post(
  '/reviews/:id/reply',
  validateBody(z.object({ reply: z.string().min(2).max(500) })),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const r = await prisma.review.findFirst({ where: { id: req.params.id, targetId: vendor.id } });
    if (!r) return res.status(404).json({ error: 'Review not found.' });
    res.json(await prisma.review.update({ where: { id: r.id }, data: { vendorReply: req.body.reply, repliedAt: new Date() } }));
  })
);

router.post(
  '/reviews/:id/report',
  validateBody(z.object({ reason: z.string().min(3).max(300) })),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const r = await prisma.review.findFirst({ where: { id: req.params.id, targetId: vendor.id } });
    if (!r) return res.status(404).json({ error: 'Review not found.' });
    res.json(await prisma.review.update({ where: { id: r.id }, data: { isReported: true, reportReason: req.body.reason } }));
  })
);

// =========================================================
// 7. BRANCHES & STAFF MANAGEMENT
// =========================================================
router.get('/branches', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  res.json(await prisma.vendorBranch.findMany({ where: { vendorId: vendor.id }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] }));
}));

router.post(
  '/branches',
  validateBody(z.object({ name: z.string().min(2), address: z.string().min(3), city: z.string().min(2), state: z.string().min(2), postalCode: z.string().min(4), phone: z.string().optional().nullable() })),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    res.status(201).json(await prisma.vendorBranch.create({ data: { ...req.body, vendorId: vendor.id } }));
  })
);

router.delete('/branches/:id', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  await prisma.vendorBranch.deleteMany({ where: { id: req.params.id, vendorId: vendor.id } });
  res.json({ ok: true });
}));

router.get('/staff', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  res.json(await prisma.vendorStaff.findMany({ where: { vendorId: vendor.id }, select: { id: true, fullName: true, phone: true, email: true, role: true, isActive: true, createdAt: true } }));
}));

router.post(
  '/staff',
  validateBody(z.object({ fullName: z.string().min(2), phone: z.string().min(8), email: z.string().email().optional().nullable(), role: z.enum(['ORDER_MANAGER', 'KITCHEN_STAFF', 'CASHIER', 'STORE_MANAGER']), pin: z.string().min(4).max(6).optional() })),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const pinHash = req.body.pin ? await bcrypt.hash(req.body.pin, 10) : null;
    const staff = await prisma.vendorStaff.create({
      data: { vendorId: vendor.id, fullName: req.body.fullName, phone: req.body.phone, email: req.body.email ?? null, role: req.body.role, pinHash },
      select: { id: true, fullName: true, phone: true, email: true, role: true, isActive: true, createdAt: true },
    });
    res.status(201).json(staff);
  })
);

router.delete('/staff/:id', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  await prisma.vendorStaff.deleteMany({ where: { id: req.params.id, vendorId: vendor.id } });
  res.json({ ok: true });
}));

// =========================================================
// 8. POS BILLING & BARCODE SYNC (Idempotent Offline Queue!)
// =========================================================
router.get('/pos/sales', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  res.json(await prisma.posSale.findMany({ where: { vendorId: vendor.id }, orderBy: { createdAt: 'desc' }, take: 50 }));
}));

router.post(
  '/pos/sale',
  validateBody(
    z.object({
      clientSaleId: z.string().min(6),
      customerName: z.string().optional().nullable(),
      customerPhone: z.string().optional().nullable(),
      paymentMethod: z.enum(['CASH', 'UPI', 'CARD']).default('CASH'),
      discount: z.number().min(0).default(0),
      items: z.array(z.object({ productId: z.string(), quantity: z.number().int().positive() })).min(1),
    })
  ),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);

    // Idempotency: prevent duplicate offline sync sales & stock double-deduction!
    const existing = await prisma.posSale.findUnique({ where: { clientSaleId: req.body.clientSaleId } });
    if (existing) return res.json({ duplicatePrevented: true, sale: existing });

    const sale = await prisma.$transaction(async (tx) => {
      let subtotal = 0;
      let taxAmount = 0;
      const lineItems: any[] = [];

      for (const item of req.body.items) {
        const prod = await tx.product.findFirst({ where: { id: item.productId, vendorId: vendor.id } });
        if (!prod) throw Object.assign(new Error('Product not found in shop.'), { statusCode: 404 });
        if (prod.stockQuantity < item.quantity) {
          throw Object.assign(new Error(`Insufficient stock for ${prod.name} (${prod.stockQuantity} left).`), { statusCode: 400 });
        }
        const newStock = prod.stockQuantity - item.quantity;
        await tx.product.update({
          where: { id: prod.id },
          data: { stockQuantity: newStock, isAvailable: newStock > 0, totalSold: { increment: item.quantity } },
        });
        await tx.inventoryTransaction.create({
          data: {
            vendorId: vendor.id,
            productId: prod.id,
            type: 'POS_SALE',
            quantityDiff: -item.quantity,
            stockAfter: newStock,
            note: `POS billing (${req.body.paymentMethod})`,
            referenceId: req.body.clientSaleId,
            actorUserId: req.user!.id,
          },
        });
        const line = roundMoney(prod.sellingPrice * item.quantity);
        const tax = roundMoney((line * prod.taxPercent) / 100);
        subtotal = roundMoney(subtotal + line);
        taxAmount = roundMoney(taxAmount + tax);
        lineItems.push({ productId: prod.id, name: prod.name, sku: prod.sku, unitPrice: prod.sellingPrice, quantity: item.quantity, lineTotal: line });
      }

      const totalAmount = roundMoney(Math.max(0, subtotal - req.body.discount + taxAmount));
      const invoiceNumber = `POS-${Date.now().toString(36).toUpperCase()}`;

      return tx.posSale.create({
        data: {
          vendorId: vendor.id,
          clientSaleId: req.body.clientSaleId,
          invoiceNumber,
          customerName: req.body.customerName ?? null,
          customerPhone: req.body.customerPhone ?? null,
          paymentMethod: req.body.paymentMethod,
          itemsJson: lineItems,
          subtotal,
          discount: req.body.discount,
          taxAmount,
          totalAmount,
        },
      });
    });

    res.status(201).json({ duplicatePrevented: false, sale });
  })
);

// =========================================================
// 9. AI VENDOR ASSISTANT (100% REAL POSTGRESQL DATA ONLY!)
// =========================================================
router.post(
  '/assistant',
  validateBody(z.object({ query: z.string().min(1).max(400), language: z.enum(['en', 'te']).default('en') })),
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const q = req.body.query.toLowerCase();
    const isTe = req.body.language === 'te';

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [orders, products, posSales] = await Promise.all([
      prisma.vendorOrder.findMany({ where: { vendorId: vendor.id } }),
      prisma.product.findMany({ where: { vendorId: vendor.id, deletedAt: null }, orderBy: { totalSold: 'desc' } }),
      prisma.posSale.findMany({ where: { vendorId: vendor.id } }),
    ]);

    const todayOnline = orders.filter((o) => o.createdAt >= startOfToday && o.status !== 'CANCELLED').reduce((s, o) => s + o.vendorPayableAmount, 0);
    const todayPos = posSales.filter((p) => p.createdAt >= startOfToday).reduce((s, p) => s + p.totalAmount, 0);
    const todayTotal = roundMoney(todayOnline + todayPos);
    const outOfStock = products.filter((p) => p.stockQuantity <= 0);
    const lowStock = products.filter((p) => p.stockQuantity > 0 && p.stockQuantity <= 10);
    const topProduct = products[0];

    let answer = '';
    if (q.includes('earn') || q.includes('today') || q.includes('sale') || q.includes('revenue') || q.includes('సంపాద') || q.includes('ఈరోజు')) {
      answer = isTe
        ? `ఈరోజు మీ మొత్తం అమ్మకాలు ₹${todayTotal} (ఆన్‌లైన్: ₹${roundMoney(todayOnline)}, POS: ₹${roundMoney(todayPos)}). మొత్తం పెండింగ్ సెటిల్మెంట్: ₹${vendor.pendingSettlement}.`
        : `Today's earnings so far: ₹${todayTotal} (Online orders: ₹${roundMoney(todayOnline)}, POS billing: ₹${roundMoney(todayPos)}). Your total lifetime sales are ₹${vendor.totalSales}.`;
    } else if (q.includes('pending') || q.includes('payment') || q.includes('settlement') || q.includes('చెల్లింపు')) {
      answer = isTe
        ? `మీ పెండింగ్ సెటిల్మెంట్ మొత్తం ₹${vendor.pendingSettlement}. అందుబాటులో ఉన్న బ్యాలెన్స్ ₹${vendor.availableBalance}.`
        : `Your pending settlement amount is ₹${vendor.pendingSettlement}, and your available balance is ₹${vendor.availableBalance}.`;
    } else if (q.includes('most') || q.includes('best') || q.includes('top') || q.includes('ఎక్కువ')) {
      answer = topProduct
        ? isTe
          ? `మీ అత్యధికంగా అమ్ముడైన ఉత్పత్తి "${topProduct.name}" (${topProduct.totalSold} యూనిట్లు అమ్ముడయ్యాయి, ధర ₹${topProduct.sellingPrice}).`
          : `Your top-selling product is "${topProduct.name}" with ${topProduct.totalSold} units sold at ₹${topProduct.sellingPrice}.`
        : isTe ? 'ఇంకా ఉత్పత్తులు లేవు.' : 'No product sales recorded yet.';
    } else if (q.includes('out of stock') || q.includes('stock') || q.includes('low') || q.includes('స్టాక్')) {
      const list = [...outOfStock, ...lowStock].slice(0, 5).map((p) => `${p.name} (${p.stockQuantity})`).join(', ');
      answer = isTe
        ? `స్టాక్ అయిపోయిన ఉత్పత్తులు: ${outOfStock.length}. తక్కువ స్టాక్ ఉత్పత్తులు: ${lowStock.length}.${list ? ` రీస్టాక్ చేయాల్సినవి: ${list}.` : ''}`
        : `Out of stock: ${outOfStock.length} product(s). Low stock (≤10): ${lowStock.length} product(s).${list ? ` Restock priority: ${list}.` : ' All products are well stocked!'}`;
    } else {
      answer = isTe
        ? `${vendor.shopName} సారాంశం — ఈరోజు అమ్మకాలు: ₹${todayTotal}, మొత్తం ఆర్డర్లు: ${orders.length}, పెండింగ్ సెటిల్మెంట్: ₹${vendor.pendingSettlement}, తక్కువ స్టాక్: ${lowStock.length}.`
        : `${vendor.shopName} live summary — Today's sales: ₹${todayTotal}, Total orders: ${orders.length}, Pending settlement: ₹${vendor.pendingSettlement}, Top seller: ${topProduct ? topProduct.name : 'N/A'}, Low stock alerts: ${lowStock.length}. Try asking about today's earnings, pending payments, top product, or stock alerts!`;
    }

    res.json({ query: req.body.query, answer, generatedAt: new Date().toISOString() });
  })
);

// =========================================================
// 10. PREFERENCES, ACTIVITY LOGS & SECURITY
// =========================================================
router.patch(
  '/preferences',
  asyncHandler(async (req, res) => {
    const vendor = await getVendorOrFail(req.user!.id);
    const allowed = [
      'preferredLanguage', 'rushHourMode', 'emergencyClosed', 'packingCharge',
      'weeklyHolidays', 'gstNumber', 'panNumber', 'fssaiNumber', 'aadhaarLast4',
      'bankAccountName', 'bankAccountNumber', 'bankIfsc', 'bankName', 'upiId', 'isOpen',
    ];
    const data: Record<string, any> = {};
    for (const k of allowed) {
      if (req.body[k] !== undefined) data[k] = req.body[k];
    }
    const updated = await prisma.vendor.update({ where: { id: vendor.id }, data });
    await logAudit({ userId: req.user!.id, userRole: 'VENDOR', action: 'UPDATE_PREFERENCES', module: 'VENDOR_HUB', entityType: 'Vendor', entityId: vendor.id, details: { fields: Object.keys(data) }, ipAddress: req.ip });
    res.json(updated);
  })
);

router.get('/activity', asyncHandler(async (req, res) => {
  const logs = await prisma.auditLog.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50 });
  const notifs = await prisma.notification.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' }, take: 50 });
  res.json({ logs, notifications: notifs });
}));

router.post('/account/delete-request', asyncHandler(async (req, res) => {
  const vendor = await getVendorOrFail(req.user!.id);
  await prisma.vendor.update({ where: { id: vendor.id }, data: { deletionRequestedAt: new Date() } });
  await logAudit({ userId: req.user!.id, userRole: 'VENDOR', action: 'ACCOUNT_DELETION_REQUEST', module: 'VENDOR_HUB', entityType: 'Vendor', entityId: vendor.id, ipAddress: req.ip });
  res.json({ message: 'Account deletion request submitted to RocketWheel Admin.' });
}));

export default router;
