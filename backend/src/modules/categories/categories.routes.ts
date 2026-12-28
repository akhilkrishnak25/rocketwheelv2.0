import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import {
  asyncHandler,
  authenticate,
  requirePermission,
  validateBody,
} from '../../middleware/auth.middleware';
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
          orderBy: { name: 'asc' },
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

router.post(
  '/:id/subcategories',
  authenticate,
  requirePermission('CATEGORIES', 'ADD'),
  validateBody(z.object({ name: z.string().min(2), imageUrl: z.string().optional().nullable() })),
  asyncHandler(async (req, res) => {
    const sub = await prisma.subcategory.create({
      data: {
        categoryId: req.params.id,
        name: req.body.name,
        slug: slugify(req.body.name),
        imageUrl: req.body.imageUrl ?? null,
      },
    });
    res.status(201).json(sub);
  })
);

export default router;
