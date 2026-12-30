import { prisma } from '../src/config/prisma';

async function main() {
  console.log('Ensuring all 12 RocketWheel Vendor categories exist...');
  const categories = [
    { name: 'Restaurants & Hotels', slug: 'food', icon: 'Utensils', sortOrder: 1 },
    { name: 'Grocery & Supermarkets', slug: 'grocery', icon: 'ShoppingBasket', sortOrder: 2 },
    { name: 'Fruits & Vegetables', slug: 'fruits', icon: 'Apple', sortOrder: 3 },
    { name: 'Chicken, Meat & Fish', slug: 'meat', icon: 'Beef', sortOrder: 4 },
    { name: 'Bakeries & Sweets', slug: 'bakery', icon: 'Croissant', sortOrder: 5 },
    { name: 'Medical Stores', slug: 'medicines', icon: 'Pill', sortOrder: 6 },
    { name: 'Clothing Stores', slug: 'clothing', icon: 'Shirt', sortOrder: 7, imageUrl: 'https://images.unsplash.com/photo-1445205170230-053b83016050?w=300' },
    { name: 'Footwear Stores', slug: 'footwear', icon: 'Footprints', sortOrder: 8, imageUrl: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=300' },
    { name: 'Electronics & Mobiles', slug: 'electronics', icon: 'Smartphone', sortOrder: 9, imageUrl: 'https://images.unsplash.com/photo-1498049794561-7780e7231661?w=300' },
    { name: 'Stationery & Books', slug: 'stationery', icon: 'BookOpen', sortOrder: 10, imageUrl: 'https://images.unsplash.com/photo-1456735190827-d1262f71b8a3?w=300' },
    { name: 'Sports Shops', slug: 'sports', icon: 'Trophy', sortOrder: 11, imageUrl: 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=300' },
    { name: 'General Stores', slug: 'general-stores', icon: 'Store', sortOrder: 12, imageUrl: 'https://images.unsplash.com/photo-1604719312566-8912e9227c6a?w=300' },
  ];

  for (const c of categories) {
    await prisma.category.upsert({
      where: { slug: c.slug },
      update: {},
      create: {
        name: c.name,
        slug: c.slug,
        icon: c.icon,
        sortOrder: c.sortOrder,
        imageUrl: (c as any).imageUrl || null,
        isActive: true,
      },
    });
  }

  // Ensure FreshMart has initial branch & purchase costs on products for real analytics
  const freshMart = await prisma.vendor.findFirst({ where: { email: 'freshmart@rocketwheel.in' }, include: { location: true, products: true } });
  if (freshMart) {
    if ((await prisma.vendorBranch.count({ where: { vendorId: freshMart.id } })) === 0) {
      await prisma.vendorBranch.create({
        data: {
          vendorId: freshMart.id,
          name: 'Main Branch (MG Road)',
          address: freshMart.location?.address || 'MG Road, Ernakulam South',
          city: freshMart.location?.city || 'Kochi',
          state: freshMart.location?.state || 'Kerala',
          postalCode: freshMart.location?.postalCode || '682016',
          phone: freshMart.mobile,
          latitude: freshMart.location?.latitude || 9.9674,
          longitude: freshMart.location?.longitude || 76.2869,
          isPrimary: true,
          isOpen: freshMart.isOpen,
        },
      });
    }
    for (const p of freshMart.products) {
      if (p.purchaseCost == null) {
        await prisma.product.update({
          where: { id: p.id },
          data: {
            purchaseCost: Math.round(p.sellingPrice * 0.72 * 100) / 100,
            batchNumber: p.batchNumber || `BCH-${p.sku.slice(-4)}`,
            expiryDate: p.expiryDate || new Date(Date.now() + 90 * 86400000),
          },
        });
      }
    }
    if ((await prisma.inventoryTransaction.count({ where: { vendorId: freshMart.id } })) === 0 && freshMart.products.length > 0) {
      await prisma.inventoryTransaction.createMany({
        data: freshMart.products.slice(0, 4).map((p) => ({
          vendorId: freshMart.id,
          productId: p.id,
          type: 'STOCK_IN',
          quantityDiff: p.stockQuantity,
          stockAfter: p.stockQuantity,
          batchNumber: `BCH-${p.sku.slice(-4)}`,
          note: 'Initial opening stock synced',
        })),
      });
    }
    if ((await prisma.vendorCampaign.count({ where: { vendorId: freshMart.id } })) === 0) {
      await prisma.vendorCampaign.create({
        data: {
          vendorId: freshMart.id,
          title: 'Weekend Grocery Boost',
          type: 'SPONSORED_SHOP',
          budget: 1500,
          spent: 320,
          impressions: 1840,
          clicks: 126,
          conversions: 19,
          endsAt: new Date(Date.now() + 14 * 86400000),
          status: 'ACTIVE',
        },
      });
    }
  }
  console.log('✅ Vendor Hub seed complete!');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
