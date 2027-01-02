import { Router } from 'express';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import {
  CashDepositMethod,
  CashDepositStatus,
  CashLedgerType,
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
import { uploadDeliveryReceipt } from '../../middleware/upload.middleware';
import { autoAssignDeliveryPartner, wakeScheduler } from '../../services/scheduler.service';
import { emitToRoom } from '../../services/socket.service';
import { sendNotification } from '../../services/notification.service';
import { logAudit } from '../../services/audit.service';
import { comparePassword, hashPassword } from '../../utils/auth';

const router = Router();

// =========================================================
// HELPERS
// =========================================================
function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function maskSensitive(val?: string | null, visibleTail = 4): string | null {
  if (!val) return null;
  const cleaned = val.trim();
  if (cleaned.length <= visibleTail) return 'X'.repeat(cleaned.length);
  return `${'X'.repeat(Math.max(4, cleaned.length - visibleTail))}${cleaned.slice(-visibleTail)}`;
}

function maskPhone(val?: string | null): string | null {
  if (!val) return null;
  const digits = val.replace(/\s+/g, '');
  if (digits.length <= 4) return digits;
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

function getDateRange(range?: string, start?: string, end?: string): { gte?: Date; lte?: Date } | undefined {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  if (range === 'today') {
    return { gte: startOfDay(now), lte: endOfDay(now) };
  }
  if (range === 'yesterday') {
    const y = new Date(now.getTime() - 86400000);
    return { gte: startOfDay(y), lte: endOfDay(y) };
  }
  if (range === 'week' || range === 'last7') {
    const w = new Date(now.getTime() - 6 * 86400000);
    return { gte: startOfDay(w), lte: endOfDay(now) };
  }
  if (range === 'month') {
    return { gte: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0), lte: endOfDay(now) };
  }
  if (range === 'prev_month') {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
    const e = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    return { gte: s, lte: e };
  }
  if (range === 'custom' && (start || end)) {
    const out: { gte?: Date; lte?: Date } = {};
    if (start) out.gte = startOfDay(new Date(start));
    if (end) out.lte = endOfDay(new Date(end));
    return out;
  }
  return undefined;
}

function generateEmployeeId(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  const tag = Date.now().toString().slice(-3);
  return `RW-DP-${num}${tag}`;
}

function generateDepositCode(): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = uuid().replace(/-/g, '').slice(0, 5).toUpperCase();
  return `DEP-${ymd}-${rand}`;
}

function formatPartnerProfile(partner: any, revealSensitive = false) {
  return {
    id: partner.id,
    userId: partner.userId,
    employeeId: partner.employeeId || `RW-DP-${partner.id.slice(0, 6).toUpperCase()}`,
    fullName: partner.fullName,
    mobile: partner.mobile,
    email: partner.email,
    profileImageUrl: partner.profileImageUrl,
    address: partner.address,
    serviceArea: partner.serviceArea || 'Kochi',
    aadhaarMasked: maskSensitive(partner.aadhaarNumber || partner.idProofNumber, 4),
    aadhaarNumber: revealSensitive ? (partner.aadhaarNumber || partner.idProofNumber || null) : undefined,
    drivingLicenceMasked: maskSensitive(partner.drivingLicenceNo, 4),
    drivingLicenceNo: revealSensitive ? (partner.drivingLicenceNo || null) : undefined,
    vehicleType: partner.vehicleType,
    vehicleRegistration: partner.vehicleRegistration,
    bankAccountName: partner.bankAccountName,
    bankAccountMasked: maskSensitive(partner.bankAccountNumber, 4),
    bankAccountNumber: revealSensitive ? partner.bankAccountNumber : undefined,
    bankIfsc: partner.bankIfsc,
    upiId: partner.upiId,
    status: partner.status,
    rejectionReason: partner.rejectionReason,
    isOnline: partner.isOnline,
    isBusy: partner.isBusy,
    rating: partner.rating,
    ratingCount: partner.ratingCount,
    totalDeliveries: partner.totalDeliveries,
    totalEarnings: roundMoney(partner.totalEarnings),
    totalIncentives: roundMoney(partner.totalIncentives),
    availableBalance: roundMoney(partner.availableBalance),
    codCashCollected: roundMoney(partner.codCashCollected),
    codCashDeposited: roundMoney(partner.codCashDeposited),
    codPendingAmount: roundMoney(partner.codPendingAmount),
    currentLatitude: partner.currentLatitude,
    currentLongitude: partner.currentLongitude,
    joinedAt: partner.joinedAt || partner.createdAt,
    approvedAt: partner.approvedAt,
    createdAt: partner.createdAt,
  };
}

/**
 * Authoritative server-side COD cash summary for a delivery partner.
 * Pending Amount = Total Cash Collected - Approved Deposits + Net Admin Adjustments
 */
async function computePartnerCash(tx: any, partnerId: string) {
  const [collAgg, depApprovedAgg, depPendingAgg, adjAgg] = await Promise.all([
    tx.codCashCollection.aggregate({
      where: { deliveryPartnerId: partnerId },
      _sum: { amount: true },
    }),
    tx.cashDepositRequest.aggregate({
      where: { deliveryPartnerId: partnerId, status: CashDepositStatus.APPROVED },
      _sum: { amount: true },
    }),
    tx.cashDepositRequest.aggregate({
      where: { deliveryPartnerId: partnerId, status: CashDepositStatus.PENDING_VERIFICATION },
      _sum: { amount: true },
    }),
    tx.cashReconciliationEntry.aggregate({
      where: { deliveryPartnerId: partnerId, type: CashLedgerType.ADMIN_ADJUSTMENT },
      _sum: { amount: true },
    }),
  ]);

  const totalCollected = roundMoney(collAgg._sum?.amount || 0);
  const totalDeposited = roundMoney(depApprovedAgg._sum?.amount || 0);
  const pendingVerificationAmount = roundMoney(depPendingAgg._sum?.amount || 0);
  const totalAdjustments = roundMoney(adjAgg._sum?.amount || 0);
  const pendingAmount = roundMoney(Math.max(0, totalCollected - totalDeposited + totalAdjustments));

  return {
    totalCollected,
    totalDeposited,
    pendingVerificationAmount,
    totalAdjustments,
    pendingAmount,
  };
}

async function getDeliveryPartnerForUser(userId: string) {
  return prisma.deliveryPartner.findUnique({ where: { userId } });
}

