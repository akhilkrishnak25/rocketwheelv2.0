import { Router } from 'express';
import { z } from 'zod';
import { OrderStatus, UserRoleType, VendorStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  canAccessVendorScope,
  hasPermission,
  requirePermission,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import { uploadVendorDoc, uploadCategoryImage } from '../../middleware/upload.middleware';
import { hashPassword } from '../../utils/auth';
import {
  calculateDeliveryCharge,
  calculateDistanceKm,
  estimateDeliveryMinutes,
  roundMoney,
} from '../../utils/geo';
import { logAudit } from '../../services/audit.service';
import { sendNotification } from '../../services/notification.service';

const router = Router();

// =========================================================
// PUBLIC: Nearby Approved Shops Discovery
// =========================================================
router.get(
  '/nearby',
  asyncHandler(async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const onlyOpen = req.query.openOnly === 'true';

    const vendors = await prisma.vendor.findMany({
      where: {
        status: VendorStatus.APPROVED,
        deletedAt: null,
        ...(categoryId ? { shopCategoryId: categoryId } : {}),
        ...(onlyOpen ? { isOpen: true } : {}),
      },
      include: {
        location: true,
        shopCategory: { select: { id: true, name: true, slug: true, icon: true } },
        _count: { select: { products: { where: { deletedAt: null, isAvailable: true } } } },
      },
    });

    const today = new Date().toISOString().slice(0, 10);

    const enriched = vendors
      .map((v) => {
        const holidays = Array.isArray(v.holidays) ? (v.holidays as string[]) : [];
        const isHoliday = holidays.includes(today);
        const distanceKm =
          hasCoords && v.location
            ? calculateDistanceKm(lat, lng, v.location.latitude, v.location.longitude)
            : 1.5;
        const canDeliver = !hasCoords || distanceKm <= v.deliveryRadiusKm;
        const etaMin = estimateDeliveryMinutes(v.preparationTimeMin, distanceKm);
        const deliveryCharge = calculateDeliveryCharge(distanceKm, v.baseDeliveryCharge);

        return {
          id: v.id,
          shopName: v.shopName,
          shopDescription: v.shopDescription,
          shopImageUrl: v.shopImageUrl,
          shopBannerUrl: v.shopBannerUrl,
          shopCategory: v.shopCategory,
          rating: v.rating,
          ratingCount: v.ratingCount,
          isOpen: v.isOpen && !isHoliday,
          openingTime: v.openingTime,
          closingTime: v.closingTime,
          minOrderAmount: v.minOrderAmount,
          deliveryRadiusKm: v.deliveryRadiusKm,
          preparationTimeMin: v.preparationTimeMin,
          productCount: v._count.products,
          location: v.location
            ? {
                address: v.location.address,
                city: v.location.city,
                district: v.location.district,
                state: v.location.state,
                postalCode: v.location.postalCode,
                latitude: v.location.latitude,
                longitude: v.location.longitude,
              }
            : null,
          distanceKm,
          canDeliver,
          deliveryEstimateMin: etaMin,
          deliveryCharge,
        };
      })
      .filter((v) => {
        if (!v.canDeliver) return false;
        if (search) {
          return (
            v.shopName.toLowerCase().includes(search) ||
            (v.shopDescription || '').toLowerCase().includes(search) ||
            (v.shopCategory?.name || '').toLowerCase().includes(search)
          );
        }
        return true;
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);

    res.json(enriched);
  })
);

// Public shop detail by ID
router.get(
  '/public/:id',
  asyncHandler(async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

    const vendor = await prisma.vendor.findFirst({
      where: { id: req.params.id, status: VendorStatus.APPROVED, deletedAt: null },
      include: {
        location: true,
        shopCategory: true,
        products: {
          where: { deletedAt: null, approvalStatus: 'APPROVED' },
          include: {
            images: { orderBy: { sortOrder: 'asc' } },
            variants: { where: { deletedAt: null }, orderBy: { sellingPrice: 'asc' } },
            category: { select: { id: true, name: true } },
          },
          orderBy: [{ isPopular: 'desc' }, { createdAt: 'desc' }],
        },
      },
    });
    if (!vendor) return res.status(404).json({ error: 'Shop not found or not yet approved.' });

    const distanceKm =
      hasCoords && vendor.location
        ? calculateDistanceKm(lat, lng, vendor.location.latitude, vendor.location.longitude)
        : 1.5;

    res.json({
      ...vendor,
      distanceKm,
      deliveryEstimateMin: estimateDeliveryMinutes(vendor.preparationTimeMin, distanceKm),
      deliveryCharge: calculateDeliveryCharge(distanceKm, vendor.baseDeliveryCharge),
    });
  })
);

