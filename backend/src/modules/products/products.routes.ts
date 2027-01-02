import { Router } from 'express';
import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { z } from 'zod';
import { ApprovalStatus, ImportJobStatus, UserRoleType, VendorStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  canAccessVendorScope,
  hasPermission,
  requirePermission,
  validateBody,
} from '../../middleware/auth.middleware';
import { uploadImage, uploadSpreadsheet } from '../../middleware/upload.middleware';
import { slugify } from '../../utils/auth';
import { roundMoney } from '../../utils/geo';
import { logAudit } from '../../services/audit.service';

const router = Router();

// =========================================================
// PUBLIC: Product Discovery, Search, Details, Related
// =========================================================
router.get(
  '/catalog',
  asyncHandler(async (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const categoryId = typeof req.query.categoryId === 'string' ? req.query.categoryId : undefined;
    const vendorId = typeof req.query.vendorId === 'string' ? req.query.vendorId : undefined;
    const popular = req.query.popular === 'true';
    const trending = req.query.trending === 'true';
    const recommended = req.query.recommended === 'true';
    const bestOffers = req.query.bestOffers === 'true';
    const limit = Math.min(100, Number(req.query.limit || 40));

    const products = await prisma.product.findMany({
      where: {
        deletedAt: null,
        isAvailable: true,
        approvalStatus: ApprovalStatus.APPROVED,
        vendor: { status: VendorStatus.APPROVED, deletedAt: null },
        ...(categoryId ? { categoryId } : {}),
        ...(vendorId ? { vendorId } : {}),
        ...(popular ? { isPopular: true } : {}),
        ...(trending ? { isTrending: true } : {}),
        ...(recommended ? { isRecommended: true } : {}),
        ...(bestOffers ? { discountPercent: { gt: 0 } } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { brand: { contains: search, mode: 'insensitive' } },
                { description: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { deletedAt: null, isAvailable: true }, orderBy: { sellingPrice: 'asc' } },
        vendor: { select: { id: true, shopName: true, isOpen: true, rating: true, minOrderAmount: true } },
        category: { select: { id: true, name: true, slug: true } },
      },
      orderBy: bestOffers
        ? { discountPercent: 'desc' }
        : [{ isPopular: 'desc' }, { totalSold: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });

    res.json(products);
  })
);

router.get(
  '/catalog/:id',
  asyncHandler(async (req, res) => {
    const product = await prisma.product.findFirst({
      where: { id: req.params.id, deletedAt: null },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { deletedAt: null }, orderBy: { sellingPrice: 'asc' } },
        vendor: {
          select: {
            id: true,
            shopName: true,
            isOpen: true,
            rating: true,
            ratingCount: true,
            preparationTimeMin: true,
            location: true,
          },
        },
        category: { select: { id: true, name: true, slug: true } },
        subcategory: { select: { id: true, name: true } },
      },
    });
    if (!product) return res.status(404).json({ error: 'Product not found.' });

    const related = await prisma.product.findMany({
      where: {
        id: { not: product.id },
        deletedAt: null,
        isAvailable: true,
        approvalStatus: ApprovalStatus.APPROVED,
        categoryId: product.categoryId,
        vendor: { status: VendorStatus.APPROVED },
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { deletedAt: null }, orderBy: { sellingPrice: 'asc' } },
        vendor: { select: { id: true, shopName: true } },
      },
      take: 8,
    });

    res.json({ product, related });
  })
);

// =========================================================
// EXCEL BULK IMPORT SYSTEM (Template, Preview, Async Job, Error Report)
// =========================================================

