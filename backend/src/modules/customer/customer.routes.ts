import { Router } from 'express';
import { z } from 'zod';
import { ApprovalStatus, UserRoleType, VendorStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  optionalAuth,
  requireRole,
  validateBody,
} from '../../middleware/auth.middleware';
import { calculateDeliveryCharge, calculateDistanceKm, estimateDeliveryMinutes, roundMoney } from '../../utils/geo';

const router = Router();

// Helper to get or create customer record
async function ensureCustomer(userId: string) {
  let c = await prisma.customer.findUnique({ where: { userId }, include: { cart: true } });
  if (!c) {
    c = await prisma.customer.create({
      data: { userId, cart: { create: {} } },
      include: { cart: true },
    });
  } else if (!c.cart) {
    await prisma.cart.create({ data: { customerId: c.id } });
    c = await prisma.customer.findUniqueOrThrow({ where: { userId }, include: { cart: true } });
  }
  return c;
}

// =========================================================
// PUBLIC / CUSTOMER HOME FEED
// =========================================================
router.get(
  '/home',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);

    const [banners, categories, vendors, popular, trending, bestOffers, recommended] = await Promise.all([
      prisma.banner.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.category.findMany({
        where: { isActive: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      }),
      prisma.vendor.findMany({
        where: { status: VendorStatus.APPROVED, deletedAt: null },
        include: {
          location: true,
          shopCategory: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.product.findMany({
        where: { deletedAt: null, isAvailable: true, isPopular: true, approvalStatus: ApprovalStatus.APPROVED, vendor: { status: VendorStatus.APPROVED } },
        include: { images: { orderBy: { sortOrder: 'asc' } }, variants: { where: { deletedAt: null } }, vendor: { select: { id: true, shopName: true, isOpen: true } } },
        take: 10,
      }),
      prisma.product.findMany({
        where: { deletedAt: null, isAvailable: true, isTrending: true, approvalStatus: ApprovalStatus.APPROVED, vendor: { status: VendorStatus.APPROVED } },
        include: { images: { orderBy: { sortOrder: 'asc' } }, variants: { where: { deletedAt: null } }, vendor: { select: { id: true, shopName: true, isOpen: true } } },
        take: 10,
      }),
      prisma.product.findMany({
        where: { deletedAt: null, isAvailable: true, discountPercent: { gt: 0 }, approvalStatus: ApprovalStatus.APPROVED, vendor: { status: VendorStatus.APPROVED } },
        include: { images: { orderBy: { sortOrder: 'asc' } }, variants: { where: { deletedAt: null } }, vendor: { select: { id: true, shopName: true, isOpen: true } } },
        orderBy: { discountPercent: 'desc' },
        take: 10,
      }),
      prisma.product.findMany({
        where: { deletedAt: null, isAvailable: true, approvalStatus: ApprovalStatus.APPROVED, vendor: { status: VendorStatus.APPROVED } },
        include: { images: { orderBy: { sortOrder: 'asc' } }, variants: { where: { deletedAt: null } }, vendor: { select: { id: true, shopName: true, isOpen: true } } },
        orderBy: { rating: 'desc' },
        take: 10,
      }),
    ]);

    const nearbyShops = vendors
      .map((v) => {
        const dist =
          hasCoords && v.location
            ? calculateDistanceKm(lat, lng, v.location.latitude, v.location.longitude)
            : 1.8;
        return {
          id: v.id,
          shopName: v.shopName,
          shopImageUrl: v.shopImageUrl,
          shopCategory: v.shopCategory,
          rating: v.rating,
          ratingCount: v.ratingCount,
          isOpen: v.isOpen,
          minOrderAmount: v.minOrderAmount,
          deliveryRadiusKm: v.deliveryRadiusKm,
          distanceKm: dist,
          canDeliver: !hasCoords || dist <= v.deliveryRadiusKm,
          deliveryEstimateMin: estimateDeliveryMinutes(v.preparationTimeMin, dist),
          deliveryCharge: calculateDeliveryCharge(dist, v.baseDeliveryCharge),
          city: v.location?.city,
        };
      })
      .filter((v) => v.canDeliver)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    let recentlyViewed: any[] = [];
    if (req.user?.customerId) {
      const rv = await prisma.recentlyViewed.findMany({
        where: { customerId: req.user.customerId },
        include: {
          product: {
            include: {
              images: { orderBy: { sortOrder: 'asc' } },
              variants: { where: { deletedAt: null } },
              vendor: { select: { id: true, shopName: true } },
            },
          },
        },
        orderBy: { viewedAt: 'desc' },
        take: 8,
      });
      recentlyViewed = rv.map((x) => x.product);
    }

    res.json({
      banners,
      categories,
      nearbyShops,
      popularProducts: popular,
      trendingProducts: trending,
      bestOffers,
      recommendedProducts: recommended,
      recentlyViewed,
    });
  })
);

router.post(
  '/recently-viewed/:productId',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    await prisma.recentlyViewed.upsert({
      where: { customerId_productId: { customerId: customer.id, productId: req.params.productId } },
      update: { viewedAt: new Date() },
      create: { customerId: customer.id, productId: req.params.productId },
    });
    res.json({ ok: true });
  })
);