// =========================================================
// VENDOR SELF-SERVICE: Register, Dashboard, Shop Settings
// =========================================================

const vendorRegisterSchema = z.object({
  shopName: z.string().min(2).max(120),
  ownerName: z.string().min(2).max(120),
  mobile: z.string().min(8).max(20),
  email: z.string().email(),
  shopCategoryId: z.string().optional().nullable(),
  shopDescription: z.string().optional().nullable(),
  shopImageUrl: z.string().optional().nullable(),
  openingTime: z.string().default('08:00'),
  closingTime: z.string().default('22:00'),
  deliveryRadiusKm: z.number().min(0.5).max(50).default(5),
  minOrderAmount: z.number().min(0).default(99),
  preparationTimeMin: z.number().int().min(5).max(180).default(20),
  // Location
  address: z.string().min(5),
  state: z.string().min(2),
  district: z.string().min(2),
  city: z.string().min(2),
  postalCode: z.string().min(4).max(12),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isPinConfirmed: z.boolean().refine((v) => v === true, {
    message: 'Please confirm the GPS shop pin location before submitting.',
  }),
  // Bank details
  bankAccountName: z.string().optional().nullable(),
  bankAccountNumber: z.string().optional().nullable(),
  bankIfsc: z.string().optional().nullable(),
  bankName: z.string().optional().nullable(),
  upiId: z.string().optional().nullable(),
});

router.post(
  '/register',
  authenticate,
  validateBody(vendorRegisterSchema),
  asyncHandler(async (req, res) => {
    const existing = await prisma.vendor.findUnique({ where: { userId: req.user!.id } });
    if (existing) {
      return res.status(409).json({ error: 'You already have a registered shop.' });
    }

    const d = req.body;
    const vendor = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: req.user!.id },
        data: { role: UserRoleType.VENDOR },
      });

      return tx.vendor.create({
        data: {
          userId: req.user!.id,
          shopName: d.shopName,
          ownerName: d.ownerName,
          mobile: d.mobile,
          email: d.email,
          shopCategoryId: d.shopCategoryId ?? null,
          shopDescription: d.shopDescription ?? null,
          shopImageUrl: d.shopImageUrl ?? null,
          openingTime: d.openingTime,
          closingTime: d.closingTime,
          deliveryRadiusKm: d.deliveryRadiusKm,
          minOrderAmount: d.minOrderAmount,
          preparationTimeMin: d.preparationTimeMin,
          bankAccountName: d.bankAccountName ?? null,
          bankAccountNumber: d.bankAccountNumber ?? null,
          bankIfsc: d.bankIfsc ?? null,
          bankName: d.bankName ?? null,
          upiId: d.upiId ?? null,
          status: VendorStatus.SUBMITTED,
          location: {
            create: {
              address: d.address,
              state: d.state,
              district: d.district,
              city: d.city,
              postalCode: d.postalCode,
              latitude: d.latitude,
              longitude: d.longitude,
              isPinConfirmed: true,
              isVerified: false,
            },
          },
        },
        include: { location: true, shopCategory: true },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: 'VENDOR',
      action: 'REGISTER_VENDOR',
      module: 'VENDORS',
      entityType: 'Vendor',
      entityId: vendor.id,
      details: { shopName: vendor.shopName, city: d.city },
      ipAddress: req.ip,
    });

    res.status(201).json(vendor);
  })
);

router.get(
  '/me',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUnique({
      where: { userId: req.user!.id },
      include: { location: true, documents: true, shopCategory: true },
    });
    if (!vendor) return res.status(404).json({ error: 'Vendor profile not found.' });
    res.json(vendor);
  })
);