router.get(
  '/bulk-import/template',
  (_req, res) => {
    const sampleRows = [
      {
        'Product Name': 'Basmati Rice',
        Description: 'Premium aged long-grain Basmati rice',
        Category: 'Grocery',
        Brand: 'India Gate',
        SKU: 'RICE-IG-BASE',
        Price: 135,
        'Regular Price': 155,
        Discount: 13,
        Stock: 30,
        Unit: 'kg',
        'Variant Name': '1 kg',
        'Variant Price': 135,
        'Variant Stock': 30,
        'Image URL': 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400',
        Availability: 'YES',
      },
      {
        'Product Name': 'Basmati Rice',
        Description: 'Premium aged long-grain Basmati rice',
        Category: 'Grocery',
        Brand: 'India Gate',
        SKU: 'RICE-IG-BASE',
        Price: 70,
        'Regular Price': 80,
        Discount: 12.5,
        Stock: 40,
        Unit: 'g',
        'Variant Name': '500 g',
        'Variant Price': 70,
        'Variant Stock': 40,
        'Image URL': 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=400',
        Availability: 'YES',
      },
      {
        'Product Name': 'Farm Fresh Milk',
        Description: 'Pasteurized toned dairy milk',
        Category: 'Dairy',
        Brand: 'Amul',
        SKU: 'MILK-AMUL-1L',
        Price: 60,
        'Regular Price': 64,
        Discount: 6,
        Stock: 80,
        Unit: 'L',
        'Variant Name': '1 L',
        'Variant Price': 60,
        'Variant Stock': 80,
        'Image URL': 'https://images.unsplash.com/photo-1550583724-b2692b85b150?w=400',
        Availability: 'YES',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename="rocketwheel-product-import-template.xlsx"');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  }
);

function parseImportRows(buffer: Buffer) {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = wb.SheetNames[0];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[sheetName], { defval: '' });

  return rawRows.map((row, idx) => {
    const get = (...keys: string[]) => {
      for (const k of keys) {
        const match = Object.keys(row).find((rk) => rk.toLowerCase().trim() === k.toLowerCase());
        if (match && row[match] !== '') return String(row[match]).trim();
      }
      return '';
    };

    const name = get('Product Name', 'name', 'product_name');
    const description = get('Description', 'description');
    const categoryName = get('Category', 'category');
    const brand = get('Brand', 'brand');
    const sku = get('SKU', 'sku');
    const price = Number(get('Price', 'selling price', 'selling_price', 'variant price') || 0);
    const regularPrice = Number(get('Regular Price', 'mrp', 'regular_price') || price || 0);
    const discount = Number(get('Discount', 'discount_percent') || 0);
    const stock = Number(get('Stock', 'stock_quantity', 'variant stock') || 0);
    const unit = get('Unit', 'unit') || 'pcs';
    const variantName = get('Variant Name', 'variant_name', 'variant');
    const variantPrice = Number(get('Variant Price', 'variant_price') || price || 0);
    const variantStock = Number(get('Variant Stock', 'variant_stock') || stock || 0);
    const imageUrl = get('Image URL', 'image_url', 'image');
    const availabilityRaw = (get('Availability', 'availability', 'available') || 'YES').toUpperCase();
    const isAvailable = !['NO', 'FALSE', '0', 'UNAVAILABLE'].includes(availabilityRaw);

    return {
      rowNumber: idx + 2,
      name,
      description,
      categoryName,
      brand,
      sku,
      price,
      regularPrice: regularPrice >= price ? regularPrice : price,
      discount: discount || (regularPrice > price ? roundMoney(((regularPrice - price) / regularPrice) * 100) : 0),
      stock,
      unit,
      variantName,
      variantPrice,
      variantStock,
      imageUrl,
      isAvailable,
    };
  });
}

// Step 1: Preview & validate uploaded Excel/CSV
router.post(
  '/bulk-import/preview',
  authenticate,
  uploadSpreadsheet.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Excel or CSV file is required.' });
    const vendorId =
      req.user!.role === UserRoleType.VENDOR
        ? req.user!.vendorId!
        : (req.body.vendorId as string | undefined);

    if (!vendorId) {
      return res.status(400).json({ error: 'Please select a target vendor for import.' });
    }
    if (req.user!.role === UserRoleType.SUB_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'ADD')) {
      return res.status(403).json({ error: 'Forbidden: missing PRODUCTS:ADD permission' });
    }

    const parsed = parseImportRows(req.file.buffer);
    const categories = await prisma.category.findMany({ where: { deletedAt: null } });
    const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
    const existingProducts = await prisma.product.findMany({
      where: { vendorId, deletedAt: null },
      select: { sku: true },
    });
    const existingSkus = new Set(existingProducts.map((p) => p.sku.toLowerCase()));

    const seenSkuVariant = new Set<string>();
    const preview = parsed.map((r) => {
      const errors: string[] = [];
      const warnings: string[] = [];

      if (!r.name) errors.push('Missing Product Name');
      if (!r.categoryName) errors.push('Missing Category');
      else if (!catMap.has(r.categoryName.toLowerCase())) warnings.push(`New category "${r.categoryName}" (will map to first category or auto-skip)`);
      if (!r.sku) errors.push('Missing SKU');
      if (!Number.isFinite(r.price) || r.price <= 0) errors.push('Invalid Price (must be > 0)');
      if (!Number.isFinite(r.stock) || r.stock < 0) errors.push('Invalid Stock (must be >= 0)');

      const comboKey = `${r.sku.toLowerCase()}::${r.variantName.toLowerCase()}`;
      if (r.sku && seenSkuVariant.has(comboKey)) {
        errors.push(`Duplicate SKU/Variant in uploaded file (${r.sku}${r.variantName ? ' / ' + r.variantName : ''})`);
      }
      if (r.sku) seenSkuVariant.add(comboKey);

      if (r.sku && !r.variantName && existingSkus.has(r.sku.toLowerCase())) {
        warnings.push('SKU already exists — will skip or update without duplicating');
      }

      return { ...r, valid: errors.length === 0, errors, warnings };
    });

    res.json({
      fileName: req.file.originalname,
      totalRows: preview.length,
      validCount: preview.filter((p) => p.valid).length,
      invalidCount: preview.filter((p) => !p.valid).length,
      rows: preview.slice(0, 250),
    });
  })
);