// =========================================================
// ADDRESSES
// =========================================================
router.get(
  '/addresses',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    const addresses = await prisma.customerAddress.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
    res.json(addresses);
  })
);

const addressSchema = z.object({
  label: z.string().min(1).max(40).default('Home'),
  addressLine1: z.string().min(3),
  addressLine2: z.string().optional().nullable(),
  landmark: z.string().optional().nullable(),
  city: z.string().min(2),
  district: z.string().optional().nullable(),
  state: z.string().min(2),
  postalCode: z.string().min(4).max(12),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
});

router.post(
  '/addresses',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(addressSchema),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    if (req.body.isDefault) {
      await prisma.customerAddress.updateMany({
        where: { customerId: customer.id },
        data: { isDefault: false },
      });
    }
    const existingCount = await prisma.customerAddress.count({ where: { customerId: customer.id } });
    const addr = await prisma.customerAddress.create({
      data: {
        ...req.body,
        customerId: customer.id,
        isDefault: req.body.isDefault ?? existingCount === 0,
      },
    });
    res.status(201).json(addr);
  })
);

router.delete(
  '/addresses/:id',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    await prisma.customerAddress.deleteMany({
      where: { id: req.params.id, customerId: customer.id },
    });
    res.json({ message: 'Address removed.' });
  })
);

// =========================================================
// MULTI-SHOP CART (grouped by vendor with independent delivery fees)
// =========================================================
async function buildCartSummary(customerId: string, addressId?: string) {
  const cart = await prisma.cart.findUnique({
    where: { customerId },
    include: {
      items: {
        include: {
          product: {
            include: {
              images: { orderBy: { sortOrder: 'asc' } },
              vendor: { include: { location: true } },
            },
          },
          variant: true,
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!cart) return { groups: [], itemCount: 0, subtotal: 0, deliveryCharge: 0, platformFee: 0, taxAmount: 0, totalAmount: 0 };

  let address = null;
  if (addressId) {
    address = await prisma.customerAddress.findFirst({ where: { id: addressId, customerId } });
  }
  if (!address) {
    address = await prisma.customerAddress.findFirst({ where: { customerId, isDefault: true } });
  }

  const feeSetting = await prisma.appSetting.findUnique({ where: { key: 'platform_fee' } });
  const platformFee = feeSetting ? Number(feeSetting.value) : 9;

  const groupMap = new Map<string, any>();

  for (const item of cart.items) {
    const v = item.product.vendor;
    const price = item.variant ? item.variant.sellingPrice : item.product.sellingPrice;
    const regularPrice = item.variant ? item.variant.regularPrice : item.product.regularPrice;
    const stock = item.variant ? item.variant.stockQuantity : item.product.stockQuantity;
    const lineTotal = roundMoney(price * item.quantity);
    const tax = roundMoney((lineTotal * item.product.taxPercent) / 100);

    if (!groupMap.has(v.id)) {
      const dist =
        address && v.location
          ? calculateDistanceKm(address.latitude, address.longitude, v.location.latitude, v.location.longitude)
          : 2.0;
      const deliveryCharge = calculateDeliveryCharge(dist, v.baseDeliveryCharge);
      groupMap.set(v.id, {
        vendorId: v.id,
        shopName: v.shopName,
        shopImageUrl: v.shopImageUrl,
        isOpen: v.isOpen,
        minOrderAmount: v.minOrderAmount,
        distanceKm: dist,
        deliveryEstimateMin: estimateDeliveryMinutes(v.preparationTimeMin, dist),
        deliveryCharge,
        subtotal: 0,
        taxAmount: 0,
        items: [],
      });
    }

    const grp = groupMap.get(v.id);
    grp.subtotal = roundMoney(grp.subtotal + lineTotal);
    grp.taxAmount = roundMoney(grp.taxAmount + tax);
    grp.items.push({
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      name: item.product.name,
      variantName: item.variant?.name ?? null,
      imageUrl: item.variant?.imageUrl || item.product.images[0]?.url || null,
      unitPrice: price,
      regularPrice,
      stockQuantity: stock,
      quantity: item.quantity,
      taxPercent: item.product.taxPercent,
      lineTotal,
    });
  }

  const groups = Array.from(groupMap.values());
  const subtotal = roundMoney(groups.reduce((s, g) => s + g.subtotal, 0));
  const deliveryCharge = roundMoney(groups.reduce((s, g) => s + g.deliveryCharge, 0));
  const taxAmount = roundMoney(groups.reduce((s, g) => s + g.taxAmount, 0));
  const itemCount = cart.items.reduce((s, i) => s + i.quantity, 0);
  const totalAmount = roundMoney(subtotal + deliveryCharge + (groups.length > 0 ? platformFee : 0) + taxAmount);

  return {
    groups,
    itemCount,
    subtotal,
    deliveryCharge,
    platformFee: groups.length > 0 ? platformFee : 0,
    taxAmount,
    totalAmount,
    selectedAddress: address,
  };
}

router.get(
  '/cart',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    const addressId = typeof req.query.addressId === 'string' ? req.query.addressId : undefined;
    res.json(await buildCartSummary(customer.id, addressId));
  })
);

router.post(
  '/cart/items',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(
    z.object({
      productId: z.string().min(1),
      variantId: z.string().optional().nullable(),
      quantity: z.number().int().min(1).max(100).default(1),
    })
  ),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    const { productId, variantId, quantity } = req.body;

    const product = await prisma.product.findFirst({
      where: { id: productId, deletedAt: null, isAvailable: true, vendor: { status: VendorStatus.APPROVED } },
      include: { variants: { where: { deletedAt: null } } },
    });
    if (!product) return res.status(404).json({ error: 'Product is not available.' });

    let stock = product.stockQuantity;
    if (variantId) {
      const variant = product.variants.find((v) => v.id === variantId && v.isAvailable);
      if (!variant) return res.status(404).json({ error: 'Selected variant is unavailable.' });
      stock = variant.stockQuantity;
    }

    const existing = await prisma.cartItem.findFirst({
      where: { cartId: customer.cart!.id, productId, variantId: variantId ?? null },
    });
    const newQty = (existing?.quantity || 0) + quantity;
    if (newQty > stock) {
      return res.status(400).json({ error: `Only ${stock} units available in stock.` });
    }

    if (existing) {
      await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: newQty } });
    } else {
      await prisma.cartItem.create({
        data: { cartId: customer.cart!.id, productId, variantId: variantId ?? null, quantity },
      });
    }

    res.json(await buildCartSummary(customer.id));
  })
);