router.get(
  '/me/dashboard',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUnique({ where: { userId: req.user!.id } });
    if (!vendor) return res.status(404).json({ error: 'Vendor profile not found.' });

    const [orders, lowStockProducts, topProducts] = await Promise.all([
      prisma.vendorOrder.findMany({
        where: { vendorId: vendor.id },
        select: { status: true, totalAmount: true, vendorPayableAmount: true, createdAt: true },
      }),
      prisma.product.findMany({
        where: { vendorId: vendor.id, deletedAt: null, stockQuantity: { lte: 10 } },
        select: { id: true, name: true, sku: true, stockQuantity: true, sellingPrice: true },
        orderBy: { stockQuantity: 'asc' },
        take: 10,
      }),
      prisma.product.findMany({
        where: { vendorId: vendor.id, deletedAt: null },
        select: { id: true, name: true, totalSold: true, sellingPrice: true, stockQuantity: true },
        orderBy: { totalSold: 'desc' },
        take: 8,
      }),
    ]);

    const statusCounts: Record<string, number> = {};
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    }

    // Build last 7 days sales chart
    const salesByDay: Record<string, { date: string; orders: number; sales: number }> = {};
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      salesByDay[dt] = { date: dt.slice(5), orders: 0, sales: 0 };
    }
    for (const o of orders) {
      const dt = o.createdAt.toISOString().slice(0, 10);
      if (salesByDay[dt] && o.status !== OrderStatus.CANCELLED && o.status !== OrderStatus.REJECTED_BY_VENDOR) {
        salesByDay[dt].orders += 1;
        salesByDay[dt].sales = roundMoney(salesByDay[dt].sales + o.vendorPayableAmount);
      }
    }

    res.json({
      vendorStatus: vendor.status,
      isOpen: vendor.isOpen,
      totalOrders: orders.length,
      newOrders: (statusCounts.VENDOR_NOTIFIED || 0) + (statusCounts.ORDER_PLACED || 0),
      acceptedOrders: (statusCounts.ACCEPTED_BY_VENDOR || 0) + (statusCounts.CONFIRMED || 0),
      preparingOrders: statusCounts.PREPARING || 0,
      readyOrders: statusCounts.READY_FOR_PICKUP || 0,
      completedOrders: statusCounts.DELIVERED || 0,
      cancelledOrders: (statusCounts.CANCELLED || 0) + (statusCounts.REJECTED_BY_VENDOR || 0),
      awaitingApprovalOrders: statusCounts.AWAITING_CUSTOMER_APPROVAL || 0,
      totalSales: vendor.totalSales,
      pendingSettlement: vendor.pendingSettlement,
      availableBalance: vendor.availableBalance,
      lowStockProducts,
      topProducts,
      salesChart: Object.values(salesByDay),
    });
  })
);