function escapeCsv(val: any): string {
  const s = String(val ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

const ASSIGNMENT_FULL_INCLUDE = {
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
  earningRecord: true,
  codCollection: true,
};

// =========================================================
// DELIVERY PARTNER SELF-SERVICE
// =========================================================
const registerSchema = z.object({
  fullName: z.string().min(2),
  mobile: z.string().min(8).max(20),
  email: z.string().email().optional().nullable(),
  address: z.string().min(5),
  serviceArea: z.string().optional().nullable(),
  aadhaarNumber: z.string().optional().nullable(),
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
          employeeId: generateEmployeeId(),
          userId: req.user!.id,
          status: DeliveryPartnerStatus.SUBMITTED,
        },
      });
    });

    res.status(201).json(formatPartnerProfile(partner, false));
  })
);

// Home Dashboard (Comprehensive Summary Cards + Cash + Recent Deliveries)
router.get(
  '/me/dashboard',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Delivery partner profile not found.' });

    const todayRange = getDateRange('today')!;
    const weekRange = getDateRange('week')!;
    const monthRange = getDateRange('month')!;

    const [
      assignments,
      cash,
      todayEarnAgg,
      weekEarnAgg,
      monthEarnAgg,
      todayCodAgg,
      deliveredCount,
      unreadNotifications,
    ] = await Promise.all([
      prisma.deliveryAssignment.findMany({
        where: { deliveryPartnerId: partner.id },
        include: ASSIGNMENT_FULL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take: 40,
      }),
      computePartnerCash(prisma, partner.id),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: todayRange },
        _sum: { totalEarning: true, baseEarning: true, incentiveAmount: true },
      }),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: weekRange },
        _sum: { totalEarning: true },
      }),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: monthRange },
        _sum: { totalEarning: true },
      }),
      prisma.codCashCollection.aggregate({
        where: { deliveryPartnerId: partner.id, collectedAt: todayRange },
        _sum: { amount: true },
      }),
      prisma.deliveryAssignment.count({
        where: { deliveryPartnerId: partner.id, status: DeliveryAssignmentStatus.DELIVERED },
      }),
      prisma.notification.count({
        where: { userId: req.user!.id, isRead: false },
      }),
    ]);

    const offeredAssignments = assignments.filter((a) => a.status === 'OFFERED');
    const activeAssignments = assignments.filter((a) => a.status === 'ACCEPTED' || a.status === 'PICKED_UP');
    const completedAssignments = assignments.filter((a) => a.status === 'DELIVERED');

    res.json({
      partner: formatPartnerProfile(partner, false),
      summary: {
        activeOrdersCount: activeAssignments.length,
        getOrdersCount: offeredAssignments.length,
        totalDelivered: Math.max(partner.totalDeliveries, deliveredCount),
        pendingAmountToPay: cash.pendingAmount,
        pendingVerificationAmount: cash.pendingVerificationAmount,
        totalCashCollected: cash.totalCollected,
        totalCashDeposited: cash.totalDeposited,
        todayCashCollected: roundMoney(todayCodAgg._sum.amount || 0),
        todayEarnings: roundMoney(todayEarnAgg._sum.totalEarning || 0),
        todayBaseEarnings: roundMoney(todayEarnAgg._sum.baseEarning || 0),
        todayIncentives: roundMoney(todayEarnAgg._sum.incentiveAmount || 0),
        weeklyEarnings: roundMoney(weekEarnAgg._sum.totalEarning || 0),
        monthlyEarnings: roundMoney(monthEarnAgg._sum.totalEarning || 0),
        unreadNotifications,
      },
      offeredAssignments,
      activeAssignments,
      completedAssignments: completedAssignments.slice(0, 15),
      dailyEarnings: roundMoney(todayEarnAgg._sum.totalEarning || 0),
      weeklyEarnings: roundMoney(weekEarnAgg._sum.totalEarning || 0),
    });
  })
);

router.patch(
  '/me/online',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ isOnline: z.boolean(), latitude: z.number().optional(), longitude: z.number().optional() })),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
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
    res.json(formatPartnerProfile(updated, false));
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
    const partner = await getDeliveryPartnerForUser(req.user!.id);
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

// =========================================================
// EARNINGS MODULE
// =========================================================
router.get(
  '/me/earnings',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const { range = 'month', start, end, page = '1', limit = '30' } = req.query as Record<string, string>;
    const dateFilter = getDateRange(range, start, end);
    const p = Math.max(1, Number(page) || 1);
    const lim = Math.min(100, Math.max(1, Number(limit) || 30));

    const where: any = {
      deliveryPartnerId: partner.id,
      ...(dateFilter ? { deliveredAt: dateFilter } : {}),
    };

    const [
      todayAgg,
      weekAgg,
      monthAgg,
      totalAgg,
      filteredAgg,
      records,
      totalCount,
    ] = await Promise.all([
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: getDateRange('today') },
        _sum: { totalEarning: true, baseEarning: true, incentiveAmount: true },
        _count: true,
      }),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: getDateRange('week') },
        _sum: { totalEarning: true },
        _count: true,
      }),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id, deliveredAt: getDateRange('month') },
        _sum: { totalEarning: true },
        _count: true,
      }),
      prisma.deliveryEarning.aggregate({
        where: { deliveryPartnerId: partner.id },
        _sum: { totalEarning: true, baseEarning: true, incentiveAmount: true },
        _count: true,
      }),
      prisma.deliveryEarning.aggregate({
        where,
        _sum: { totalEarning: true, baseEarning: true, incentiveAmount: true },
        _count: true,
      }),
      prisma.deliveryEarning.findMany({
        where,
        orderBy: { deliveredAt: 'desc' },
        skip: (p - 1) * lim,
        take: lim,
      }),
      prisma.deliveryEarning.count({ where }),
    ]);

    res.json({
      summary: {
        todayEarnings: roundMoney(todayAgg._sum.totalEarning || 0),
        weekEarnings: roundMoney(weekAgg._sum.totalEarning || 0),
        monthEarnings: roundMoney(monthAgg._sum.totalEarning || 0),
        totalEarnings: roundMoney(totalAgg._sum.totalEarning || 0),
        totalBaseEarnings: roundMoney(totalAgg._sum.baseEarning || 0),
        totalIncentives: roundMoney(totalAgg._sum.incentiveAmount || 0),
        completedDeliveries: totalAgg._count,
      },
      filteredSummary: {
        baseEarnings: roundMoney(filteredAgg._sum.baseEarning || 0),
        incentives: roundMoney(filteredAgg._sum.incentiveAmount || 0),
        totalEarnings: roundMoney(filteredAgg._sum.totalEarning || 0),
        deliveries: filteredAgg._count,
      },
      records,
      pagination: { page: p, limit: lim, total: totalCount, totalPages: Math.ceil(totalCount / lim) },
    });
  })
);

