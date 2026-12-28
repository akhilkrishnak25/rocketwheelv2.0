import {
  PermissionAction,
  PermissionModule,
  UserRoleType,
  VendorStatus,
  DeliveryPartnerStatus,
  ApprovalStatus,
} from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../src/config/prisma';

async function main() {
  console.log('🌱 Seeding RocketWheel PostgreSQL database...');

  // 1. Seed ALL Module × Action Permissions
  const modules = Object.values(PermissionModule);
  const actions = Object.values(PermissionAction);

  for (const mod of modules) {
    for (const act of actions) {
      const key = `${mod}:${act}`;
      await prisma.permission.upsert({
        where: { key },
        update: {},
        create: {
          module: mod,
          action: act,
          key,
          description: `${act} access on ${mod.replace(/_/g, ' ')}`,
        },
      });
    }
  }
  const allPerms = await prisma.permission.findMany();

  // 2. Seed Roles
  const superAdminRole = await prisma.role.upsert({
    where: { name: 'Super Admin' },
    update: {},
    create: { name: 'Super Admin', description: 'Unrestricted platform control', isSystem: true },
  });
  const opsManagerRole = await prisma.role.upsert({
    where: { name: 'Operations Sub-Admin' },
    update: {},
    create: { name: 'Operations Sub-Admin', description: 'Manages vendors, orders, and deliveries', isSystem: false },
  });

  // Assign permissions to opsManagerRole
  const opsPermKeys = [
    'VENDORS:VIEW', 'VENDORS:EDIT', 'VENDOR_VERIFICATION:VIEW', 'VENDOR_VERIFICATION:APPROVE', 'VENDOR_VERIFICATION:REJECT',
    'ORDERS:VIEW', 'ORDERS:EDIT', 'DELIVERY_PARTNERS:VIEW', 'DELIVERY_PARTNERS:APPROVE', 'COMPLAINTS:VIEW', 'COMPLAINTS:EDIT',
  ];
  for (const key of opsPermKeys) {
    const p = allPerms.find((x) => x.key === key);
    if (p) {
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: opsManagerRole.id, permissionId: p.id } },
        update: {},
        create: { roleId: opsManagerRole.id, permissionId: p.id },
      });
    }
  }

  // 3. Seed Users
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const subHash = await bcrypt.hash('SubAdmin@123', 10);
  const vendorHash = await bcrypt.hash('Vendor@123', 10);
  const customerHash = await bcrypt.hash('Customer@123', 10);
  const deliveryHash = await bcrypt.hash('Delivery@123', 10);

  await prisma.user.upsert({
    where: { email: 'admin@rocketwheel.in' },
    update: {},
    create: {
      email: 'admin@rocketwheel.in',
      phone: '9000000001',
      fullName: 'RocketWheel Super Admin',
      passwordHash: adminHash,
      role: UserRoleType.SUPER_ADMIN,
      roleId: superAdminRole.id,
      isActive: true,
      isVerified: true,
    },
  });

  const subAdmin = await prisma.user.upsert({
    where: { email: 'ops@rocketwheel.in' },
    update: {},
    create: {
      email: 'ops@rocketwheel.in',
      phone: '9000000002',
      fullName: 'Operations Sub-Admin',
      passwordHash: subHash,
      role: UserRoleType.SUB_ADMIN,
      roleId: opsManagerRole.id,
      isActive: true,
      isVerified: true,
      restrictedCities: ['Kochi'],
    },
  });
  // Mirror key userPermissions
  for (const key of opsPermKeys) {
    const p = allPerms.find((x) => x.key === key);
    if (p) {
      await prisma.userPermission.upsert({
        where: { userId_permissionId: { userId: subAdmin.id, permissionId: p.id } },
        update: {},
        create: { userId: subAdmin.id, permissionId: p.id, isGranted: true, isActive: true },
      });
    }
  }

  // 4. App Settings
  const settings = [
    { key: 'platform_fee', value: 9, description: 'Flat platform fee per customer order (INR)' },
    { key: 'cod_enabled', value: true, description: 'Allow Cash on Delivery payments' },
    { key: 'vendor_order_timeout_sec', value: 180, description: 'Seconds before unaccepted vendor order escalates' },
    { key: 'vendor_order_max_retries', value: 5, description: 'Max push/sound retries for unacknowledged order' },
    { key: 'customer_mod_timeout_sec', value: 300, description: 'Seconds before pending modification escalates' },
    { key: 'delivery_offer_timeout_sec', value: 90, description: 'Seconds before delivery offer auto-reassigns' },
    { key: 'settlement_cycle', value: 'WEEKLY', description: 'Default vendor settlement cycle' },
  ];
  for (const s of settings) {
    await prisma.appSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  // 5. Global Commission
  const existingGlobalComm = await prisma.commission.findFirst({ where: { scope: 'GLOBAL' } });
  if (!existingGlobalComm) {
    await prisma.commission.create({
      data: { name: 'Standard Platform Commission', scope: 'GLOBAL', type: 'PERCENTAGE', value: 12, isActive: true },
    });
  }

  // 6. Units & Attributes
  const units = [
    { name: 'Kilogram', symbol: 'kg' },
    { name: 'Gram', symbol: 'g' },
    { name: 'Litre', symbol: 'L' },
    { name: 'Millilitre', symbol: 'ml' },
    { name: 'Piece', symbol: 'pcs' },
    { name: 'Pack', symbol: 'pack' },
    { name: 'Dozen', symbol: 'dozen' },
  ];
  for (const u of units) {
    await prisma.productUnit.upsert({ where: { name: u.name }, update: {}, create: u });
  }

  const attributes = [
    { name: 'Weight', values: ['250 g', '500 g', '1 kg', '2 kg', '5 kg'] },
    { name: 'Volume', values: ['200 ml', '500 ml', '1 L', '2 L'] },
    { name: 'Pack Quantity', values: ['Pack of 1', 'Pack of 2', 'Pack of 4', 'Pack of 6'] },
    { name: 'Size', values: ['Small', 'Medium', 'Large', 'Family'] },
    { name: 'Colour', values: ['Red', 'Blue', 'Green', 'White', 'Black'] },
  ];
  for (const a of attributes) {
    await prisma.productAttribute.upsert({ where: { name: a.name }, update: {}, create: a });
  }

  // 7. Categories (11 platform categories)
  const categoryDefs = [
    { name: 'Grocery', slug: 'grocery', icon: 'ShoppingBasket', sortOrder: 1, imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=300' },
    { name: 'Food', slug: 'food', icon: 'Utensils', sortOrder: 2, imageUrl: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?w=300' },
    { name: 'Vegetables', slug: 'vegetables', icon: 'Carrot', sortOrder: 3, imageUrl: 'https://images.unsplash.com/photo-1597362925123-77861d3fbac7?w=300' },
    { name: 'Fruits', slug: 'fruits', icon: 'Apple', sortOrder: 4, imageUrl: 'https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=300' },
    { name: 'Dairy', slug: 'dairy', icon: 'Milk', sortOrder: 5, imageUrl: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=300' },
    { name: 'Bakery', slug: 'bakery', icon: 'Croissant', sortOrder: 6, imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=300' },
    { name: 'Beverages', slug: 'beverages', icon: 'CupSoda', sortOrder: 7, imageUrl: 'https://images.unsplash.com/photo-1544145945-f90425340c7e?w=300' },
    { name: 'Snacks', slug: 'snacks', icon: 'Cookie', sortOrder: 8, imageUrl: 'https://images.unsplash.com/photo-1621939514649-280e2ee25f60?w=300' },
    { name: 'Meat', slug: 'meat', icon: 'Beef', sortOrder: 9, imageUrl: 'https://images.unsplash.com/photo-1607623814075-e51df1bdc82f?w=300' },
    { name: 'Medicines', slug: 'medicines', icon: 'Pill', sortOrder: 10, imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=300' },
    { name: 'Household Essentials', slug: 'household-essentials', icon: 'SprayCan', sortOrder: 11, imageUrl: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?w=300' },
  ];
  const cats: Record<string, any> = {};
  for (const c of categoryDefs) {
    cats[c.slug] = await prisma.category.upsert({ where: { slug: c.slug }, update: {}, create: c });
  }

  // 8. Banners
  if ((await prisma.banner.count()) === 0) {
    await prisma.banner.createMany({
      data: [
        {
          title: 'RocketWheel Express Delivery',
          subtitle: 'Fresh groceries, meals & essentials delivered in 25 mins',
          imageUrl: '/brand/rocketwheel-logo.jpg',
          placement: 'HOME_HERO',
          sortOrder: 1,
          isActive: true,
        },
        {
          title: '20% OFF on Fresh Produce',
          subtitle: 'Use code ROCKET20 on orders above ₹299',
          imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=900',
          linkType: 'CATEGORY',
          linkValue: cats['vegetables'].id,
          placement: 'HOME_HERO',
          sortOrder: 2,
          isActive: true,
        },
      ],
    });
  }

  // 9. Coupons
  await prisma.coupon.upsert({
    where: { code: 'ROCKET20' },
    update: {},
    create: {
      code: 'ROCKET20',
      title: '20% Off First Hyperlocal Order',
      description: 'Save up to ₹100 on multi-shop orders above ₹299',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      minOrderValue: 299,
      maxDiscountAmount: 100,
      usageLimitPerUser: 3,
      expiresAt: new Date(Date.now() + 365 * 86400000),
      isActive: true,
    },
  });
  await prisma.coupon.upsert({
    where: { code: 'WELCOME50' },
    update: {},
    create: {
      code: 'WELCOME50',
      title: 'Flat ₹50 Off',
      description: 'Flat ₹50 instant discount above ₹199',
      discountType: 'FIXED',
      discountValue: 50,
      minOrderValue: 199,
      usageLimitPerUser: 2,
      expiresAt: new Date(Date.now() + 365 * 86400000),
      isActive: true,
    },
  });

  // 10. Vendors (Kochi central lat/lng: 9.9312, 76.2673)
  const v1User = await prisma.user.upsert({
    where: { email: 'freshmart@rocketwheel.in' },
    update: {},
    create: {
      email: 'freshmart@rocketwheel.in',
      phone: '9876543210',
      fullName: 'Arjun Nair',
      passwordHash: vendorHash,
      role: UserRoleType.VENDOR,
      isActive: true,
      isVerified: true,
    },
  });

  const v1 = await prisma.vendor.upsert({
    where: { userId: v1User.id },
    update: {},
    create: {
      userId: v1User.id,
      shopName: 'FreshMart Hyperlocal Grocery',
      ownerName: 'Arjun Nair',
      mobile: '9876543210',
      email: 'freshmart@rocketwheel.in',
      shopCategoryId: cats['grocery'].id,
      shopDescription: 'Daily groceries, premium grains, farm dairy & household essentials.',
      shopImageUrl: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=600',
      openingTime: '07:00',
      closingTime: '22:30',
      isOpen: true,
      deliveryRadiusKm: 15,
      minOrderAmount: 99,
      baseDeliveryCharge: 25,
      preparationTimeMin: 15,
      status: VendorStatus.APPROVED,
      rating: 4.8,
      ratingCount: 142,
      bankName: 'HDFC Bank',
      upiId: 'freshmart@hdfcbank',
      approvedAt: new Date(),
      location: {
        create: {
          address: 'MG Road, Ernakulam South',
          state: 'Kerala',
          district: 'Ernakulam',
          city: 'Kochi',
          postalCode: '682016',
          latitude: 9.9674,
          longitude: 76.2869,
          isPinConfirmed: true,
          isVerified: true,
          verifiedAt: new Date(),
        },
      },
    },
  });

  const v2User = await prisma.user.upsert({
    where: { email: 'spicehub@rocketwheel.in' },
    update: {},
    create: {
      email: 'spicehub@rocketwheel.in',
      phone: '9876543211',
      fullName: 'Meera Menon',
      passwordHash: vendorHash,
      role: UserRoleType.VENDOR,
      isActive: true,
      isVerified: true,
    },
  });

  const v2 = await prisma.vendor.upsert({
    where: { userId: v2User.id },
    update: {},
    create: {
      userId: v2User.id,
      shopName: 'SpiceHub Bakery & Kitchen',
      ownerName: 'Meera Menon',
      mobile: '9876543211',
      email: 'spicehub@rocketwheel.in',
      shopCategoryId: cats['bakery'].id,
      shopDescription: 'Fresh artisan breads, cakes, biryani, snacks & hot beverages.',
      shopImageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=600',
      openingTime: '08:00',
      closingTime: '23:00',
      isOpen: true,
      deliveryRadiusKm: 15,
      minOrderAmount: 99,
      baseDeliveryCharge: 29,
      preparationTimeMin: 20,
      status: VendorStatus.APPROVED,
      rating: 4.7,
      ratingCount: 98,
      bankName: 'ICICI Bank',
      upiId: 'spicehub@icici',
      approvedAt: new Date(),
      location: {
        create: {
          address: 'Panampilly Nagar Main Ave',
          state: 'Kerala',
          district: 'Ernakulam',
          city: 'Kochi',
          postalCode: '682036',
          latitude: 9.9598,
          longitude: 76.2981,
          isPinConfirmed: true,
          isVerified: true,
          verifiedAt: new Date(),
        },
      },
    },
  });

  // 11. Products with Variants (including Basmati Rice 250g/500g/1kg/5kg from spec!)
  const riceExists = await prisma.product.findUnique({ where: { vendorId_sku: { vendorId: v1.id, sku: 'RW-RICE-01' } } });
  if (!riceExists) {
    const rice = await prisma.product.create({
      data: {
        vendorId: v1.id,
        categoryId: cats['grocery'].id,
        name: 'Basmati Rice',
        slug: 'basmati-rice',
        description: 'Premium aged extra-long grain Basmati rice perfect for biryani and everyday meals.',
        brand: 'India Gate',
        sku: 'RW-RICE-01',
        regularPrice: 155,
        sellingPrice: 135,
        discountPercent: 12.9,
        stockQuantity: 135,
        unit: 'kg',
        taxPercent: 5,
        hasVariants: true,
        isPopular: true,
        isTrending: true,
        isRecommended: true,
        approvalStatus: ApprovalStatus.APPROVED,
        rating: 4.9,
        totalSold: 240,
        images: { create: [{ url: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600', isPrimary: true, sortOrder: 0 }] },
      },
    });
    const riceVariants = [
      { name: '250 g', regularPrice: 40, sellingPrice: 35, sku: 'RW-RICE-250G', stockQuantity: 50 },
      { name: '500 g', regularPrice: 80, sellingPrice: 70, sku: 'RW-RICE-500G', stockQuantity: 40 },
      { name: '1 kg', regularPrice: 155, sellingPrice: 135, sku: 'RW-RICE-1KG', stockQuantity: 30 },
      { name: '5 kg', regularPrice: 720, sellingPrice: 650, sku: 'RW-RICE-5KG', stockQuantity: 15 },
    ];
    for (const rv of riceVariants) {
      const created = await prisma.productVariant.create({
        data: { productId: rice.id, weightOrQty: rv.name, ...rv, isAvailable: true },
      });
      await prisma.inventory.create({ data: { productId: rice.id, variantId: created.id, quantityOnHand: rv.stockQuantity } });
    }
  }

  const catalogSeed = [
    {
      vendorId: v1.id,
      categoryId: cats['dairy'].id,
      name: 'Fresh Dairy Milk',
      slug: 'fresh-dairy-milk',
      description: 'Farm-fresh pasteurized toned milk delivered chilled.',
      brand: 'Milma',
      sku: 'RW-MILK-01',
      regularPrice: 64,
      sellingPrice: 60,
      stockQuantity: 120,
      unit: 'L',
      img: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600',
      variants: [
        { name: '500 ml', regularPrice: 38, sellingPrice: 35, sku: 'RW-MILK-500ML', stockQuantity: 70 },
        { name: '1 L', regularPrice: 64, sellingPrice: 60, sku: 'RW-MILK-1L', stockQuantity: 50 },
      ],
    },
    {
      vendorId: v1.id,
      categoryId: cats['vegetables'].id,
      name: 'Farm Tomatoes',
      slug: 'farm-tomatoes',
      description: 'Fresh red vine-ripened country tomatoes.',
      brand: 'Local Farm',
      sku: 'RW-TOM-01',
      regularPrice: 48,
      sellingPrice: 36,
      stockQuantity: 80,
      unit: 'kg',
      img: 'https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=600',
      variants: [
        { name: '500 g', regularPrice: 25, sellingPrice: 19, sku: 'RW-TOM-500G', stockQuantity: 40 },
        { name: '1 kg', regularPrice: 48, sellingPrice: 36, sku: 'RW-TOM-1KG', stockQuantity: 40 },
      ],
    },
    {
      vendorId: v1.id,
      categoryId: cats['fruits'].id,
      name: 'Fresh Shimla Apples',
      slug: 'fresh-shimla-apples',
      description: 'Crisp, naturally sweet handpicked Shimla apples.',
      brand: 'Himachal Fresh',
      sku: 'RW-APP-01',
      regularPrice: 180,
      sellingPrice: 149,
      stockQuantity: 45,
      unit: 'kg',
      img: 'https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?w=600',
      variants: [],
    },
    {
      vendorId: v2.id,
      categoryId: cats['bakery'].id,
      name: 'Whole Wheat Bread',
      slug: 'whole-wheat-bread',
      description: 'Soft freshly baked 100% whole wheat sandwich loaf.',
      brand: 'SpiceHub Bakery',
      sku: 'RW-BRD-01',
      regularPrice: 50,
      sellingPrice: 45,
      stockQuantity: 60,
      unit: 'pack',
      img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600',
      variants: [],
    },
    {
      vendorId: v2.id,
      categoryId: cats['food'].id,
      name: 'Malabar Chicken Biryani',
      slug: 'malabar-chicken-biryani',
      description: 'Aromatic kaima rice layered with tender spiced chicken and fried onions.',
      brand: 'SpiceHub Kitchen',
      sku: 'RW-BIR-01',
      regularPrice: 240,
      sellingPrice: 199,
      stockQuantity: 35,
      unit: 'pack',
      img: 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?w=600',
      variants: [
        { name: 'Single Serve', regularPrice: 240, sellingPrice: 199, sku: 'RW-BIR-SGL', stockQuantity: 20 },
        { name: 'Family Pack (3-4)', regularPrice: 680, sellingPrice: 549, sku: 'RW-BIR-FAM', stockQuantity: 15 },
      ],
    },
  ];

  for (const p of catalogSeed) {
    const exists = await prisma.product.findUnique({
      where: { vendorId_sku: { vendorId: p.vendorId, sku: p.sku } },
    });
    if (!exists) {
      const disc = p.regularPrice > p.sellingPrice ? Math.round(((p.regularPrice - p.sellingPrice) / p.regularPrice) * 1000) / 10 : 0;
      const created = await prisma.product.create({
        data: {
          vendorId: p.vendorId,
          categoryId: p.categoryId,
          name: p.name,
          slug: p.slug,
          description: p.description,
          brand: p.brand,
          sku: p.sku,
          regularPrice: p.regularPrice,
          sellingPrice: p.sellingPrice,
          discountPercent: disc,
          stockQuantity: p.stockQuantity,
          unit: p.unit,
          taxPercent: 5,
          hasVariants: p.variants.length > 0,
          isPopular: true,
          isTrending: true,
          isRecommended: true,
          approvalStatus: ApprovalStatus.APPROVED,
          images: { create: [{ url: p.img, isPrimary: true, sortOrder: 0 }] },
        },
      });
      if (p.variants.length > 0) {
        for (const v of p.variants) {
          const nv = await prisma.productVariant.create({
            data: { productId: created.id, weightOrQty: v.name, ...v, isAvailable: true },
          });
          await prisma.inventory.create({ data: { productId: created.id, variantId: nv.id, quantityOnHand: v.stockQuantity } });
        }
      } else {
        await prisma.inventory.create({ data: { productId: created.id, quantityOnHand: p.stockQuantity } });
      }
    }
  }

  // 12. Customer
  const custUser = await prisma.user.upsert({
    where: { email: 'customer@rocketwheel.in' },
    update: {},
    create: {
      email: 'customer@rocketwheel.in',
      phone: '9988776655',
      fullName: 'Ananya Krishnan',
      passwordHash: customerHash,
      role: UserRoleType.CUSTOMER,
      isActive: true,
      isVerified: true,
    },
  });
  const cust = await prisma.customer.upsert({
    where: { userId: custUser.id },
    update: {},
    create: { userId: custUser.id },
  });
  await prisma.cart.upsert({ where: { customerId: cust.id }, update: {}, create: { customerId: cust.id } });
  if ((await prisma.customerAddress.count({ where: { customerId: cust.id } })) === 0) {
    await prisma.customerAddress.create({
      data: {
        customerId: cust.id,
        label: 'Home',
        addressLine1: 'Flat 4B, Skyline Heights, Ravipuram',
        city: 'Kochi',
        district: 'Ernakulam',
        state: 'Kerala',
        postalCode: '682016',
        latitude: 9.9612,
        longitude: 76.2905,
        isDefault: true,
      },
    });
  }

  // 13. Delivery Partner
  const dpUser = await prisma.user.upsert({
    where: { email: 'rider@rocketwheel.in' },
    update: {},
    create: {
      email: 'rider@rocketwheel.in',
      phone: '9123456789',
      fullName: 'Rahul Das',
      passwordHash: deliveryHash,
      role: UserRoleType.DELIVERY_PARTNER,
      isActive: true,
      isVerified: true,
    },
  });
  await prisma.deliveryPartner.upsert({
    where: { userId: dpUser.id },
    update: {},
    create: {
      userId: dpUser.id,
      fullName: 'Rahul Das',
      mobile: '9123456789',
      email: 'rider@rocketwheel.in',
      address: 'Kaloor Junction, Kochi',
      vehicleType: 'BIKE',
      vehicleRegistration: 'KL-07-RW-4421',
      drivingLicenceNo: 'KL072021004421',
      status: DeliveryPartnerStatus.APPROVED,
      isOnline: true,
      currentLatitude: 9.9650,
      currentLongitude: 76.2880,
      lastLocationAt: new Date(),
      rating: 4.9,
      approvedAt: new Date(),
    },
  });

  console.log('✅ RocketWheel seed complete!');
  console.log('   Super Admin : admin@rocketwheel.in / Admin@123');
  console.log('   Sub-Admin   : ops@rocketwheel.in / SubAdmin@123');
  console.log('   Vendor 1    : freshmart@rocketwheel.in / Vendor@123');
  console.log('   Vendor 2    : spicehub@rocketwheel.in / Vendor@123');
  console.log('   Customer    : customer@rocketwheel.in / Customer@123');
  console.log('   Delivery    : rider@rocketwheel.in / Delivery@123');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