router.patch(
  '/me/settings',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUnique({
      where: { userId: req.user!.id },
      include: { location: true },
    });
    if (!vendor) return res.status(404).json({ error: 'Vendor profile not found.' });

    const {
      shopName,
      shopDescription,
      shopImageUrl,
      shopBannerUrl,
      openingTime,
      closingTime,
      isOpen,
      deliveryRadiusKm,
      minOrderAmount,
      baseDeliveryCharge,
      preparationTimeMin,
      holidays,
      bankAccountName,
      bankAccountNumber,
      bankIfsc,
      bankName,
      upiId,
      location,
    } = req.body;

    let locationChanged = false;
    if (location && typeof location.latitude === 'number' && typeof location.longitude === 'number') {
      const prevLat = vendor.location?.latitude;
      const prevLng = vendor.location?.longitude;
      if (
        prevLat != null &&
        prevLng != null &&
        calculateDistanceKm(prevLat, prevLng, location.latitude, location.longitude) > 0.05
      ) {
        locationChanged = true;
      }

      await prisma.vendorLocation.upsert({
        where: { vendorId: vendor.id },
        update: {
          address: location.address ?? vendor.location?.address ?? '',
          city: location.city ?? vendor.location?.city ?? '',
          district: location.district ?? vendor.location?.district ?? '',
          state: location.state ?? vendor.location?.state ?? '',
          postalCode: location.postalCode ?? vendor.location?.postalCode ?? '',
          latitude: location.latitude,
          longitude: location.longitude,
          isPinConfirmed: true,
          ...(locationChanged && vendor.status === VendorStatus.APPROVED
            ? {
                previousLatitude: prevLat,
                previousLongitude: prevLng,
                isVerified: false,
                reverificationRequired: true,
              }
            : {}),
        },
        create: {
          vendorId: vendor.id,
          address: location.address || '',
          city: location.city || '',
          district: location.district || '',
          state: location.state || '',
          postalCode: location.postalCode || '',
          latitude: location.latitude,
          longitude: location.longitude,
          isPinConfirmed: true,
        },
      });
    }

    const updated = await prisma.vendor.update({
      where: { id: vendor.id },
      data: {
        ...(shopName !== undefined ? { shopName } : {}),
        ...(shopDescription !== undefined ? { shopDescription } : {}),
        ...(shopImageUrl !== undefined ? { shopImageUrl } : {}),
        ...(shopBannerUrl !== undefined ? { shopBannerUrl } : {}),
        ...(openingTime !== undefined ? { openingTime } : {}),
        ...(closingTime !== undefined ? { closingTime } : {}),
        ...(typeof isOpen === 'boolean' ? { isOpen } : {}),
        ...(deliveryRadiusKm !== undefined ? { deliveryRadiusKm: Number(deliveryRadiusKm) } : {}),
        ...(minOrderAmount !== undefined ? { minOrderAmount: Number(minOrderAmount) } : {}),
        ...(baseDeliveryCharge !== undefined ? { baseDeliveryCharge: Number(baseDeliveryCharge) } : {}),
        ...(preparationTimeMin !== undefined ? { preparationTimeMin: Number(preparationTimeMin) } : {}),
        ...(holidays !== undefined ? { holidays } : {}),
        ...(bankAccountName !== undefined ? { bankAccountName } : {}),
        ...(bankAccountNumber !== undefined ? { bankAccountNumber } : {}),
        ...(bankIfsc !== undefined ? { bankIfsc } : {}),
        ...(bankName !== undefined ? { bankName } : {}),
        ...(upiId !== undefined ? { upiId } : {}),
        ...(locationChanged && vendor.status === VendorStatus.APPROVED
          ? { status: VendorStatus.REVERIFICATION_REQUIRED }
          : {}),
      },
      include: { location: true },
    });

    res.json({
      vendor: updated,
      reverificationTriggered: locationChanged && vendor.status === VendorStatus.APPROVED,
    });
  })
);

router.post(
  '/me/documents',
  authenticate,
  requireRole(UserRoleType.VENDOR),
  uploadVendorDoc.single('file'),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUnique({ where: { userId: req.user!.id } });
    if (!vendor) return res.status(404).json({ error: 'Vendor profile not found.' });
    if (!req.file) return res.status(400).json({ error: 'Document file is required.' });

    const doc = await prisma.vendorDocument.create({
      data: {
        vendorId: vendor.id,
        documentType: String(req.body.documentType || 'ID_PROOF'),
        documentNumber: req.body.documentNumber ? String(req.body.documentNumber) : null,
        fileUrl: `/uploads/vendors/${req.file.filename}`,
        status: 'PENDING',
      },
    });
    res.status(201).json(doc);
  })
);

// =========================================================
// ADMIN: Vendor Listing, Verification, Approve/Reject
// =========================================================
router.get(
  '/',
  authenticate,
  requirePermission('VENDORS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === 'string' ? (req.query.status as VendorStatus) : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const vendors = await prisma.vendor.findMany({
      where: {
        deletedAt: null,
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { shopName: { contains: search, mode: 'insensitive' } },
                { ownerName: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
                { mobile: { contains: search } },
              ],
            }
          : {}),
      },
      include: {
        location: true,
        documents: true,
        shopCategory: { select: { id: true, name: true } },
        _count: { select: { products: true, vendorOrders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Enforce sub-admin vendor/location restrictions
    const scoped = vendors.filter((v) =>
      canAccessVendorScope(req.user!, v.id, v.location?.city, v.location?.state)
    );

    res.json(scoped);
  })
);