// =========================================================
// CASH MANAGEMENT MODULE (COD Collections, Deposits, Reconciliation)
// =========================================================
router.get(
  '/me/cash',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const [summary, collections, deposits, reconciliation] = await Promise.all([
      computePartnerCash(prisma, partner.id),
      prisma.codCashCollection.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { collectedAt: 'desc' },
        take: 100,
      }),
      prisma.cashDepositRequest.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.cashReconciliationEntry.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    // Calculate reconciliation breakdown
    const codSum = reconciliation
      .filter((r) => r.type === CashLedgerType.COD_COLLECTION)
      .reduce((s, r) => s + r.amount, 0);
    const depSum = reconciliation
      .filter((r) => r.type === CashLedgerType.DEPOSIT_APPROVED)
      .reduce((s, r) => s + Math.abs(r.amount), 0);
    const adjSum = reconciliation
      .filter((r) => r.type === CashLedgerType.ADMIN_ADJUSTMENT)
      .reduce((s, r) => s + r.amount, 0);
    const openingBalance =
      reconciliation.length > 0 ? reconciliation[reconciliation.length - 1].openingBalance : 0;

    res.json({
      summary,
      reconciliationSummary: {
        openingPendingBalance: roundMoney(openingBalance),
        newCodCollections: roundMoney(codSum),
        confirmedDeposits: roundMoney(depSum),
        authorizedAdjustments: roundMoney(adjSum),
        closingPendingBalance: summary.pendingAmount,
      },
      collections,
      deposits,
      reconciliation,
    });
  })
);

// Submit a cash deposit request (DOES NOT reduce pending cash until Admin approves!)
const createDepositSchema = z.object({
  amount: z.coerce.number().positive('Deposit amount must be greater than zero.'),
  depositDate: z.string().optional(),
  method: z.nativeEnum(CashDepositMethod),
  transactionRef: z.string().max(120).optional().nullable(),
  remarks: z.string().max(400).optional().nullable(),
  receiptUrl: z.string().max(500).optional().nullable(),
});

router.post(
  '/me/cash/deposits',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  uploadDeliveryReceipt.single('receipt'),
  asyncHandler(async (req, res) => {
    const parsed = createDepositSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid deposit details.' });
    }
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const amount = roundMoney(parsed.data.amount);
    const txnRef = parsed.data.transactionRef?.trim() || null;

    if (parsed.data.method !== CashDepositMethod.OFFICE_CASH && !txnRef) {
      return res.status(400).json({ error: 'Transaction / Reference ID is required for UPI or Bank Transfer.' });
    }

    // Check server-side cash balance
    const cash = await computePartnerCash(prisma, partner.id);
    if (cash.pendingAmount <= 0) {
      return res.status(400).json({ error: 'You have no pending company cash to deposit.' });
    }
    if (amount > roundMoney(cash.pendingAmount + 0.01)) {
      return res.status(400).json({
        error: `Deposit amount (₹${amount}) exceeds pending company cash (₹${cash.pendingAmount}).`,
      });
    }

    // Prevent duplicate deposit submission (same txnRef or identical pending deposit)
    if (txnRef) {
      const dupRef = await prisma.cashDepositRequest.findFirst({
        where: {
          deliveryPartnerId: partner.id,
          transactionRef: txnRef,
          status: { in: [CashDepositStatus.PENDING_VERIFICATION, CashDepositStatus.APPROVED] },
        },
      });
      if (dupRef) {
        return res.status(409).json({ error: 'A deposit with this transaction reference already exists.' });
      }
    }

    const dupPending = await prisma.cashDepositRequest.findFirst({
      where: {
        deliveryPartnerId: partner.id,
        amount,
        method: parsed.data.method,
        status: CashDepositStatus.PENDING_VERIFICATION,
        createdAt: { gt: new Date(Date.now() - 10 * 60 * 1000) },
      },
    });
    if (dupPending) {
      return res.status(409).json({ error: 'An identical deposit request was just submitted and is pending verification.' });
    }

    const receiptUrl = req.file
      ? `/uploads/delivery/${req.file.filename}`
      : parsed.data.receiptUrl || null;

    const deposit = await prisma.cashDepositRequest.create({
      data: {
        depositCode: generateDepositCode(),
        deliveryPartnerId: partner.id,
        amount,
        depositDate: parsed.data.depositDate ? new Date(parsed.data.depositDate) : new Date(),
        method: parsed.data.method,
        transactionRef: txnRef,
        receiptUrl,
        remarks: parsed.data.remarks?.trim() || null,
        status: CashDepositStatus.PENDING_VERIFICATION,
      },
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CASH_DEPOSIT_SUBMITTED',
      module: 'DELIVERY_PARTNERS',
      entityType: 'CashDepositRequest',
      entityId: deposit.id,
      details: { amount, method: deposit.method, transactionRef: txnRef, depositCode: deposit.depositCode },
      ipAddress: req.ip,
    });

    emitToRoom('admin:all', 'admin:cash_deposit_submitted', {
      depositId: deposit.id,
      depositCode: deposit.depositCode,
      partnerName: partner.fullName,
      amount: deposit.amount,
      method: deposit.method,
    });

    res.status(201).json({
      deposit,
      message: 'Deposit request submitted for verification. Pending balance will update once approved by Super Admin.',
    });
  })
);