// Step 2: Execute bulk import (idempotent job with background processing)
router.post(
  '/bulk-import/execute',
  authenticate,
  uploadSpreadsheet.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Excel or CSV file is required.' });
    const vendorId =
      req.user!.role === UserRoleType.VENDOR
        ? req.user!.vendorId!
        : (req.body.vendorId as string | undefined);

    if (!vendorId) return res.status(400).json({ error: 'Target vendorId is required.' });
    if (req.user!.role === UserRoleType.SUB_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'ADD')) {
      return res.status(403).json({ error: 'Forbidden: missing PRODUCTS:ADD permission' });
    }

    const fileHash = crypto.createHash('sha256').update(req.file.buffer).digest('hex');

    // Prevent duplicate re-submission of the exact same import file
    const duplicateJob = await prisma.bulkImportJob.findFirst({
      where: {
        vendorId,
        fileHash,
        status: { in: [ImportJobStatus.COMPLETED, ImportJobStatus.PROCESSING] },
      },
    });
    if (duplicateJob && req.body.allowReimport !== 'true') {
      return res.status(409).json({
        error: 'This exact file was already imported for this shop. Duplicate import prevented.',
        existingJob: duplicateJob,
      });
    }

    const rows = parseImportRows(req.file.buffer);
    const job = await prisma.bulkImportJob.create({
      data: {
        vendorId,
        uploadedById: req.user!.id,
        fileName: req.file.originalname,
        fileHash,
        status: ImportJobStatus.PROCESSING,
        totalRows: rows.length,
        startedAt: new Date(),
      },
    });

    // Process asynchronously so large spreadsheets don't block the HTTP response
    setImmediate(async () => {
      const errors: Array<{ rowNumber: number; sku: string; name: string; error: string }> = [];
      let successCount = 0;
      let failedCount = 0;
      let skippedCount = 0;

      try {
        const categories = await prisma.category.findMany({ where: { deletedAt: null } });
        const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
        const fallbackCat = categories[0];

        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          try {
            if (!r.name || !r.sku || !Number.isFinite(r.price) || r.price <= 0 || r.stock < 0) {
              failedCount++;
              errors.push({
                rowNumber: r.rowNumber,
                sku: r.sku,
                name: r.name,
                error: 'Missing mandatory field or invalid price/stock',
              });
              continue;
            }

            const cat = catMap.get(r.categoryName.toLowerCase()) || fallbackCat;
            if (!cat) {
              failedCount++;
              errors.push({
                rowNumber: r.rowNumber,
                sku: r.sku,
                name: r.name,
                error: `Category "${r.categoryName}" not found`,
              });
              continue;
            }

            const existing = await prisma.product.findUnique({
              where: { vendorId_sku: { vendorId, sku: r.sku } },
            });

            if (existing) {
              if (r.variantName) {
                const vSku = `${r.sku}-${slugify(r.variantName).toUpperCase()}`;
                const existingVariant = await prisma.productVariant.findUnique({
                  where: { productId_sku: { productId: existing.id, sku: vSku } },
                });
                if (existingVariant) {
                  skippedCount++;
                } else {
                  const nv = await prisma.productVariant.create({
                    data: {
                      productId: existing.id,
                      name: r.variantName,
                      weightOrQty: r.variantName,
                      regularPrice: r.regularPrice,
                      sellingPrice: r.variantPrice,
                      discountPercent: r.discount,
                      sku: vSku,
                      stockQuantity: r.variantStock,
                      imageUrl: r.imageUrl || null,
                      isAvailable: r.isAvailable,
                    },
                  });
                  await prisma.inventory.create({
                    data: { productId: existing.id, variantId: nv.id, quantityOnHand: r.variantStock },
                  });
                  await prisma.product.update({
                    where: { id: existing.id },
                    data: { hasVariants: true },
                  });
                  successCount++;
                }
              } else {
                skippedCount++;
              }
            } else {
              const created = await prisma.product.create({
                data: {
                  vendorId,
                  categoryId: cat.id,
                  name: r.name,
                  slug: `${slugify(r.name)}-${r.sku.toLowerCase().slice(0, 6)}`,
                  description: r.description || null,
                  brand: r.brand || null,
                  sku: r.sku,
                  regularPrice: r.regularPrice,
                  sellingPrice: r.price,
                  discountPercent: r.discount,
                  stockQuantity: r.stock,
                  unit: r.unit,
                  isAvailable: r.isAvailable,
                  hasVariants: Boolean(r.variantName),
                  approvalStatus: ApprovalStatus.APPROVED,
                  importFingerprint: fileHash,
                  ...(r.imageUrl
                    ? { images: { create: [{ url: r.imageUrl, isPrimary: true, sortOrder: 0 }] } }
                    : {}),
                },
              });

              if (r.variantName) {
                const vSku = `${r.sku}-${slugify(r.variantName).toUpperCase()}`;
                const nv = await prisma.productVariant.create({
                  data: {
                    productId: created.id,
                    name: r.variantName,
                    weightOrQty: r.variantName,
                    regularPrice: r.regularPrice,
                    sellingPrice: r.variantPrice,
                    discountPercent: r.discount,
                    sku: vSku,
                    stockQuantity: r.variantStock,
                    imageUrl: r.imageUrl || null,
                    isAvailable: r.isAvailable,
                  },
                });
                await prisma.inventory.create({
                  data: { productId: created.id, variantId: nv.id, quantityOnHand: r.variantStock },
                });
              } else {
                await prisma.inventory.create({
                  data: { productId: created.id, quantityOnHand: r.stock },
                });
              }
              successCount++;
            }
          } catch (rowErr: any) {
            failedCount++;
            errors.push({
              rowNumber: r.rowNumber,
              sku: r.sku,
              name: r.name,
              error: rowErr?.message || 'Unexpected row error',
            });
          }

          if ((i + 1) % 25 === 0 || i === rows.length - 1) {
            await prisma.bulkImportJob.update({
              where: { id: job.id },
              data: { processedRows: i + 1, successCount, failedCount, skippedCount },
            });
          }
        }

        await prisma.bulkImportJob.update({
          where: { id: job.id },
          data: {
            status: ImportJobStatus.COMPLETED,
            processedRows: rows.length,
            successCount,
            failedCount,
            skippedCount,
            errorsJson: errors,
            completedAt: new Date(),
          },
        });
      } catch (err: any) {
        await prisma.bulkImportJob.update({
          where: { id: job.id },
          data: {
            status: ImportJobStatus.FAILED,
            errorsJson: [{ error: err?.message || 'Import crashed' }],
            completedAt: new Date(),
          },
        });
      }
    });

    res.status(202).json(job);
  })
);