router.get(
  '/:id',
  authenticate,
  requirePermission('VENDORS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const vendor = await prisma.vendor.findUnique({
      where: { id: req.params.id },
      include: {
        location: true,
        documents: true,
        shopCategory: true,
        commissions: true,
        _count: { select: { products: true, vendorOrders: true } },
      },
    });
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });
    if (!canAccessVendorScope(req.user!, vendor.id, vendor.location?.city, vendor.location?.state)) {
      return res.status(403).json({ error: 'Forbidden: vendor outside your authorized scope.' });
    }
    res.json(vendor);
  })
);

router.post(
  '/upload-image',
  authenticate,
  requireRole(UserRoleType.SUPER_ADMIN, UserRoleType.SUB_ADMIN, UserRoleType.VENDOR),
  uploadCategoryImage.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Image file is required.' });
    res.status(201).json({ url: `/uploads/categories/${req.file.filename}` });
  })
);

// ADMIN: Direct vendor registration (bypasses self-registration)
const adminCreateVendorSchema = z.object({
  shopName: z.string().min(2).max(120),
  ownerName: z.string().min(2).max(120),
  mobile: z.string().min(8).max(20),
  email: z.string().email(),
  password: z.string().min(6).default('Vendor@123'),
  shopCategoryId: z.string().optional().nullable(),
  shopDescription: z.string().optional().nullable(),
  shopImageUrl: z.string().optional().nullable(),
  logoUrl: z.string().optional().nullable(),
  address: z.string().min(4),
  state: z.string().default('Kerala'),
  district: z.string().default('Ernakulam'),
  city: z.string().default('Kochi'),
  postalCode: z.string().default('682016'),
  latitude: z.number().min(-90).max(90).default(9.9612),
  longitude: z.number().min(-180).max(180).default(76.2905),
  deliveryRadiusKm: z.number().min(0.5).max(50).default(8),
  minOrderAmount: z.number().min(0).default(99),
  status: z.nativeEnum(VendorStatus).default(VendorStatus.APPROVED),
  gstNumber: z.string().optional().nullable(),
  fssaiNumber: z.string().optional().nullable(),
});

router.post(
  '/admin',
  authenticate,
  requirePermission('VENDORS', 'ADD'),
  validateBody(adminCreateVendorSchema),
  asyncHandler(async (req, res) => {
    const d = req.body;
    const email = d.email.trim().toLowerCase();
    const mobile = d.mobile.trim();

    const dup = await prisma.user.findFirst({ where: { OR: [{ email }, { phone: mobile }] } });
    if (dup) {
      return res.status(409).json({ error: 'A user with this email or mobile number already exists.' });
    }
    const dupVendor = await prisma.vendor.findFirst({ where: { deletedAt: null, mobile } });
    if (dupVendor) {
      return res.status(409).json({ error: 'A vendor with this mobile number already exists.' });
    }

    const passwordHash = await hashPassword(d.password || 'Vendor@123');
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          phone: mobile,
          fullName: d.ownerName.trim(),
          passwordHash,
          role: UserRoleType.VENDOR,
          isActive: d.status !== VendorStatus.SUSPENDED,
          isVerified: true,
        },
      });
      return tx.vendor.create({
        data: {
          userId: user.id,
          shopName: d.shopName.trim(),
          ownerName: d.ownerName.trim(),
          mobile,
          email,
          shopCategoryId: d.shopCategoryId || null,
          shopDescription: d.shopDescription || null,
          shopImageUrl: d.shopImageUrl || d.logoUrl || null,
          logoUrl: d.logoUrl || d.shopImageUrl || null,
          gstNumber: d.gstNumber || null,
          fssaiNumber: d.fssaiNumber || null,
          deliveryRadiusKm: d.deliveryRadiusKm,
          minOrderAmount: d.minOrderAmount,
          status: d.status,
          isOpen: d.status === VendorStatus.APPROVED,
          ...(d.status === VendorStatus.APPROVED ? { approvedAt: new Date(), approvedById: req.user!.id } : {}),
          location: {
            create: {
              address: d.address.trim(),
              state: d.state.trim(),
              district: d.district.trim(),
              city: d.city.trim(),
              postalCode: d.postalCode.trim(),
              latitude: d.latitude,
              longitude: d.longitude,
              isPinConfirmed: true,
              isVerified: d.status === VendorStatus.APPROVED,
            },
          },
        },
        include: { location: true, shopCategory: { select: { id: true, name: true } }, _count: { select: { products: true, vendorOrders: true } } },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE_VENDOR_ADMIN',
      module: 'VENDORS',
      entityType: 'Vendor',
      entityId: created.id,
      details: { shopName: created.shopName, mobile, status: created.status },
      ipAddress: req.ip,
    });

    res.status(201).json(created);
  })
);

