import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  hasPermission,
  requirePermission,
  validateBody,
} from '../../middleware/auth.middleware';
import { uploadCategoryImage } from '../../middleware/upload.middleware';
import { slugify } from '../../utils/auth';
import { logAudit } from '../../services/audit.service';

const router = Router();

// Public list of active categories + subcategories
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const categories = await prisma.category.findMany({
      where: {
        deletedAt: null,
        ...(includeInactive ? {} : { isActive: true }),
      },
      include: {
        subcategories: {
          where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
          include: { _count: { select: { products: true } } },
        },
        _count: { select: { products: true, vendors: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    res.json(categories);
  })
);

// Public units & attributes
router.get(
  '/meta/units',
  asyncHandler(async (_req, res) => {
    const units = await prisma.productUnit.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
    res.json(units);
  })
);

router.post(
  '/meta/units',
  authenticate,
  requirePermission('CATEGORIES', 'ADD'),
  validateBody(z.object({ name: z.string().min(1), symbol: z.string().min(1) })),
  asyncHandler(async (req, res) => {
    const unit = await prisma.productUnit.create({ data: req.body });
    res.status(201).json(unit);
  })
);

router.get(
  '/meta/attributes',
  asyncHandler(async (_req, res) => {
    const attrs = await prisma.productAttribute.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
    res.json(attrs);
  })
);

router.post(
  '/meta/attributes',
  authenticate,
  requirePermission('CATEGORIES', 'ADD'),
  validateBody(z.object({ name: z.string().min(1), values: z.array(z.string()).min(1) })),
  asyncHandler(async (req, res) => {
    const attr = await prisma.productAttribute.create({ data: req.body });
    res.status(201).json(attr);
  })
);

const categorySchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  icon: z.string().optional().nullable(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

router.post(
  '/',
  authenticate,
  requirePermission('CATEGORIES', 'ADD'),
  validateBody(categorySchema),
  asyncHandler(async (req, res) => {
    const slug = slugify(req.body.name);
    const cat = await prisma.category.create({
      data: { ...req.body, slug },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE',
      module: 'CATEGORIES',
      entityType: 'Category',
      entityId: cat.id,
      details: { name: cat.name },
      ipAddress: req.ip,
    });
    res.status(201).json(cat);
  })
);

router.patch(
  '/:id',
  authenticate,
  requirePermission('CATEGORIES', 'EDIT'),
  asyncHandler(async (req, res) => {
    const data: Record<string, unknown> = { ...req.body };
    if (typeof req.body.name === 'string') data.slug = slugify(req.body.name);
    const cat = await prisma.category.update({
      where: { id: req.params.id },
      data,
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE',
      module: 'CATEGORIES',
      entityType: 'Category',
      entityId: cat.id,
      details: data,
      ipAddress: req.ip,
    });
    res.json(cat);
  })
);

router.delete(
  '/:id',
  authenticate,
  requirePermission('CATEGORIES', 'DELETE'),
  asyncHandler(async (req, res) => {
    await prisma.category.update({
      where: { id: req.params.id },
      data: { deletedAt: new Date(), isActive: false },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'DELETE',
      module: 'CATEGORIES',
      entityType: 'Category',
      entityId: req.params.id,
      ipAddress: req.ip,
    });
    res.json({ message: 'Category removed.' });
  })
);

// Direct image upload for categories & subcategories (no URL input needed)
router.post(
  '/upload-image',
  authenticate,
  (req, res, next) => {
    if (
      req.user!.role === 'SUPER_ADMIN' ||
      hasPermission(req.user!, 'CATEGORIES', 'ADD') ||
      hasPermission(req.user!, 'CATEGORIES', 'EDIT')
    ) {
      return next();
    }
    return res.status(403).json({ error: 'Forbidden: missing CATEGORIES upload permission' });
  },
  uploadCategoryImage.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Image file is required (JPG, JPEG, PNG, WEBP).' });
    const url = `/uploads/categories/${req.file.filename}`;
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPLOAD_IMAGE',
      module: 'CATEGORIES',
      entityType: 'CategoryImage',
      entityId: req.file.filename,
      details: { url, size: req.file.size, mimetype: req.file.mimetype },
      ipAddress: req.ip,
    });
    res.status(201).json({ url, filename: req.file.filename, size: req.file.size, mimetype: req.file.mimetype });
  })
);