router.get(
  '/bulk-import/jobs',
  authenticate,
  asyncHandler(async (req, res) => {
    const where =
      req.user!.role === UserRoleType.VENDOR
        ? { vendorId: req.user!.vendorId! }
        : {};
    const jobs = await prisma.bulkImportJob.findMany({
      where,
      include: { vendor: { select: { id: true, shopName: true } }, uploadedBy: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json(jobs);
  })
);

router.get(
  '/bulk-import/jobs/:jobId/errors',
  authenticate,
  asyncHandler(async (req, res) => {
    const job = await prisma.bulkImportJob.findUnique({ where: { id: req.params.jobId } });
    if (!job) return res.status(404).json({ error: 'Import job not found.' });
    const errors = Array.isArray(job.errorsJson) ? (job.errorsJson as any[]) : [];
    const ws = XLSX.utils.json_to_sheet(
      errors.length > 0 ? errors : [{ message: 'No errors in this import job' }]
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Import Errors');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', `attachment; filename="import-errors-${job.id.slice(0, 8)}.xlsx"`);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  })
);

// =========================================================
// UPLOAD PRODUCT IMAGE
// =========================================================
router.post(
  '/upload-image',
  authenticate,
  uploadImage.single('image'),
  (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Image file is required.' });
    res.status(201).json({ url: `/uploads/products/${req.file.filename}` });
  }
);

// =========================================================
// AUTHENTICATED: Vendor & Admin Product CRUD + Variants
// =========================================================
router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    const isVendor = req.user!.role === UserRoleType.VENDOR;
    if (!isVendor && req.user!.role !== UserRoleType.SUPER_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'VIEW')) {
      return res.status(403).json({ error: 'Forbidden: missing PRODUCTS:VIEW permission' });
    }

    const vendorId = isVendor
      ? req.user!.vendorId!
      : typeof req.query.vendorId === 'string'
      ? req.query.vendorId
      : undefined;

    const categoryId = typeof req.query.categoryId === 'string' && req.query.categoryId ? req.query.categoryId : undefined;
    const subcategoryId = typeof req.query.subcategoryId === 'string' && req.query.subcategoryId ? req.query.subcategoryId : undefined;
    const isAvailableParam = req.query.isAvailable === 'true' ? true : req.query.isAvailable === 'false' ? false : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const approvalStatus =
      typeof req.query.approvalStatus === 'string' && req.query.approvalStatus
        ? (req.query.approvalStatus as ApprovalStatus)
        : undefined;

    const products = await prisma.product.findMany({
      where: {
        deletedAt: null,
        ...(vendorId ? { vendorId } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(subcategoryId ? { subcategoryId } : {}),
        ...(isAvailableParam !== undefined ? { isAvailable: isAvailableParam } : {}),
        ...(approvalStatus ? { approvalStatus } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { sku: { contains: search, mode: 'insensitive' } },
                { id: { contains: search, mode: 'insensitive' } },
                { vendor: { shopName: { contains: search, mode: 'insensitive' } } },
              ],
            }
          : {}),
      },
      include: {
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { deletedAt: null }, orderBy: { sellingPrice: 'asc' } },
        category: { select: { id: true, name: true } },
        subcategory: { select: { id: true, name: true } },
        vendor: { select: { id: true, shopName: true, location: { select: { city: true, state: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    const filtered = isVendor
      ? products
      : products.filter((p) =>
          canAccessVendorScope(req.user!, p.vendorId, p.vendor.location?.city, p.vendor.location?.state)
        );

    res.json(filtered);
  })
);

const variantSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1),
  weightOrQty: z.string().optional().nullable(),
  attributes: z.record(z.any()).optional().nullable(),
  regularPrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  discountPercent: z.number().min(0).max(100).optional(),
  sku: z.string().min(1),
  barcode: z.string().optional().nullable(),
  stockQuantity: z.number().int().min(0),
  imageUrl: z.string().optional().nullable(),
  isAvailable: z.boolean().optional(),
});

const createProductSchema = z.object({
  vendorId: z.string().optional(),
  categoryId: z.string().min(1),
  subcategoryId: z.string().optional().nullable(),
  name: z.string().min(2).max(200),
  description: z.string().optional().nullable(),
  brand: z.string().optional().nullable(),
  sku: z.string().min(1),
  barcode: z.string().optional().nullable(),
  regularPrice: z.number().min(0),
  sellingPrice: z.number().min(0),
  purchaseCost: z.number().min(0).optional().nullable(),
  discountPercent: z.number().min(0).max(100).optional(),
  stockQuantity: z.number().int().min(0),
  unit: z.string().default('pcs'),
  taxPercent: z.number().min(0).max(50).default(0),
  hsnCode: z.string().optional().nullable(),
  batchNumber: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  attributes: z.record(z.any()).optional().nullable(),
  categorySpecificMeta: z.record(z.any()).optional().nullable(),
  isAvailable: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  isTrending: z.boolean().optional(),
  isRecommended: z.boolean().optional(),
  images: z.array(z.string()).optional(),
  variants: z.array(variantSchema).optional(),
});

router.post(
  '/',
  authenticate,
  validateBody(createProductSchema),
  asyncHandler(async (req, res) => {
    const isVendor = req.user!.role === UserRoleType.VENDOR;
    if (!isVendor && req.user!.role !== UserRoleType.SUPER_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'ADD')) {
      return res.status(403).json({ error: 'Forbidden: missing PRODUCTS:ADD permission' });
    }

    const vendorId = isVendor ? req.user!.vendorId! : req.body.vendorId;
    if (!vendorId) return res.status(400).json({ error: 'vendorId is required.' });

    const d = req.body;
    const discount =
      d.discountPercent !== undefined
        ? d.discountPercent
        : d.regularPrice > d.sellingPrice && d.regularPrice > 0
        ? roundMoney(((d.regularPrice - d.sellingPrice) / d.regularPrice) * 100)
        : 0;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          vendorId,
          categoryId: d.categoryId,
          subcategoryId: d.subcategoryId ?? null,
          name: d.name,
          slug: `${slugify(d.name)}-${Date.now().toString(36)}`,
          description: d.description ?? null,
          brand: d.brand ?? null,
          sku: d.sku,
          barcode: d.barcode ?? null,
          regularPrice: d.regularPrice,
          sellingPrice: d.sellingPrice,
          purchaseCost: d.purchaseCost ?? null,
          discountPercent: discount,
          stockQuantity: d.stockQuantity,
          unit: d.unit,
          taxPercent: d.taxPercent,
          hsnCode: d.hsnCode ?? null,
          batchNumber: d.batchNumber ?? null,
          expiryDate: d.expiryDate ? new Date(d.expiryDate) : null,
          attributes: d.attributes ?? undefined,
          categorySpecificMeta: d.categorySpecificMeta ?? undefined,
          isAvailable: d.isAvailable ?? true,
          isFeatured: d.isFeatured ?? false,
          isBestSeller: d.isBestSeller ?? false,
          isPopular: d.isPopular ?? false,
          isTrending: d.isTrending ?? false,
          isRecommended: d.isRecommended ?? false,
          hasVariants: Boolean(d.variants && d.variants.length > 0),
          approvalStatus: ApprovalStatus.APPROVED,
          images: d.images?.length
            ? {
                create: d.images.map((url: string, idx: number) => ({
                  url,
                  isPrimary: idx === 0,
                  sortOrder: idx,
                })),
              }
            : undefined,
        },
      });

      if (d.variants && d.variants.length > 0) {
        for (const v of d.variants) {
          const vDisc =
            v.discountPercent ??
            (v.regularPrice > v.sellingPrice && v.regularPrice > 0
              ? roundMoney(((v.regularPrice - v.sellingPrice) / v.regularPrice) * 100)
              : 0);
          const nv = await tx.productVariant.create({
            data: {
              productId: created.id,
              name: v.name,
              weightOrQty: v.weightOrQty ?? v.name,
              attributes: v.attributes ?? undefined,
              regularPrice: v.regularPrice,
              sellingPrice: v.sellingPrice,
              discountPercent: vDisc,
              sku: v.sku,
              barcode: v.barcode ?? null,
              stockQuantity: v.stockQuantity,
              imageUrl: v.imageUrl ?? null,
              isAvailable: v.isAvailable ?? true,
            },
          });
          await tx.inventory.create({
            data: { productId: created.id, variantId: nv.id, quantityOnHand: v.stockQuantity },
          });
        }
      } else {
        await tx.inventory.create({
          data: { productId: created.id, quantityOnHand: d.stockQuantity },
        });
      }

      return tx.product.findUniqueOrThrow({
        where: { id: created.id },
        include: { images: true, variants: true, category: true },
      });
    });

    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE',
      module: 'PRODUCTS',
      entityType: 'Product',
      entityId: product.id,
      details: { name: product.name, sku: product.sku, variantsCount: product.variants.length },
      ipAddress: req.ip,
    });

    res.status(201).json(product);
  })
);

