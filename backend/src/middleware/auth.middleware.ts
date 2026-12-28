import { Request, Response, NextFunction } from 'express';
import { PermissionAction, PermissionModule, UserRoleType } from '@prisma/client';
import { ZodSchema } from 'zod';
import { prisma } from '../config/prisma';
import { verifyAccessToken } from '../utils/auth';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  role: UserRoleType;
  isActive: boolean;
  customerId?: string | null;
  vendorId?: string | null;
  deliveryPartnerId?: string | null;
  restrictedVendorIds?: string[] | null;
  restrictedCities?: string[] | null;
  restrictedStates?: string[] | null;
  permissions: string[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      customer: { select: { id: true } },
      vendor: { select: { id: true } },
      deliveryPartner: { select: { id: true } },
      roleRef: {
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      },
      userPermissions: {
        where: { isActive: true },
        include: { permission: true },
      },
    },
  });

  if (!user || !user.isActive || user.deletedAt) return null;

  const permSet = new Set<string>();
  if (user.role === UserRoleType.SUPER_ADMIN) {
    permSet.add('*:*');
  } else {
    if (user.roleRef?.isActive) {
      for (const rp of user.roleRef.rolePermissions) {
        permSet.add(rp.permission.key);
      }
    }
    for (const up of user.userPermissions) {
      if (up.isGranted) {
        permSet.add(up.permission.key);
      } else {
        permSet.delete(up.permission.key);
      }
    }
  }

  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    fullName: user.fullName,
    role: user.role,
    isActive: user.isActive,
    customerId: user.customer?.id ?? null,
    vendorId: user.vendor?.id ?? null,
    deliveryPartnerId: user.deliveryPartner?.id ?? null,
    restrictedVendorIds: Array.isArray(user.restrictedVendorIds)
      ? (user.restrictedVendorIds as string[])
      : null,
    restrictedCities: Array.isArray(user.restrictedCities)
      ? (user.restrictedCities as string[])
      : null,
    restrictedStates: Array.isArray(user.restrictedStates)
      ? (user.restrictedStates as string[])
      : null,
    permissions: Array.from(permSet),
  };
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const token = authHeader.slice(7);
    const decoded = verifyAccessToken(token);
    const user = await loadAuthUser(decoded.userId);
    if (!user) {
      return res.status(401).json({ error: 'Session invalid or account deactivated' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired access token' });
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7);
      const decoded = verifyAccessToken(token);
      const user = await loadAuthUser(decoded.userId);
      if (user) req.user = user;
    }
  } catch {
    // ignore invalid optional token
  }
  next();
}

export function requireRole(...roles: UserRoleType[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === UserRoleType.SUPER_ADMIN) return next();
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role privileges' });
    }
    next();
  };
}

export function hasPermission(user: AuthUser, module: PermissionModule, action: PermissionAction): boolean {
  if (user.role === UserRoleType.SUPER_ADMIN) return true;
  if (user.permissions.includes('*:*')) return true;
  if (user.permissions.includes(`${module}:MANAGE`)) return true;
  return user.permissions.includes(`${module}:${action}`);
}

export function requirePermission(module: PermissionModule, action: PermissionAction) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.role === UserRoleType.SUPER_ADMIN) return next();
    if (req.user.role !== UserRoleType.SUB_ADMIN) {
      return res.status(403).json({ error: 'Forbidden: admin access required' });
    }
    if (!hasPermission(req.user, module, action)) {
      return res.status(403).json({
        error: `Forbidden: missing permission ${module}:${action}`,
      });
    }
    next();
  };
}

export function canAccessVendorScope(user: AuthUser, vendorId: string, city?: string | null, state?: string | null): boolean {
  if (user.role === UserRoleType.SUPER_ADMIN) return true;
  if (user.role === UserRoleType.VENDOR) return user.vendorId === vendorId;
  if (user.role === UserRoleType.SUB_ADMIN) {
    if (user.restrictedVendorIds && user.restrictedVendorIds.length > 0) {
      if (!user.restrictedVendorIds.includes(vendorId)) return false;
    }
    if (user.restrictedCities && user.restrictedCities.length > 0 && city) {
      if (!user.restrictedCities.map((c) => c.toLowerCase()).includes(city.toLowerCase())) return false;
    }
    if (user.restrictedStates && user.restrictedStates.length > 0 && state) {
      if (!user.restrictedStates.map((s) => s.toLowerCase()).includes(state.toLowerCase())) return false;
    }
    return true;
  }
  return false;
}

export function validateBody(schema: ZodSchema) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        error: 'Validation failed',
        details: result.error.flatten().fieldErrors,
      });
    }
    req.body = result.data;
    next();
  };
}

export function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  console.error('[ERROR]', err?.message || err);
  if (err?.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with this unique value already exists.',
      meta: err.meta,
    });
  }
  if (err?.code === 'P2025') {
    return res.status(404).json({ error: 'Requested record was not found.' });
  }
  const status = err?.statusCode || err?.status || 500;
  res.status(status).json({
    error: err?.message || 'Internal server error',
  });
}