// =========================================================
// ORDER ACTIVITY & ORDERS LOG MODULE
// =========================================================
router.get(
  '/me/orders',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const { category = 'all', range, start, end, page = '1', limit = '30' } = req.query as Record<string, string>;
    const p = Math.max(1, Number(page) || 1);
    const lim = Math.min(100, Math.max(1, Number(limit) || 30));
    const dateFilter = getDateRange(range, start, end);

    const where: any = { deliveryPartnerId: partner.id };
    if (category === 'new') {
      where.status = DeliveryAssignmentStatus.OFFERED;
    } else if (category === 'accepted' || category === 'pickup_pending') {
      where.status = DeliveryAssignmentStatus.ACCEPTED;
    } else if (category === 'picked_up' || category === 'out_for_delivery') {
      where.status = DeliveryAssignmentStatus.PICKED_UP;
    } else if (category === 'delivered') {
      where.status = DeliveryAssignmentStatus.DELIVERED;
      if (dateFilter) where.deliveredAt = dateFilter;
    } else if (category === 'cancelled') {
      where.status = { in: [DeliveryAssignmentStatus.CANCELLED, DeliveryAssignmentStatus.REJECTED, DeliveryAssignmentStatus.EXPIRED] };
    } else if (dateFilter) {
      where.createdAt = dateFilter;
    }

    const [orders, total, countsRaw] = await Promise.all([
      prisma.deliveryAssignment.findMany({
        where,
        include: ASSIGNMENT_FULL_INCLUDE,
        orderBy: category === 'delivered' ? { deliveredAt: 'desc' } : { createdAt: 'desc' },
        skip: (p - 1) * lim,
        take: lim,
      }),
      prisma.deliveryAssignment.count({ where }),
      prisma.deliveryAssignment.groupBy({
        by: ['status'],
        where: { deliveryPartnerId: partner.id },
        _count: true,
      }),
    ]);

    const cMap: Record<string, number> = {};
    countsRaw.forEach((r) => { cMap[r.status] = r._count; });

    // Mask customer phone on completed/cancelled orders for privacy
    const sanitized = orders.map((a) => {
      const hidePhone = a.status === 'DELIVERED' || a.status === 'CANCELLED' || a.status === 'REJECTED' || a.status === 'EXPIRED';
      const custUser = a.vendorOrder?.order?.customer?.user;
      if (hidePhone && custUser) {
        return {
          ...a,
          vendorOrder: {
            ...a.vendorOrder,
            order: {
              ...a.vendorOrder.order,
              customer: {
                ...a.vendorOrder.order.customer,
                user: { ...custUser, phone: maskPhone(custUser.phone) },
              },
            },
          },
        };
      }
      return a;
    });

    res.json({
      orders: sanitized,
      counts: {
        new: cMap.OFFERED || 0,
        accepted: cMap.ACCEPTED || 0,
        pickup_pending: cMap.ACCEPTED || 0,
        picked_up: cMap.PICKED_UP || 0,
        out_for_delivery: cMap.PICKED_UP || 0,
        delivered: cMap.DELIVERED || 0,
        cancelled: (cMap.CANCELLED || 0) + (cMap.REJECTED || 0) + (cMap.EXPIRED || 0),
      },
      pagination: { page: p, limit: lim, total, totalPages: Math.ceil(total / lim) },
    });
  })
);

router.get(
  '/me/orders/:id',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const a = await prisma.deliveryAssignment.findFirst({
      where: { id: req.params.id, deliveryPartnerId: partner.id },
      include: ASSIGNMENT_FULL_INCLUDE,
    });
    if (!a) return res.status(404).json({ error: 'Order assignment not found.' });

    const hidePhone = a.status === 'DELIVERED' || a.status === 'CANCELLED' || a.status === 'REJECTED' || a.status === 'EXPIRED';
    const custUser = a.vendorOrder?.order?.customer?.user;
    if (hidePhone && custUser) {
      a.vendorOrder.order.customer.user = { ...custUser, phone: maskPhone(custUser.phone) as string };
    }
    res.json(a);
  })
);

