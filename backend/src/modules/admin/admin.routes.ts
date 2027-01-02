import { Router } from 'express';
import { z } from 'zod';
import {
  CommissionType,
  CouponDiscountType,
  OrderStatus,
  PermissionAction,
  PermissionModule,
  RefundStatus,
  SettlementCycle,
  SettlementStatus,
  SupportTicketStatus,
  UserRoleType,
  VendorStatus,
} from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  requirePermission,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import { hashPassword } from '../../utils/auth';
import { generateSettlementNumber, generateTicketNumber } from '../../utils/orderHelpers';
import { roundMoney } from '../../utils/geo';
import { logAudit } from '../../services/audit.service';
import { sendNotification } from '../../services/notification.service';

const router = Router();

// =========================================================
// DASHBOARD OVERVIEW & ANALYTICS
// =========================================================
router.get(
  '/dashboard',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN, UserRoleType.SUB_ADMIN),
  asyncHandler(async (_req, res) => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      totalCustomers,
      totalVendors,
      pendingVendors,
      approvedVendors,
      totalDeliveryPartners,
      activeDeliveryPartners,
      vendorOrders,
      pendingSettlements,
      categories,
      vendorsPerf,
      recentOrders,
      recentActivities,
    ] = await Promise.all([
      prisma.customer.count({ where: { deletedAt: null } }),
      prisma.vendor.count({ where: { deletedAt: null } }),
      prisma.vendor.count({ where: { deletedAt: null, status: { in: [VendorStatus.SUBMITTED, VendorStatus.UNDER_REVIEW, VendorStatus.REVERIFICATION_REQUIRED] } } }),
      prisma.vendor.count({ where: { deletedAt: null, status: VendorStatus.APPROVED } }),
      prisma.deliveryPartner.count({ where: { deletedAt: null } }),
      prisma.deliveryPartner.count({ where: { deletedAt: null, status: 'APPROVED', isOnline: true } }),
      prisma.vendorOrder.findMany({
        select: { status: true, totalAmount: true, commissionAmount: true, platformFee: true, createdAt: true, vendorId: true },
      }),
      prisma.settlement.aggregate({
        where: { status: SettlementStatus.PENDING },
        _sum: { netPayable: true },
        _count: true,
      }),
      prisma.category.findMany({
        where: { deletedAt: null },
        include: { _count: { select: { products: true, vendors: true } } },
        take: 10,
      }),
      prisma.vendor.findMany({
        where: { deletedAt: null, status: VendorStatus.APPROVED },
        select: { id: true, shopName: true, totalSales: true, rating: true, _count: { select: { vendorOrders: true } } },
        orderBy: { totalSales: 'desc' },
        take: 6,
      }),
      prisma.vendorOrder.findMany({
        include: {
          vendor: { select: { id: true, shopName: true } },
          order: { select: { orderNumber: true, paymentMethod: true, paymentStatus: true, customer: { select: { user: { select: { fullName: true, phone: true } } } } } },
          items: { select: { quantity: true, productName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.auditLog.findMany({
        include: { user: { select: { fullName: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const todayOrders = vendorOrders.filter((o) => o.createdAt >= startOfToday).length;
    const completedOrders = vendorOrders.filter((o) => o.status === OrderStatus.DELIVERED).length;
    const cancelledOrders = vendorOrders.filter(
      (o) => o.status === OrderStatus.CANCELLED || o.status === OrderStatus.REJECTED_BY_VENDOR
    ).length;
    const totalRevenue = roundMoney(
      vendorOrders
        .filter((o) => o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR)
        .reduce((s, o) => s + o.totalAmount, 0)
    );
    const totalCommission = roundMoney(
      vendorOrders
        .filter((o) => o.status === OrderStatus.DELIVERED)
        .reduce((s, o) => s + o.commissionAmount + o.platformFee, 0)
    );

    const dailySeries: Record<string, { date: string; orders: number; revenue: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const key = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      dailySeries[key] = { date: key.slice(5), orders: 0, revenue: 0 };
    }
    for (const o of vendorOrders) {
      const key = o.createdAt.toISOString().slice(0, 10);
      if (dailySeries[key]) {
        dailySeries[key].orders += 1;
        if (o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR) {
          dailySeries[key].revenue = roundMoney(dailySeries[key].revenue + o.totalAmount);
        }
      }
    }

    const orderStatusCounts = {
      new: vendorOrders.filter((o) =>
        ([OrderStatus.ORDER_PLACED, OrderStatus.PAYMENT_PENDING, OrderStatus.PAYMENT_CONFIRMED, OrderStatus.VENDOR_NOTIFIED] as OrderStatus[]).includes(o.status)
      ).length,
      accepted: vendorOrders.filter((o) =>
        ([OrderStatus.ACCEPTED_BY_VENDOR, OrderStatus.AWAITING_CUSTOMER_APPROVAL, OrderStatus.CONFIRMED, OrderStatus.PREPARING] as OrderStatus[]).includes(o.status)
      ).length,
      ready: vendorOrders.filter((o) =>
        ([OrderStatus.READY_FOR_PICKUP, OrderStatus.DELIVERY_PARTNER_ASSIGNED] as OrderStatus[]).includes(o.status)
      ).length,
      pickedUp: vendorOrders.filter((o) =>
        ([OrderStatus.PICKED_UP, OrderStatus.ON_THE_WAY] as OrderStatus[]).includes(o.status)
      ).length,
      delivered: completedOrders,
      cancelled: cancelledOrders,
      all: vendorOrders.length,
    };

    res.json({
      kpis: {
        totalCustomers,
        totalVendors,
        pendingVendors,
        approvedVendors,
        totalDeliveryPartners,
        activeDeliveryPartners,
        totalOrders: vendorOrders.length,
        todayOrders,
        completedOrders,
        cancelledOrders,
        totalRevenue,
        totalCommission,
        pendingSettlementsAmount: roundMoney(pendingSettlements._sum.netPayable || 0),
        pendingSettlementsCount: pendingSettlements._count,
      },
      orderStatusCounts,
      recentOrders,
      recentActivities,
      charts: {
        dailyOrders: Object.values(dailySeries),
        vendorPerformance: vendorsPerf.map((v) => ({
          name: v.shopName,
          sales: v.totalSales,
          orders: v._count.vendorOrders,
          rating: v.rating,
        })),
        categoryPerformance: categories.map((c) => ({
          name: c.name,
          products: c._count.products,
          vendors: c._count.vendors,
        })),
      },
    });
  })
);

// =========================================================
// CUSTOMERS
// =========================================================
router.get(
  '/customers',
  authenticate,
  requirePermission('CUSTOMERS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const customers = await prisma.customer.findMany({
      where: {
        deletedAt: null,
        ...(search
          ? {
              OR: [
                { user: { fullName: { contains: search, mode: 'insensitive' } } },
                { user: { phone: { contains: search, mode: 'insensitive' } } },
                { user: { email: { contains: search, mode: 'insensitive' } } },
                {
                  addresses: {
                    some: {
                      OR: [
                        { addressLine1: { contains: search, mode: 'insensitive' } },
                        { addressLine2: { contains: search, mode: 'insensitive' } },
                        { city: { contains: search, mode: 'insensitive' } },
                        { district: { contains: search, mode: 'insensitive' } },
                        { state: { contains: search, mode: 'insensitive' } },
                        { postalCode: { contains: search, mode: 'insensitive' } },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true, createdAt: true, lastLoginAt: true } },
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
        orders: {
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            paymentMethod: true,
            paymentStatus: true,
            createdAt: true,
            vendorOrders: { select: { status: true, subOrderNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const enriched = customers.map((c) => {
      const totalSpending = roundMoney(c.orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0));
      const recentOrder = c.orders[0] || null;
      return {
        ...c,
        totalOrders: c._count.orders,
        totalSpending,
        recentOrder,
      };
    });

    res.json(enriched);
  })
);

router.get(
  '/customers/:id/detail',
  authenticate,
  requirePermission('CUSTOMERS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const customer = await prisma.customer.findUnique({
      where: { id: req.params.id },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, isActive: true, createdAt: true, lastLoginAt: true } },
        addresses: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] },
        orders: {
          include: {
            payments: true,
            vendorOrders: {
              include: {
                items: { orderBy: { createdAt: 'asc' } },
                vendor: { select: { id: true, shopName: true, mobile: true, location: true } },
                deliveryAssignments: {
                  include: { deliveryPartner: { select: { id: true, fullName: true, mobile: true, vehicleType: true } } },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                },
                statusHistory: { orderBy: { createdAt: 'asc' } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!customer) return res.status(404).json({ error: 'Customer not found.' });
    const totalSpending = roundMoney(customer.orders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0));
    res.json({
      ...customer,
      totalOrders: customer.orders.length,
      totalSpending,
    });
  })
);

router.patch(
  '/users/:id/toggle-active',
  authenticate,
  requirePermission('CUSTOMERS', 'EDIT'),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.params.id } });
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { isActive: !user.isActive },
      select: { id: true, fullName: true, isActive: true },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: updated.isActive ? 'ACTIVATE_USER' : 'DEACTIVATE_USER',
      module: 'CUSTOMERS',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
    });
    res.json(updated);
  })
);

// =========================================================
// SUB-ADMIN & CUSTOM PERMISSIONS MANAGEMENT (Super Admin)
// =========================================================
router.get(
  '/permissions',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN, UserRoleType.SUB_ADMIN),
  asyncHandler(async (_req, res) => {
    const permissions = await prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { action: 'asc' }],
    });
    res.json({
      modules: Object.values(PermissionModule),
      actions: Object.values(PermissionAction),
      permissions,
    });
  })
);

router.get(
  '/roles',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  asyncHandler(async (_req, res) => {
    const roles = await prisma.role.findMany({
      include: {
        rolePermissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json(roles);
  })
);

router.post(
  '/roles',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  validateBody(
    z.object({
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      permissionIds: z.array(z.string()).default([]),
    })
  ),
  asyncHandler(async (req, res) => {
    const role = await prisma.role.create({
      data: {
        name: req.body.name,
        description: req.body.description ?? null,
        rolePermissions: {
          create: req.body.permissionIds.map((pid: string) => ({ permissionId: pid })),
        },
      },
      include: { rolePermissions: { include: { permission: true } } },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: 'SUPER_ADMIN',
      action: 'CREATE_ROLE',
      module: 'SUB_ADMINS',
      entityType: 'Role',
      entityId: role.id,
      details: { name: role.name, count: req.body.permissionIds.length },
      ipAddress: req.ip,
    });
    res.status(201).json(role);
  })
);

router.put(
  '/roles/:id/permissions',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  validateBody(z.object({ permissionIds: z.array(z.string()) })),
  asyncHandler(async (req, res) => {
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({ where: { roleId: req.params.id } }),
      prisma.rolePermission.createMany({
        data: req.body.permissionIds.map((permissionId: string) => ({
          roleId: req.params.id,
          permissionId,
        })),
      }),
    ]);
    const role = await prisma.role.findUnique({
      where: { id: req.params.id },
      include: { rolePermissions: { include: { permission: true } } },
    });
    res.json(role);
  })
);

router.get(
  '/sub-admins',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  asyncHandler(async (_req, res) => {
    const list = await prisma.user.findMany({
      where: { role: UserRoleType.SUB_ADMIN, deletedAt: null },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        isActive: true,
        roleId: true,
        roleRef: { select: { id: true, name: true } },
        restrictedVendorIds: true,
        restrictedCities: true,
        restrictedStates: true,
        lastLoginAt: true,
        createdAt: true,
        userPermissions: { include: { permission: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(list);
  })
);

router.post(
  '/sub-admins',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  validateBody(
    z.object({
      fullName: z.string().min(2),
      email: z.string().email(),
      phone: z.string().optional().nullable(),
      password: z.string().min(6),
      roleId: z.string().optional().nullable(),
      permissionKeys: z.array(z.string()).default([]),
      restrictedVendorIds: z.array(z.string()).optional().nullable(),
      restrictedCities: z.array(z.string()).optional().nullable(),
      restrictedStates: z.array(z.string()).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const passwordHash = await hashPassword(req.body.password);
    const perms = await prisma.permission.findMany({
      where: { key: { in: req.body.permissionKeys } },
    });

    const user = await prisma.user.create({
      data: {
        fullName: req.body.fullName,
        email: req.body.email.toLowerCase(),
        phone: req.body.phone ?? null,
        passwordHash,
        role: UserRoleType.SUB_ADMIN,
        roleId: req.body.roleId ?? null,
        isActive: true,
        isVerified: true,
        restrictedVendorIds: req.body.restrictedVendorIds?.length ? req.body.restrictedVendorIds : undefined,
        restrictedCities: req.body.restrictedCities?.length ? req.body.restrictedCities : undefined,
        restrictedStates: req.body.restrictedStates?.length ? req.body.restrictedStates : undefined,
        userPermissions: {
          create: perms.map((p) => ({ permissionId: p.id, isGranted: true, isActive: true })),
        },
      },
      include: { userPermissions: { include: { permission: true } }, roleRef: true },
    });

    await logAudit({
      userId: req.user!.id,
      userRole: 'SUPER_ADMIN',
      action: 'CREATE_SUB_ADMIN',
      module: 'SUB_ADMINS',
      entityType: 'User',
      entityId: user.id,
      details: { email: user.email, permissionsCount: perms.length },
      ipAddress: req.ip,
    });

    res.status(201).json(user);
  })
);

router.put(
  '/sub-admins/:id/permissions',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  validateBody(
    z.object({
      permissionKeys: z.array(z.string()),
      isActive: z.boolean().optional(),
      restrictedVendorIds: z.array(z.string()).optional().nullable(),
      restrictedCities: z.array(z.string()).optional().nullable(),
      restrictedStates: z.array(z.string()).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const perms = await prisma.permission.findMany({
      where: { key: { in: req.body.permissionKeys } },
    });

    await prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({ where: { userId: req.params.id } });
      if (perms.length > 0) {
        await tx.userPermission.createMany({
          data: perms.map((p) => ({
            userId: req.params.id,
            permissionId: p.id,
            isGranted: true,
            isActive: true,
          })),
        });
      }
      await tx.user.update({
        where: { id: req.params.id },
        data: {
          ...(typeof req.body.isActive === 'boolean' ? { isActive: req.body.isActive } : {}),
          restrictedVendorIds: req.body.restrictedVendorIds?.length ? req.body.restrictedVendorIds : null,
          restrictedCities: req.body.restrictedCities?.length ? req.body.restrictedCities : null,
          restrictedStates: req.body.restrictedStates?.length ? req.body.restrictedStates : null,
        },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: 'SUPER_ADMIN',
      action: 'UPDATE_SUB_ADMIN_PERMISSIONS',
      module: 'SUB_ADMINS',
      entityType: 'User',
      entityId: req.params.id,
      details: { permissionKeys: req.body.permissionKeys },
      ipAddress: req.ip,
    });

    res.json({ message: 'Sub-admin permissions updated.' });
  })
);

// =========================================================
// COMMISSIONS, PAYMENTS, REFUNDS, SETTLEMENTS, LEDGER
// =========================================================
router.get(
  '/commissions',
  authenticate,
  requirePermission('COMMISSIONS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const list = await prisma.commission.findMany({
      include: { vendor: { select: { id: true, shopName: true } }, category: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(list);
  })
);

router.post(
  '/commissions',
  authenticate,
  requirePermission('COMMISSIONS', 'ADD'),
  validateBody(
    z.object({
      name: z.string().min(2),
      scope: z.enum(['GLOBAL', 'VENDOR', 'CATEGORY']),
      vendorId: z.string().optional().nullable(),
      categoryId: z.string().optional().nullable(),
      type: z.nativeEnum(CommissionType),
      value: z.number().min(0),
      isActive: z.boolean().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const created = await prisma.commission.create({ data: req.body });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE',
      module: 'COMMISSIONS',
      entityType: 'Commission',
      entityId: created.id,
      details: req.body,
      ipAddress: req.ip,
    });
    res.status(201).json(created);
  })
);

router.get(
  '/payments',
  authenticate,
  requirePermission('PAYMENTS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const payments = await prisma.payment.findMany({
      include: { order: { select: { id: true, orderNumber: true, totalAmount: true, customer: { include: { user: { select: { fullName: true, phone: true } } } } } } },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    res.json(payments);
  })
);

router.get(
  '/refunds',
  authenticate,
  requirePermission('REFUNDS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const refunds = await prisma.refund.findMany({
      include: {
        order: { select: { orderNumber: true } },
        vendorOrder: { select: { subOrderNumber: true, vendor: { select: { shopName: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(refunds);
  })
);

router.patch(
  '/refunds/:id/status',
  authenticate,
  requirePermission('REFUNDS', 'APPROVE'),
  validateBody(z.object({ status: z.nativeEnum(RefundStatus) })),
  asyncHandler(async (req, res) => {
    const refund = await prisma.refund.update({
      where: { id: req.params.id },
      data: {
        status: req.body.status,
        ...(req.body.status === 'PROCESSED' ? { processedAt: new Date() } : {}),
      },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE_REFUND',
      module: 'REFUNDS',
      entityType: 'Refund',
      entityId: refund.id,
      details: { status: req.body.status, amount: refund.amount },
      ipAddress: req.ip,
    });
    res.json(refund);
  })
);

router.get(
  '/settlements',
  authenticate,
  requirePermission('SETTLEMENTS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const settlements = await prisma.settlement.findMany({
      include: { vendor: { select: { id: true, shopName: true, bankName: true, bankAccountNumber: true, upiId: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(settlements);
  })
);

router.post(
  '/settlements/generate',
  authenticate,
  requirePermission('SETTLEMENTS', 'ADD'),
  validateBody(z.object({ vendorId: z.string().min(1), cycle: z.nativeEnum(SettlementCycle).default('WEEKLY') })),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUniqueOrThrow({ where: { id: req.body.vendorId } });
    if (vendor.pendingSettlement <= 0) {
      return res.status(400).json({ error: 'Vendor has no pending settlement balance.' });
    }
    const net = roundMoney(vendor.pendingSettlement);
    const created = await prisma.settlement.create({
      data: {
        settlementNumber: generateSettlementNumber(),
        vendorId: vendor.id,
        periodStart: new Date(Date.now() - 7 * 86400000),
        periodEnd: new Date(),
        cycle: req.body.cycle,
        grossAmount: net,
        commissionTotal: 0,
        refundDeductions: 0,
        netPayable: net,
        status: SettlementStatus.PENDING,
      },
      include: { vendor: { select: { id: true, shopName: true } } },
    });
    res.status(201).json(created);
  })
);

router.patch(
  '/settlements/:id/status',
  authenticate,
  requirePermission('SETTLEMENTS', 'APPROVE'),
  validateBody(
    z.object({
      status: z.nativeEnum(SettlementStatus),
      referenceNumber: z.string().optional().nullable(),
      failureReason: z.string().optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const existing = await prisma.settlement.findUniqueOrThrow({ where: { id: req.params.id } });
    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.settlement.update({
        where: { id: existing.id },
        data: {
          status: req.body.status,
          referenceNumber: req.body.referenceNumber ?? null,
          failureReason: req.body.failureReason ?? null,
          ...(req.body.status === 'APPROVED' ? { approvedAt: new Date() } : {}),
          ...(req.body.status === 'PAID' ? { paidAt: new Date() } : {}),
        },
      });
      if (req.body.status === 'PAID' && existing.status !== 'PAID') {
        await tx.vendor.update({
          where: { id: existing.vendorId },
          data: {
            pendingSettlement: { decrement: existing.netPayable },
            availableBalance: { decrement: existing.netPayable },
          },
        });
        await tx.ledgerEntry.create({
          data: {
            vendorId: existing.vendorId,
            type: 'SETTLEMENT_PAYOUT',
            amount: existing.netPayable,
            direction: 'DEBIT',
            description: `Settlement ${existing.settlementNumber} paid`,
            referenceId: req.body.referenceNumber ?? null,
          },
        });
      }
      return s;
    });
    res.json(updated);
  })
);

router.get(
  '/ledger',
  authenticate,
  requirePermission('SETTLEMENTS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const entries = await prisma.ledgerEntry.findMany({
      include: {
        vendor: { select: { shopName: true } },
        vendorOrder: { select: { subOrderNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json(entries);
  })
);

// =========================================================
// COUPONS, BANNERS, REVIEWS, COMPLAINTS, NOTIFICATIONS, SETTINGS, AUDIT
// =========================================================
router.get(
  '/coupons',
  authenticate,
  requirePermission('COUPONS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    res.json(await prisma.coupon.findMany({ include: { vendor: { select: { shopName: true } } }, orderBy: { createdAt: 'desc' } }));
  })
);

router.post(
  '/coupons',
  authenticate,
  requirePermission('COUPONS', 'ADD'),
  validateBody(
    z.object({
      code: z.string().min(3).max(30),
      title: z.string().min(2),
      description: z.string().optional().nullable(),
      discountType: z.nativeEnum(CouponDiscountType),
      discountValue: z.number().positive(),
      minOrderValue: z.number().min(0).default(0),
      maxDiscountAmount: z.number().min(0).optional().nullable(),
      usageLimitTotal: z.number().int().positive().optional().nullable(),
      usageLimitPerUser: z.number().int().positive().default(1),
      vendorId: z.string().optional().nullable(),
      expiresAt: z.string(),
    })
  ),
  asyncHandler(async (req, res) => {
    const c = await prisma.coupon.create({
      data: {
        ...req.body,
        code: req.body.code.toUpperCase().trim(),
        expiresAt: new Date(req.body.expiresAt),
      },
    });
    res.status(201).json(c);
  })
);

router.delete(
  '/coupons/:id',
  authenticate,
  requirePermission('COUPONS', 'DELETE'),
  asyncHandler(async (req, res) => {
    await prisma.coupon.update({ where: { id: req.params.id }, data: { isActive: false } });
    res.json({ message: 'Coupon deactivated.' });
  })
);

router.get(
  '/banners',
  asyncHandler(async (_req, res) => {
    res.json(await prisma.banner.findMany({ orderBy: { sortOrder: 'asc' } }));
  })
);

router.post(
  '/banners',
  authenticate,
  requirePermission('BANNERS', 'ADD'),
  validateBody(
    z.object({
      title: z.string().min(2),
      subtitle: z.string().optional().nullable(),
      imageUrl: z.string().min(1),
      linkType: z.string().optional().nullable(),
      linkValue: z.string().optional().nullable(),
      placement: z.string().default('HOME_HERO'),
      sortOrder: z.number().int().default(0),
      isActive: z.boolean().default(true),
    })
  ),
  asyncHandler(async (req, res) => {
    res.status(201).json(await prisma.banner.create({ data: req.body }));
  })
);

router.delete(
  '/banners/:id',
  authenticate,
  requirePermission('BANNERS', 'DELETE'),
  asyncHandler(async (req, res) => {
    await prisma.banner.delete({ where: { id: req.params.id } });
    res.json({ message: 'Banner removed.' });
  })
);

router.get(
  '/reviews',
  authenticate,
  requirePermission('REVIEWS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const reviews = await prisma.review.findMany({
      include: { user: { select: { fullName: true } }, vendorOrder: { select: { subOrderNumber: true } } },
      orderBy: { createdAt: 'desc' },
    });
    res.json(reviews);
  })
);

router.post(
  '/reviews',
  authenticate,
  validateBody(
    z.object({
      targetType: z.enum(['PRODUCT', 'VENDOR', 'DELIVERY_PARTNER']),
      targetId: z.string(),
      vendorOrderId: z.string().optional().nullable(),
      rating: z.number().int().min(1).max(5),
      comment: z.string().max(600).optional().nullable(),
    })
  ),
  asyncHandler(async (req, res) => {
    const review = await prisma.review.create({
      data: { ...req.body, userId: req.user!.id },
    });
    res.status(201).json(review);
  })
);

router.get(
  '/tickets',
  authenticate,
  asyncHandler(async (req, res) => {
    const isAdmin = req.user!.role === UserRoleType.SUPER_ADMIN || req.user!.role === UserRoleType.SUB_ADMIN;
    const tickets = await prisma.supportTicket.findMany({
      where: isAdmin ? {} : { createdById: req.user!.id },
      include: {
        createdBy: { select: { fullName: true, phone: true, email: true } },
        vendorOrder: { select: { subOrderNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(tickets);
  })
);

router.post(
  '/tickets',
  authenticate,
  validateBody(
    z.object({
      category: z.string().default('COMPLAINT'),
      subject: z.string().min(3),
      description: z.string().min(5),
      vendorOrderId: z.string().optional().nullable(),
      priority: z.string().default('MEDIUM'),
    })
  ),
  asyncHandler(async (req, res) => {
    const t = await prisma.supportTicket.create({
      data: { ...req.body, ticketNumber: generateTicketNumber(), createdById: req.user!.id },
    });
    res.status(201).json(t);
  })
);

router.patch(
  '/tickets/:id',
  authenticate,
  requirePermission('COMPLAINTS', 'EDIT'),
  validateBody(z.object({ status: z.nativeEnum(SupportTicketStatus), resolution: z.string().optional().nullable() })),
  asyncHandler(async (req, res) => {
    const t = await prisma.supportTicket.update({
      where: { id: req.params.id },
      data: {
        status: req.body.status,
        resolution: req.body.resolution ?? null,
        ...(req.body.status === 'RESOLVED' || req.body.status === 'CLOSED' ? { resolvedAt: new Date() } : {}),
      },
    });
    res.json(t);
  })
);

router.get(
  '/notifications',
  authenticate,
  asyncHandler(async (req, res) => {
    const all = req.query.all === 'true' && (req.user!.role === UserRoleType.SUPER_ADMIN || req.user!.role === UserRoleType.SUB_ADMIN);
    const items = await prisma.notification.findMany({
      where: all ? {} : { userId: req.user!.id },
      include: all ? { user: { select: { fullName: true, role: true } } } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(items);
  })
);

router.post(
  '/notifications/:id/read',
  authenticate,
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: { isRead: true, isAcknowledged: true, readAt: new Date() },
    });
    res.json({ ok: true });
  })
);

router.post(
  '/notifications/broadcast',
  authenticate,
  requirePermission('NOTIFICATIONS', 'MANAGE'),
  validateBody(z.object({ title: z.string().min(2), body: z.string().min(2), role: z.nativeEnum(UserRoleType).optional() })),
  asyncHandler(async (req, res) => {
    const users = await prisma.user.findMany({
      where: { isActive: true, deletedAt: null, ...(req.body.role ? { role: req.body.role } : {}) },
      select: { id: true },
    });
    for (const u of users) {
      await sendNotification({
        userId: u.id,
        title: req.body.title,
        body: req.body.body,
        event: 'PROMOTIONAL_BROADCAST',
      });
    }
    res.json({ sentCount: users.length });
  })
);

router.get(
  '/settings',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN, UserRoleType.SUB_ADMIN),
  asyncHandler(async (_req, res) => {
    res.json(await prisma.appSetting.findMany({ orderBy: { key: 'asc' } }));
  })
);

router.put(
  '/settings',
  authenticate,
  requirePermission('SETTINGS', 'EDIT'),
  asyncHandler(async (req, res) => {
    const entries = req.body as Array<{ key: string; value: any; description?: string }>;
    for (const e of entries) {
      await prisma.appSetting.upsert({
        where: { key: e.key },
        update: { value: e.value, ...(e.description ? { description: e.description } : {}) },
        create: { key: e.key, value: e.value, description: e.description ?? null },
      });
    }
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE_SETTINGS',
      module: 'SETTINGS',
      entityType: 'AppSetting',
      details: { keys: entries.map((x) => x.key) },
      ipAddress: req.ip,
    });
    res.json({ message: 'Settings saved.' });
  })
);

router.get(
  '/audit-logs',
  authenticate,
  requirePermission('AUDIT_LOGS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const logs = await prisma.auditLog.findMany({
      include: { user: { select: { fullName: true, email: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 250,
    });
    res.json(logs);
  })
);

export default router;