// Bulk priority update for main categories
router.put(
  '/priority',
  authenticate,
  requirePermission('CATEGORIES', 'EDIT'),
  validateBody(
    z.object({
      items: z.array(z.object({ id: z.string().min(1), sortOrder: z.number().int().min(0) })).min(1),
    })
  ),
  asyncHandler(async (req, res) => {
    await prisma.$transaction(
      req.body.items.map((it: { id: string; sortOrder: number }) =>
        prisma.category.update({ where: { id: it.id }, data: { sortOrder: it.sortOrder } })
      )
    );
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'REORDER_CATEGORIES',
      module: 'CATEGORIES',
      entityType: 'Category',
      entityId: 'BULK',
      details: { count: req.body.items.length },
      ipAddress: req.ip,
    });
    res.json({ message: 'Category priorities updated.' });
  })
);

// Bulk priority update for subcategories
router.put(
  '/subcategories/priority',
  authenticate,
  requirePermission('CATEGORIES', 'EDIT'),
  validateBody(
    z.object({
      items: z.array(z.object({ id: z.string().min(1), sortOrder: z.number().int().min(0) })).min(1),
    })
  ),
  asyncHandler(async (req, res) => {
    await prisma.$transaction(
      req.body.items.map((it: { id: string; sortOrder: number }) =>
        prisma.subcategory.update({ where: { id: it.id }, data: { sortOrder: it.sortOrder } })
      )
    );
    res.json({ message: 'Subcategory priorities updated.' });
  })
);

router.patch(
  '/subcategories/:subId',
  authenticate,
  requirePermission('CATEGORIES', 'EDIT'),
  validateBody(
    z.object({
      categoryId: z.string().optional(),
      name: z.string().min(2).optional(),
      description: z.string().optional().nullable(),
      imageUrl: z.string().optional().nullable(),
      sortOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const data: Record<string, unknown> = { ...req.body };
    if (typeof req.body.name === 'string') data.slug = slugify(req.body.name);
    const sub = await prisma.subcategory.update({
      where: { id: req.params.subId },
      data,
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'UPDATE_SUBCATEGORY',
      module: 'CATEGORIES',
      entityType: 'Subcategory',
      entityId: sub.id,
      details: data,
      ipAddress: req.ip,
    });
    res.json(sub);
  })
);

router.delete(
  '/subcategories/:subId',
  authenticate,
  requirePermission('CATEGORIES', 'DELETE'),
  asyncHandler(async (req, res) => {
    await prisma.subcategory.update({
      where: { id: req.params.subId },
      data: { deletedAt: new Date(), isActive: false },
    });
    res.json({ message: 'Subcategory removed.' });
  })
);

router.post(
  '/:id/subcategories',
  authenticate,
  requirePermission('CATEGORIES', 'ADD'),
  validateBody(
    z.object({
      name: z.string().min(2),
      description: z.string().optional().nullable(),
      imageUrl: z.string().optional().nullable(),
      sortOrder: z.number().int().min(0).optional(),
      isActive: z.boolean().optional(),
    })
  ),
  asyncHandler(async (req, res) => {
    const sub = await prisma.subcategory.create({
      data: {
        categoryId: req.params.id,
        name: req.body.name,
        slug: slugify(req.body.name),
        description: req.body.description ?? null,
        imageUrl: req.body.imageUrl ?? null,
        sortOrder: req.body.sortOrder ?? 0,
        isActive: req.body.isActive ?? true,
      },
    });
    await logAudit({
      userId: req.user!.id,
      userRole: req.user!.role,
      action: 'CREATE_SUBCATEGORY',
      module: 'CATEGORIES',
      entityType: 'Subcategory',
      entityId: sub.id,
      details: { name: sub.name, categoryId: req.params.id },
      ipAddress: req.ip,
    });
    res.status(201).json(sub);
  })
);

export default router;