router.patch(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Product not found.' });

    const isOwner = req.user!.role === UserRoleType.VENDOR && req.user!.vendorId === existing.vendorId;
    if (!isOwner && req.user!.role !== UserRoleType.SUPER_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'EDIT')) {
      return res.status(403).json({ error: 'Forbidden: cannot edit this product.' });
    }

    const { images, variants, ...fields } = req.body;
    const updated = await prisma.$transaction(async (tx) => {
      if (Array.isArray(images)) {
        await tx.productImage.deleteMany({ where: { productId: existing.id } });
        if (images.length > 0) {
          await tx.productImage.createMany({
            data: images.map((url: string, idx: number) => ({
              productId: existing.id,
              url,
              isPrimary: idx === 0,
              sortOrder: idx,
            })),
          });
        }
      }

      if (Array.isArray(variants)) {
        for (const v of variants) {
          if (v.id) {
            await tx.productVariant.update({
              where: { id: v.id },
              data: {
                name: v.name,
                weightOrQty: v.weightOrQty ?? v.name,
                regularPrice: Number(v.regularPrice),
                sellingPrice: Number(v.sellingPrice),
                stockQuantity: Number(v.stockQuantity),
                sku: v.sku,
                isAvailable: v.isAvailable ?? true,
                imageUrl: v.imageUrl ?? null,
              },
            });
          } else {
            const nv = await tx.productVariant.create({
              data: {
                productId: existing.id,
                name: v.name,
                weightOrQty: v.weightOrQty ?? v.name,
                regularPrice: Number(v.regularPrice),
                sellingPrice: Number(v.sellingPrice),
                stockQuantity: Number(v.stockQuantity),
                sku: v.sku,
                isAvailable: v.isAvailable ?? true,
                imageUrl: v.imageUrl ?? null,
              },
            });
            await tx.inventory.create({
              data: { productId: existing.id, variantId: nv.id, quantityOnHand: Number(v.stockQuantity) },
            });
          }
        }
      }

      const data: Record<string, unknown> = {};
      const allowed = [
        'name', 'description', 'brand', 'categoryId', 'subcategoryId', 'sku', 'barcode',
        'regularPrice', 'sellingPrice', 'purchaseCost', 'discountPercent', 'stockQuantity', 'unit',
        'taxPercent', 'batchNumber', 'categorySpecificMeta', 'isAvailable', 'isFeatured', 'isBestSeller',
        'isPopular', 'isTrending', 'isRecommended',
      ];
      for (const k of allowed) {
        if (fields[k] !== undefined) data[k] = fields[k];
      }
      if (fields.expiryDate !== undefined) data.expiryDate = fields.expiryDate ? new Date(fields.expiryDate) : null;
      if (Array.isArray(variants)) data.hasVariants = variants.length > 0;

      return tx.product.update({
        where: { id: existing.id },
        data,
        include: { images: true, variants: { where: { deletedAt: null } }, category: true },
      });
    });

    res.json(updated);
  })
);