// =========================================================
// REPORTS MODULE (Authorized own data + CSV export)
// =========================================================
router.get(
  '/me/reports',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const { range = 'month', start, end } = req.query as Record<string, string>;
    const dateFilter = getDateRange(range, start, end);

    const [assignments, earnings, collections, deposits, cashSummary] = await Promise.all([
      prisma.deliveryAssignment.findMany({
        where: {
          deliveryPartnerId: partner.id,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        include: {
          vendorOrder: {
            include: {
              vendor: { select: { shopName: true } },
              order: { select: { paymentMethod: true, orderNumber: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.deliveryEarning.findMany({
        where: {
          deliveryPartnerId: partner.id,
          ...(dateFilter ? { deliveredAt: dateFilter } : {}),
        },
        orderBy: { deliveredAt: 'desc' },
      }),
      prisma.codCashCollection.findMany({
        where: {
          deliveryPartnerId: partner.id,
          ...(dateFilter ? { collectedAt: dateFilter } : {}),
        },
        orderBy: { collectedAt: 'desc' },
      }),
      prisma.cashDepositRequest.findMany({
        where: {
          deliveryPartnerId: partner.id,
          ...(dateFilter ? { createdAt: dateFilter } : {}),
        },
        orderBy: { createdAt: 'desc' },
      }),
      computePartnerCash(prisma, partner.id),
    ]);

    const deliveredCount = assignments.filter((a) => a.status === 'DELIVERED').length;
    const acceptedCount = assignments.filter((a) => ['ACCEPTED', 'PICKED_UP', 'DELIVERED'].includes(a.status)).length;
    const cancelledCount = assignments.filter((a) => a.status === 'CANCELLED').length;
    const rejectedCount = assignments.filter((a) => a.status === 'REJECTED' || a.status === 'EXPIRED').length;
    const codOrders = collections.length;
    const cashCollected = roundMoney(collections.reduce((s, c) => s + c.amount, 0));
    const totalEarnings = roundMoney(earnings.reduce((s, e) => s + e.totalEarning, 0));
    const approvedDeposits = roundMoney(
      deposits.filter((d) => d.status === 'APPROVED').reduce((s, d) => s + d.amount, 0)
    );

    // Date-wise aggregation
    const byDate: Record<string, { date: string; assigned: number; delivered: number; cancelled: number; codCollected: number; earnings: number }> = {};
    const ensure = (d: string) => {
      if (!byDate[d]) byDate[d] = { date: d, assigned: 0, delivered: 0, cancelled: 0, codCollected: 0, earnings: 0 };
      return byDate[d];
    };
    assignments.forEach((a) => {
      const k = a.createdAt.toISOString().slice(0, 10);
      const row = ensure(k);
      row.assigned += 1;
      if (a.status === 'DELIVERED') row.delivered += 1;
      if (a.status === 'CANCELLED') row.cancelled += 1;
    });
    collections.forEach((c) => {
      ensure(c.collectedAt.toISOString().slice(0, 10)).codCollected = roundMoney(
        ensure(c.collectedAt.toISOString().slice(0, 10)).codCollected + c.amount
      );
    });
    earnings.forEach((e) => {
      ensure(e.deliveredAt.toISOString().slice(0, 10)).earnings = roundMoney(
        ensure(e.deliveredAt.toISOString().slice(0, 10)).earnings + e.totalEarning
      );
    });

    res.json({
      summary: {
        totalAssignedOrders: assignments.length,
        totalAcceptedOrders: acceptedCount,
        totalDeliveredOrders: deliveredCount,
        totalCancelledOrders: cancelledCount,
        totalRejectedOrders: rejectedCount,
        totalCodOrders: codOrders,
        totalCashCollected: cashCollected,
        totalDeliveryEarnings: totalEarnings,
        totalApprovedDeposits: approvedDeposits,
        pendingCompanyCash: cashSummary.pendingAmount,
      },
      dailyBreakdown: Object.values(byDate).sort((a, b) => b.date.localeCompare(a.date)),
      orders: assignments.map((a) => ({
        id: a.id,
        orderNumber: a.vendorOrder.subOrderNumber,
        vendorName: a.vendorOrder.vendor.shopName,
        status: a.status,
        paymentMethod: a.vendorOrder.order.paymentMethod,
        orderAmount: a.vendorOrder.totalAmount,
        earningAmount: a.earningAmount,
        createdAt: a.createdAt,
        deliveredAt: a.deliveredAt,
      })),
      earnings,
      collections,
      deposits,
    });
  })
);

router.get(
  '/me/reports/export',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const { range = 'month', start, end } = req.query as Record<string, string>;
    const dateFilter = getDateRange(range, start, end);

    const assignments = await prisma.deliveryAssignment.findMany({
      where: {
        deliveryPartnerId: partner.id,
        ...(dateFilter ? { createdAt: dateFilter } : {}),
      },
      include: {
        vendorOrder: { include: { vendor: true, order: true } },
        earningRecord: true,
        codCollection: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const header = ['Order Number', 'Date', 'Vendor', 'Status', 'Payment', 'Order Amount (INR)', 'COD Collected (INR)', 'Base Earning (INR)', 'Incentive (INR)', 'Total Earning (INR)'];
    const rows = assignments.map((a) => [
      a.vendorOrder.subOrderNumber,
      a.createdAt.toISOString(),
      a.vendorOrder.vendor.shopName,
      a.status,
      a.vendorOrder.order.paymentMethod,
      a.vendorOrder.totalAmount,
      a.codCollection?.amount || 0,
      a.earningRecord?.baseEarning || 0,
      a.earningRecord?.incentiveAmount || 0,
      a.earningRecord?.totalEarning || 0,
    ]);
    const csv = [header, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="rocketwheel-delivery-report-${range}.csv"`);
    res.send(csv);
  })
);

// =========================================================
// PROFILE & NOTIFICATIONS MODULE
// =========================================================
router.get(
  '/me/profile',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });
    res.json(formatPartnerProfile(partner, false));
  })
);

const updateOwnProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  email: z.string().email().optional().nullable(),
  address: z.string().min(4).max(300).optional(),
  vehicleType: z.enum(['BIKE', 'SCOOTER', 'CYCLE', 'EV', 'AUTO']).optional(),
  vehicleRegistration: z.string().max(40).optional().nullable(),
  bankAccountName: z.string().max(120).optional().nullable(),
  bankAccountNumber: z.string().max(40).optional().nullable(),
  bankIfsc: z.string().max(20).optional().nullable(),
  upiId: z.string().max(120).optional().nullable(),
});

router.patch(
  '/me/profile',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(updateOwnProfileSchema),
  asyncHandler(async (req, res) => {
    const partner = await getDeliveryPartnerForUser(req.user!.id);
    if (!partner) return res.status(404).json({ error: 'Partner profile not found.' });

    const updated = await prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: req.body,
    });
    if (req.body.fullName) {
      await prisma.user.update({ where: { id: req.user!.id }, data: { fullName: req.body.fullName } });
    }
    res.json(formatPartnerProfile(updated, false));
  })
);

router.post(
  '/me/change-password',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(6).max(128) })),
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.id } });
    if (!user || !user.passwordHash) return res.status(400).json({ error: 'Password login not enabled.' });
    const ok = await comparePassword(req.body.currentPassword, user.passwordHash);
    if (!ok) return res.status(400).json({ error: 'Current password is incorrect.' });

    const newHash = await hashPassword(req.body.newPassword);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
    res.json({ message: 'Password updated successfully.' });
  })
);

router.get(
  '/me/notifications',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    const list = await prisma.notification.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(list);
  })
);

router.patch(
  '/me/notifications/:id/read',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { id: req.params.id, userId: req.user!.id },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ ok: true });
  })
);

router.post(
  '/me/notifications/read-all',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    res.json({ ok: true });
  })
);

// =========================================================
// ASSIGNMENT ACTIONS (ACCEPT / REJECT / PICKUP / COMPLETE)
// =========================================================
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
      const prev = await prisma.deliveryAssignment.findMany({
        where: { vendorOrderId: assignment.vendorOrderId },
        select: { deliveryPartnerId: true },
      });
      autoAssignDeliveryPartner(assignment.vendorOrderId, prev.map((x) => x.deliveryPartnerId)).catch(() => {});
      return res.json({ status: 'REJECTED', reassigned: true });
    }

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

// Verify OTP & complete delivery (atomically records Earning + COD Cash Collection + Reconciliation!)
router.post(
  '/assignments/:id/complete',
  authenticate,
  requireRole(UserRoleType.DELIVERY_PARTNER),
  validateBody(z.object({ otp: z.string().min(4).max(6).optional(), deliveryNote: z.string().max(250).optional() })),
  asyncHandler(async (req, res) => {
    const assignment = await prisma.deliveryAssignment.findFirst({
      where: { id: req.params.id, deliveryPartnerId: req.user!.deliveryPartnerId! },
      include: {
        vendorOrder: {
          include: {
            vendor: true,
            order: { include: { customer: { include: { user: true } } } },
          },
        },
      },
    });
    if (!assignment) return res.status(404).json({ error: 'Assignment not found.' });
    if (assignment.status === DeliveryAssignmentStatus.DELIVERED) {
      return res.status(409).json({ error: 'Order is already marked as delivered.' });
    }
    if (assignment.status !== DeliveryAssignmentStatus.PICKED_UP) {
      return res.status(400).json({ error: 'Confirm order pickup first.' });
    }

    const vo = assignment.vendorOrder;
    const otpSetting = await prisma.appSetting.findUnique({ where: { key: 'delivery_otp_required' } });
    const otpRequired = otpSetting ? otpSetting.value !== false && otpSetting.value !== 'false' : true;
    if (otpRequired && vo.deliveryOtp) {
      if (!req.body.otp || vo.deliveryOtp !== req.body.otp.trim()) {
        return res.status(400).json({ error: 'Invalid delivery OTP. Please confirm with customer.' });
      }
    }

    const deliveredAt = new Date();
    const baseEarning = roundMoney(assignment.earningAmount);
    const incentiveAmount = roundMoney(assignment.incentiveAmount || 0);
    const totalEarning = roundMoney(baseEarning + incentiveAmount);
    const isCod = vo.order.paymentMethod === 'COD';
    const codAmount = isCod ? roundMoney(vo.totalAmount) : 0;

    await prisma.$transaction(async (tx) => {
      // Idempotent guard inside transaction
      const claimed = await tx.deliveryAssignment.updateMany({
        where: { id: assignment.id, status: DeliveryAssignmentStatus.PICKED_UP },
        data: {
          status: DeliveryAssignmentStatus.DELIVERED,
          deliveredAt,
          otpVerifiedAt: vo.deliveryOtp ? deliveredAt : null,
          deliveryNote: req.body.deliveryNote?.trim() || null,
        },
      });
      if (claimed.count === 0) {
        throw Object.assign(new Error('Order was already completed.'), { statusCode: 409 });
      }

      await tx.vendorOrder.update({
        where: { id: vo.id },
        data: {
          status: OrderStatus.DELIVERED,
          deliveredAt,
          statusHistory: {
            create: {
              fromStatus: vo.status,
              toStatus: OrderStatus.DELIVERED,
              actorUserId: req.user!.id,
              actorRole: 'DELIVERY_PARTNER',
              note: vo.deliveryOtp ? 'Delivery verified via OTP and completed' : 'Delivery completed',
            },
          },
        },
      });

      // Record unique DeliveryEarning (prevents duplicates via @unique)
      await tx.deliveryEarning.upsert({
        where: { assignmentId: assignment.id },
        update: {},
        create: {
          deliveryPartnerId: assignment.deliveryPartnerId,
          assignmentId: assignment.id,
          vendorOrderId: vo.id,
          orderNumber: vo.subOrderNumber,
          vendorName: vo.vendor.shopName,
          baseEarning,
          incentiveAmount,
          totalEarning,
          deliveredAt,
        },
      });

      // Record COD Cash Collection & Reconciliation Entry if COD!
      let newCodCollectedDelta = 0;
      if (isCod && codAmount > 0) {
        await tx.payment.updateMany({
          where: { orderId: vo.orderId },
          data: { status: PaymentStatus.CAPTURED, paidAt: deliveredAt },
        });
        await tx.order.update({
          where: { id: vo.orderId },
          data: { paymentStatus: PaymentStatus.CAPTURED },
        });

        const existingCash = await computePartnerCash(tx, assignment.deliveryPartnerId);
        await tx.codCashCollection.upsert({
          where: { vendorOrderId: vo.id },
          update: {},
          create: {
            deliveryPartnerId: assignment.deliveryPartnerId,
            assignmentId: assignment.id,
            vendorOrderId: vo.id,
            orderNumber: vo.subOrderNumber,
            vendorName: vo.vendor.shopName,
            customerName: vo.order.customer.user.fullName,
            amount: codAmount,
            collectedAt: deliveredAt,
          },
        });
        await tx.cashReconciliationEntry.create({
          data: {
            deliveryPartnerId: assignment.deliveryPartnerId,
            type: CashLedgerType.COD_COLLECTION,
            referenceId: vo.subOrderNumber,
            description: `COD collected from customer for order ${vo.subOrderNumber} (${vo.vendor.shopName})`,
            openingBalance: existingCash.pendingAmount,
            amount: codAmount,
            closingBalance: roundMoney(existingCash.pendingAmount + codAmount),
            actorUserId: req.user!.id,
          },
        });
        newCodCollectedDelta = codAmount;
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
            amount: totalEarning,
            direction: 'CREDIT',
            description: `Delivery partner earning for ${vo.subOrderNumber}`,
          },
        ],
      });

      // Recompute authoritative cash & credit delivery partner atomically
      const cashAfter = await computePartnerCash(tx, assignment.deliveryPartnerId);
      await tx.deliveryPartner.update({
        where: { id: assignment.deliveryPartnerId },
        data: {
          totalDeliveries: { increment: 1 },
          totalEarnings: { increment: totalEarning },
          totalIncentives: { increment: incentiveAmount },
          availableBalance: { increment: totalEarning },
          codCashCollected: cashAfter.totalCollected,
          codCashDeposited: cashAfter.totalDeposited,
          codPendingAmount: cashAfter.pendingAmount,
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
    emitToRoom('admin:all', 'admin:order_event', {
      vendorOrderId: vo.id,
      status: OrderStatus.DELIVERED,
      codCollected: isCod ? codAmount : 0,
    });
    res.json({
      message: 'Delivery completed successfully!',
      earningAdded: totalEarning,
      codCollected: isCod ? codAmount : 0,
    });
  })
);

// =========================================================
// SUPER ADMIN / AUTHORIZED STAFF: Delivery Boy & Cash Management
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
      include: {
        user: { select: { isActive: true, email: true, phone: true } },
        _count: { select: { assignments: true } },
      },
      orderBy: [{ isOnline: 'desc' }, { createdAt: 'desc' }],
    });
    const isSuper = req.user!.role === UserRoleType.SUPER_ADMIN;
    res.json(
      partners.map((p) => ({
        ...formatPartnerProfile(p, false),
        isActive: p.user?.isActive ?? true,
        assignmentsCount: p._count.assignments,
        aadhaarMasked: isSuper ? formatPartnerProfile(p, false).aadhaarMasked : maskSensitive(p.aadhaarNumber, 2),
      }))
    );
  })
);

const createPartnerAdminSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  mobile: z.string().min(8).max(20),
  password: z.string().min(6).max(128),
  address: z.string().min(3),
  serviceArea: z.string().optional().nullable(),
  aadhaarNumber: z.string().optional().nullable(),
  drivingLicenceNo: z.string().optional().nullable(),
  vehicleType: z.enum(['BIKE', 'SCOOTER', 'CYCLE', 'EV', 'AUTO']).default('BIKE'),
  vehicleRegistration: z.string().optional().nullable(),
  employeeId: z.string().optional().nullable(),
});

router.post(
  '/partners',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'ADD'),
  validateBody(createPartnerAdminSchema),
  asyncHandler(async (req, res) => {
    const email = req.body.email.trim().toLowerCase();
    const existing = await prisma.user.findFirst({
      where: { OR: [{ email }, { phone: req.body.mobile.trim() }] },
    });
    if (existing) {
      return res.status(409).json({ error: 'A user with this email or mobile already exists.' });
    }
    const employeeId = req.body.employeeId?.trim() || generateEmployeeId();
    const dupEmp = await prisma.deliveryPartner.findUnique({ where: { employeeId } });
    if (dupEmp) {
      return res.status(409).json({ error: 'Employee ID already exists.' });
    }

    const passwordHash = await hashPassword(req.body.password);
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          phone: req.body.mobile.trim(),
          fullName: req.body.fullName.trim(),
          passwordHash,
          role: UserRoleType.DELIVERY_PARTNER,
          isActive: true,
          isVerified: true,
        },
      });
      return tx.deliveryPartner.create({
        data: {
          userId: user.id,
          employeeId,
          fullName: req.body.fullName.trim(),
          mobile: req.body.mobile.trim(),
          email,
          address: req.body.address.trim(),
          serviceArea: req.body.serviceArea?.trim() || 'Kochi',
          aadhaarNumber: req.body.aadhaarNumber?.trim() || null,
          drivingLicenceNo: req.body.drivingLicenceNo?.trim() || null,
          vehicleType: req.body.vehicleType,
          vehicleRegistration: req.body.vehicleRegistration?.trim() || null,
          status: DeliveryPartnerStatus.APPROVED,
          approvedAt: new Date(),
        },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE_DELIVERY_PARTNER',
      module: 'DELIVERY_PARTNERS',
      entityType: 'DeliveryPartner',
      entityId: created.id,
      details: { employeeId, fullName: created.fullName, email },
      ipAddress: req.ip,
    });

    res.status(201).json(formatPartnerProfile(created, false));
  })
);

router.get(
  '/partners/:id/detail',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const reveal = req.query.reveal === 'true' && req.user!.role === UserRoleType.SUPER_ADMIN;
    const partner = await prisma.deliveryPartner.findUnique({
      where: { id: req.params.id },
      include: { user: { select: { isActive: true, lastLoginAt: true } } },
    });
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found.' });

    const [cash, assignments, earnings, deposits, reconciliation] = await Promise.all([
      computePartnerCash(prisma, partner.id),
      prisma.deliveryAssignment.findMany({
        where: { deliveryPartnerId: partner.id },
        include: { vendorOrder: { include: { vendor: true, order: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.deliveryEarning.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { deliveredAt: 'desc' },
        take: 30,
      }),
      prisma.cashDepositRequest.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      prisma.cashReconciliationEntry.findMany({
        where: { deliveryPartnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    res.json({
      partner: {
        ...formatPartnerProfile(partner, reveal),
        isActive: partner.user?.isActive ?? true,
        lastLoginAt: partner.user?.lastLoginAt,
      },
      cash,
      assignments,
      earnings,
      deposits,
      reconciliation,
    });
  })
);

router.patch(
  '/partners/:id',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'EDIT'),
  validateBody(
    z.object({
      fullName: z.string().min(2).optional(),
      mobile: z.string().min(8).optional(),
      address: z.string().min(3).optional(),
      serviceArea: z.string().optional().nullable(),
      aadhaarNumber: z.string().optional().nullable(),
      drivingLicenceNo: z.string().optional().nullable(),
      vehicleType: z.enum(['BIKE', 'SCOOTER', 'CYCLE', 'EV', 'AUTO']).optional(),
      vehicleRegistration: z.string().optional().nullable(),
      isActive: z.boolean().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({ where: { id: req.params.id } });
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found.' });

    const { isActive, ...partnerFields } = req.body;
    const updated = await prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: partnerFields,
    });
    if (typeof isActive === 'boolean') {
      await prisma.user.update({ where: { id: partner.userId }, data: { isActive } });
    }
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE_DELIVERY_PARTNER',
      module: 'DELIVERY_PARTNERS',
      entityType: 'DeliveryPartner',
      entityId: updated.id,
      ipAddress: req.ip,
    });
    res.json(formatPartnerProfile(updated, false));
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

// Safe removal/archival of delivery partner (blocks if active orders remain)
router.delete(
  '/partners/:id',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'DELETE'),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({ where: { id: req.params.id } });
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found.' });

    const activeAssignments = await prisma.deliveryAssignment.findMany({
      where: {
        deliveryPartnerId: partner.id,
        status: { in: ['OFFERED', 'ACCEPTED', 'PICKED_UP'] },
      },
      include: { vendorOrder: { select: { subOrderNumber: true, status: true } } },
    });

    if (activeAssignments.length > 0) {
      return res.status(409).json({
        error: `Cannot remove partner with ${activeAssignments.length} active order(s). Reassign or complete them first.`,
        activeOrders: activeAssignments.map((a) => a.vendorOrder.subOrderNumber),
      });
    }

    await prisma.$transaction([
      prisma.deliveryPartner.update({
        where: { id: partner.id },
        data: { deletedAt: new Date(), isOnline: false, isBusy: false, status: DeliveryPartnerStatus.SUSPENDED },
      }),
      prisma.user.update({
        where: { id: partner.userId },
        data: { isActive: false },
      }),
    ]);

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'ARCHIVE_DELIVERY_PARTNER',
      module: 'DELIVERY_PARTNERS',
      entityType: 'DeliveryPartner',
      entityId: partner.id,
      details: { fullName: partner.fullName, employeeId: partner.employeeId },
      ipAddress: req.ip,
    });

    res.json({ message: 'Delivery partner archived safely. Historical delivery & earnings records are preserved.' });
  })
);

// Super Admin Cash Overview & Deposit Approval Queue
router.get(
  '/cash/overview',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'VIEW'),
  asyncHandler(async (_req, res) => {
    const partners = await prisma.deliveryPartner.findMany({
      where: { deletedAt: null },
      orderBy: { codPendingAmount: 'desc' },
    });

    const perPartner = await Promise.all(
      partners.map(async (p) => {
        const cash = await computePartnerCash(prisma, p.id);
        return {
          id: p.id,
          employeeId: p.employeeId || `RW-DP-${p.id.slice(0, 6).toUpperCase()}`,
          fullName: p.fullName,
          mobile: p.mobile,
          isOnline: p.isOnline,
          totalDeliveries: p.totalDeliveries,
          totalEarnings: roundMoney(p.totalEarnings),
          ...cash,
        };
      })
    );

    const totals = perPartner.reduce(
      (acc, r) => ({
        totalCollected: roundMoney(acc.totalCollected + r.totalCollected),
        totalDeposited: roundMoney(acc.totalDeposited + r.totalDeposited),
        pendingVerificationAmount: roundMoney(acc.pendingVerificationAmount + r.pendingVerificationAmount),
        totalPendingCompanyCash: roundMoney(acc.totalPendingCompanyCash + r.pendingAmount),
        totalDeliveries: acc.totalDeliveries + r.totalDeliveries,
        totalEarnings: roundMoney(acc.totalEarnings + r.totalEarnings),
      }),
      {
        totalCollected: 0,
        totalDeposited: 0,
        pendingVerificationAmount: 0,
        totalPendingCompanyCash: 0,
        totalDeliveries: 0,
        totalEarnings: 0,
      }
    );

    res.json({ totals, partners: perPartner });
  })
);

router.get(
  '/cash/deposits',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const status = req.query.status as string | undefined;
    const where: any = {};
    if (status && ['PENDING_VERIFICATION', 'APPROVED', 'REJECTED'].includes(status)) {
      where.status = status;
    }
    const deposits = await prisma.cashDepositRequest.findMany({
      where,
      include: {
        deliveryPartner: { select: { id: true, fullName: true, employeeId: true, mobile: true, codPendingAmount: true } },
      },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 200,
    });
    res.json(deposits);
  })
);

router.patch(
  '/cash/deposits/:id/review',
  authenticate,
  requirePermission('DELIVERY_PARTNERS', 'APPROVE'),
  validateBody(z.object({ action: z.enum(['APPROVE', 'REJECT']), adminRemarks: z.string().max(400).optional() })),
  asyncHandler(async (req, res) => {
    const deposit = await prisma.cashDepositRequest.findUnique({
      where: { id: req.params.id },
      include: { deliveryPartner: true },
    });
    if (!deposit) return res.status(404).json({ error: 'Deposit request not found.' });
    if (deposit.status !== CashDepositStatus.PENDING_VERIFICATION) {
      return res.status(400).json({ error: `Deposit already ${deposit.status.toLowerCase()}.` });
    }

    const isApprove = req.body.action === 'APPROVE';
    if (!isApprove && !req.body.adminRemarks?.trim()) {
      return res.status(400).json({ error: 'Please provide remarks explaining why this deposit is rejected.' });
    }

    const result = await prisma.$transaction(async (tx) => {
      const claimed = await tx.cashDepositRequest.updateMany({
        where: { id: deposit.id, status: CashDepositStatus.PENDING_VERIFICATION },
        data: {
          status: isApprove ? CashDepositStatus.APPROVED : CashDepositStatus.REJECTED,
          adminRemarks: req.body.adminRemarks?.trim() || null,
          reviewedByUserId: req.user!.id,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count === 0) {
        throw Object.assign(new Error('Deposit was already reviewed.'), { statusCode: 409 });
      }

      if (isApprove) {
        const beforeCash = await computePartnerCash(tx, deposit.deliveryPartnerId);
        // After marking deposit APPROVED above, computePartnerCash already reflects the reduction!
        const opening = roundMoney(beforeCash.pendingAmount + deposit.amount);
        await tx.cashReconciliationEntry.create({
          data: {
            deliveryPartnerId: deposit.deliveryPartnerId,
            type: CashLedgerType.DEPOSIT_APPROVED,
            referenceId: deposit.depositCode,
            description: `Cash deposit ${deposit.depositCode} approved (${deposit.method})`,
            openingBalance: opening,
            amount: -deposit.amount,
            closingBalance: beforeCash.pendingAmount,
            reason: req.body.adminRemarks?.trim() || 'Deposit verified and confirmed',
            actorUserId: req.user!.id,
          },
        });
        await tx.deliveryPartner.update({
          where: { id: deposit.deliveryPartnerId },
          data: {
            codCashCollected: beforeCash.totalCollected,
            codCashDeposited: beforeCash.totalDeposited,
            codPendingAmount: beforeCash.pendingAmount,
          },
        });
      }

      return tx.cashDepositRequest.findUniqueOrThrow({ where: { id: deposit.id } });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: isApprove ? 'CASH_DEPOSIT_APPROVED' : 'CASH_DEPOSIT_REJECTED',
      module: 'DELIVERY_PARTNERS',
      entityType: 'CashDepositRequest',
      entityId: deposit.id,
      details: { status: result.status, amount: deposit.amount, adminRemarks: result.adminRemarks },
      ipAddress: req.ip,
    });

    await sendNotification({
      userId: deposit.deliveryPartner.userId,
      title: isApprove ? 'Cash Deposit Approved!' : 'Cash Deposit Rejected',
      body: isApprove
        ? `Your deposit ${deposit.depositCode} of ₹${deposit.amount} has been confirmed. Your pending balance is updated.`
        : `Your deposit ${deposit.depositCode} of ₹${deposit.amount} was rejected. Reason: ${result.adminRemarks}`,
      event: isApprove ? 'CASH_DEPOSIT_APPROVED' : 'CASH_DEPOSIT_REJECTED',
      payload: { depositId: deposit.id, depositCode: deposit.depositCode },
    });

    emitToRoom(`delivery:${deposit.deliveryPartnerId}`, 'delivery:cash_updated', {
      depositId: deposit.id,
      status: result.status,
      amount: deposit.amount,
    });

    res.json(result);
  })
);

// Authorized cash adjustment (Super Admin only, mandatory reason, full audit trail)
router.post(
  '/cash/adjustments',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN),
  validateBody(
    z.object({
      deliveryPartnerId: z.string().min(1),
      amount: z.number().refine((n) => n !== 0, 'Adjustment amount cannot be zero.'),
      reason: z.string().min(5, 'A clear reason is mandatory for cash adjustments.').max(300),
    })
  ),
  asyncHandler(async (req, res) => {
    const partner = await prisma.deliveryPartner.findUnique({ where: { id: req.body.deliveryPartnerId } });
    if (!partner) return res.status(404).json({ error: 'Delivery partner not found.' });

    const amount = roundMoney(req.body.amount);
    const entry = await prisma.$transaction(async (tx) => {
      const before = await computePartnerCash(tx, partner.id);
      const closing = roundMoney(before.pendingAmount + amount);
      const rec = await tx.cashReconciliationEntry.create({
        data: {
          deliveryPartnerId: partner.id,
          type: CashLedgerType.ADMIN_ADJUSTMENT,
          referenceId: `ADJ-${Date.now()}`,
          description: `Authorized admin adjustment (${amount > 0 ? '+' : ''}₹${amount})`,
          openingBalance: before.pendingAmount,
          amount,
          closingBalance: closing,
          reason: req.body.reason.trim(),
          actorUserId: req.user!.id,
        },
      });
      const after = await computePartnerCash(tx, partner.id);
      await tx.deliveryPartner.update({
        where: { id: partner.id },
        data: {
          codCashCollected: after.totalCollected,
          codCashDeposited: after.totalDeposited,
          codPendingAmount: after.pendingAmount,
        },
      });
      return rec;
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CASH_ADMIN_ADJUSTMENT',
      module: 'DELIVERY_PARTNERS',
      entityType: 'CashReconciliationEntry',
      entityId: entry.id,
      details: { partnerId: partner.id, amount, reason: req.body.reason },
      ipAddress: req.ip,
    });

    emitToRoom(`delivery:${partner.id}`, 'delivery:cash_updated', { adjustment: entry });
    res.status(201).json(entry);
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