router.patch(
  '/cart/items/:itemId',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(z.object({ quantity: z.number().int().min(0).max(100) })),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    const item = await prisma.cartItem.findFirst({
      where: { id: req.params.itemId, cartId: customer.cart!.id },
      include: { product: true, variant: true },
    });
    if (!item) return res.status(404).json({ error: 'Cart item not found.' });

    if (req.body.quantity <= 0) {
      await prisma.cartItem.delete({ where: { id: item.id } });
    } else {
      const stock = item.variant ? item.variant.stockQuantity : item.product.stockQuantity;
      if (req.body.quantity > stock) {
        return res.status(400).json({ error: `Only ${stock} units available.` });
      }
      await prisma.cartItem.update({ where: { id: item.id }, data: { quantity: req.body.quantity } });
    }

    res.json(await buildCartSummary(customer.id));
  })
);

router.delete(
  '/cart/items/:itemId',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    await prisma.cartItem.deleteMany({
      where: { id: req.params.itemId, cartId: customer.cart!.id },
    });
    res.json(await buildCartSummary(customer.id));
  })
);

// Available coupons for customer checkout
router.get(
  '/coupons',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const coupons = await prisma.coupon.findMany({
      where: { isActive: true, startsAt: { lte: now }, expiresAt: { gt: now } },
      select: {
        id: true,
        code: true,
        title: true,
        description: true,
        discountType: true,
        discountValue: true,
        minOrderValue: true,
        maxDiscountAmount: true,
        vendorId: true,
        expiresAt: true,
      },
    });
    res.json(coupons);
  })
);

router.post(
  '/coupons/validate',
  authenticate,
  requireRole(UserRoleType.CUSTOMER),
  validateBody(z.object({ code: z.string().min(1), subtotal: z.number().min(0) })),
  asyncHandler(async (req, res) => {
    const customer = await ensureCustomer(req.user!.id);
    const code = req.body.code.trim().toUpperCase();
    const now = new Date();
    const coupon = await prisma.coupon.findFirst({
      where: { code, isActive: true, startsAt: { lte: now }, expiresAt: { gt: now } },
    });
    if (!coupon) return res.status(404).json({ error: 'Invalid or expired coupon code.' });
    if (req.body.subtotal < coupon.minOrderValue) {
      return res.status(400).json({ error: `Minimum order value ₹${coupon.minOrderValue} required.` });
    }
    if (coupon.usageLimitTotal && coupon.usedCount >= coupon.usageLimitTotal) {
      return res.status(400).json({ error: 'Coupon usage limit reached.' });
    }
    const userUses = await prisma.couponUsage.count({
      where: { couponId: coupon.id, customerId: customer.id },
    });
    if (userUses >= coupon.usageLimitPerUser) {
      return res.status(400).json({ error: 'You have already used this coupon.' });
    }
    let discount =
      coupon.discountType === 'FIXED'
        ? coupon.discountValue
        : (req.body.subtotal * coupon.discountValue) / 100;
    if (coupon.maxDiscountAmount) discount = Math.min(discount, coupon.maxDiscountAmount);
    discount = roundMoney(Math.min(discount, req.body.subtotal));

    res.json({ valid: true, coupon: { id: coupon.id, code: coupon.code, title: coupon.title }, discount });
  })
);

export default router;