router.patch(
  '/:id/approval',
  authenticate,
  requirePermission('PRODUCT_APPROVALS', 'APPROVE'),
  asyncHandler(async (req, res) => {
    const { approvalStatus, rejectionReason } = req.body as {
      approvalStatus: ApprovalStatus;
      rejectionReason?: string;
    };
    const product = await prisma.product.update({
      where: { id: req.params.id },
      data: {
        approvalStatus,
        rejectionReason: approvalStatus === 'REJECTED' ? rejectionReason || null : null,
      },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: approvalStatus,
      module: 'PRODUCT_APPROVALS',
      entityType: 'Product',
      entityId: product.id,
      details: { name: product.name, rejectionReason },
      ipAddress: req.ip,
    });
    res.json(product);
  })
);

router.delete(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const existing = await prisma.product.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Product not found.' });
    const isOwner = req.user!.role === UserRoleType.VENDOR && req.user!.vendorId === existing.vendorId;
    if (!isOwner && req.user!.role !== UserRoleType.SUPER_ADMIN && !hasPermission(req.user!, 'PRODUCTS', 'DELETE')) {
      return res.status(403).json({ error: 'Forbidden: cannot delete this product.' });
    }
    await prisma.product.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), isAvailable: false },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'SOFT_DELETE_PRODUCT',
      module: 'PRODUCTS',
      entityType: 'Product',
      entityId: existing.id,
      details: { name: existing.name, sku: existing.sku },
      ipAddress: req.ip,
    });
    res.json({ message: 'Product archived safely. Historical order items are preserved.' });
  })
);

export default router;