router.patch(
  '/:id/admin',
  authenticate,
  requirePermission('VENDORS', 'EDIT'),
  asyncHandler(async (req, res) => {
    const existing = await prisma.vendor.findUnique({ where: { id: req.params.id }, include: { location: true } });
    if (!existing) return res.status(404).json({ error: 'Vendor not found.' });
    if (!canAccessVendorScope(req.user!, existing.id, existing.location?.city, existing.location?.state)) {
      return res.status(403).json({ error: 'Forbidden: vendor outside your authorized scope.' });
    }
    const {
      shopName, ownerName, mobile, email, shopCategoryId, shopDescription,
      shopImageUrl, logoUrl, address, city, district, state, postalCode,
      latitude, longitude, deliveryRadiusKm, minOrderAmount, gstNumber, fssaiNumber,
    } = req.body;

    if (mobile && mobile.trim() !== existing.mobile) {
      const dup = await prisma.vendor.findFirst({ where: { id: { not: existing.id }, mobile: mobile.trim(), deletedAt: null } });
      if (dup) return res.status(409).json({ error: 'Mobile number already belongs to another vendor.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (address || city || state || latitude !== undefined || longitude !== undefined) {
        await tx.vendorLocation.upsert({
          where: { vendorId: existing.id },
          update: {
            ...(address !== undefined ? { address } : {}),
            ...(city !== undefined ? { city } : {}),
            ...(district !== undefined ? { district } : {}),
            ...(state !== undefined ? { state } : {}),
            ...(postalCode !== undefined ? { postalCode } : {}),
            ...(latitude !== undefined ? { latitude: Number(latitude) } : {}),
            ...(longitude !== undefined ? { longitude: Number(longitude) } : {}),
          },
          create: {
            vendorId: existing.id,
            address: address || '—',
            city: city || 'Kochi',
            district: district || 'Ernakulam',
            state: state || 'Kerala',
            postalCode: postalCode || '682016',
            latitude: Number(latitude ?? 9.9612),
            longitude: Number(longitude ?? 76.2905),
            isPinConfirmed: true,
          },
        });
      }
      return tx.vendor.update({
        where: { id: existing.id },
        data: {
          ...(shopName !== undefined ? { shopName } : {}),
          ...(ownerName !== undefined ? { ownerName } : {}),
          ...(mobile !== undefined ? { mobile: mobile.trim() } : {}),
          ...(email !== undefined ? { email: email.trim().toLowerCase() } : {}),
          ...(shopCategoryId !== undefined ? { shopCategoryId: shopCategoryId || null } : {}),
          ...(shopDescription !== undefined ? { shopDescription } : {}),
          ...(shopImageUrl !== undefined ? { shopImageUrl } : {}),
          ...(logoUrl !== undefined ? { logoUrl } : {}),
          ...(gstNumber !== undefined ? { gstNumber } : {}),
          ...(fssaiNumber !== undefined ? { fssaiNumber } : {}),
          ...(deliveryRadiusKm !== undefined ? { deliveryRadiusKm: Number(deliveryRadiusKm) } : {}),
          ...(minOrderAmount !== undefined ? { minOrderAmount: Number(minOrderAmount) } : {}),
        },
        include: { location: true, shopCategory: { select: { id: true, name: true } }, _count: { select: { products: true, vendorOrders: true } } },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE_VENDOR_ADMIN',
      module: 'VENDORS',
      entityType: 'Vendor',
      entityId: existing.id,
      details: { shopName: updated.shopName },
      ipAddress: req.ip,
    });

    res.json(updated);
  })
);

router.get(
  '/:id/orders',
  authenticate,
  requirePermission('VENDORS', 'VIEW'),
  asyncHandler(async (req, res) => {
    const orders = await prisma.vendorOrder.findMany({
      where: { vendorId: req.params.id },
      include: {
        items: true,
        order: { select: { orderNumber: true, paymentMethod: true, paymentStatus: true, customer: { select: { user: { select: { fullName: true, phone: true } } } } } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json(orders);
  })
);

router.patch(
  '/:id/status',
  authenticate,
  asyncHandler(async (req, res) => {
    const { status, rejectionReason } = req.body as { status: VendorStatus; rejectionReason?: string };
    const neededAction =
      status === VendorStatus.APPROVED
        ? 'APPROVE'
        : status === VendorStatus.REJECTED
        ? 'REJECT'
        : 'EDIT';

    if (
      req.user!.role !== UserRoleType.SUPER_ADMIN &&
      !(
        req.user!.role === UserRoleType.SUB_ADMIN &&
        (hasPermission(req.user!, 'VENDOR_VERIFICATION', neededAction as any) ||
          hasPermission(req.user!, 'VENDORS', neededAction as any))
      )
    ) {
      return res.status(403).json({ error: `Forbidden: missing permission VENDOR_VERIFICATION:${neededAction}` });
    }

    const existing = await prisma.vendor.findUnique({
      where: { id: req.params.id },
      include: { location: true },
    });
    if (!existing) return res.status(404).json({ error: 'Vendor not found.' });
    if (!canAccessVendorScope(req.user!, existing.id, existing.location?.city, existing.location?.state)) {
      return res.status(403).json({ error: 'Forbidden: vendor outside your authorized scope.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (status === VendorStatus.APPROVED && existing.location) {
        await tx.vendorLocation.update({
          where: { vendorId: existing.id },
          data: { isVerified: true, reverificationRequired: false, verifiedAt: new Date() },
        });
      }
      return tx.vendor.update({
        where: { id: existing.id },
        data: {
          status,
          rejectionReason: status === VendorStatus.REJECTED ? rejectionReason || 'Documents incomplete' : null,
          ...(status === VendorStatus.APPROVED ? { approvedAt: new Date(), approvedById: req.user!.id } : {}),
        },
        include: { location: true, documents: true },
      });
    });

    await sendNotification({
      userId: existing.userId,
      title: `Shop Status Updated: ${status.replace(/_/g, ' ')}`,
      body:
        status === VendorStatus.APPROVED
          ? `Congratulations! ${existing.shopName} is now approved and live on RocketWheel.`
          : status === VendorStatus.REJECTED
          ? `Your shop verification was rejected. Reason: ${rejectionReason || 'Please review documents.'}`
          : `Your shop status is now ${status.replace(/_/g, ' ')}.`,
      event: 'VENDOR_STATUS_UPDATE',
      payload: { vendorId: existing.id, status },
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: status,
      module: 'VENDOR_VERIFICATION',
      entityType: 'Vendor',
      entityId: existing.id,
      details: { shopName: existing.shopName, rejectionReason },
      ipAddress: req.ip,
    });

    res.json(updated);
  })
);

router.patch(
  '/:id/documents/:docId',
  authenticate,
  requirePermission('VENDOR_VERIFICATION', 'APPROVE'),
  asyncHandler(async (req, res) => {
    const { status, rejectionReason } = req.body;
    const doc = await prisma.vendorDocument.update({
      where: { id: req.params.docId },
      data: {
        status,
        rejectionReason: status === 'REJECTED' ? rejectionReason || null : null,
        verifiedAt: status === 'APPROVED' ? new Date() : null,
      },
    });
    res.json(doc);
  })
);

export default router;
