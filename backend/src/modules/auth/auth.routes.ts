import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { v4 as uuid } from 'uuid';
import { UserRoleType } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import {
  comparePassword,
  generateOtp,
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/auth';
import {
  asyncHandler,
  authenticate,
  validateBody,
} from '../../middleware/auth.middleware';
import { logAudit } from '../../services/audit.service';

const router = Router();

const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { error: 'Too many OTP requests. Please wait a few minutes.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { error: 'Too many authentication attempts. Try again later.' },
});

async function issueTokens(user: {
  id: string;
  role: UserRoleType;
  email: string | null;
  phone: string | null;
}, reqMeta?: { ua?: string; ip?: string }) {
  const familyId = uuid();
  const jti = uuid();
  const accessToken = signAccessToken({
    userId: user.id,
    role: user.role,
    email: user.email,
    phone: user.phone,
  });
  const refreshToken = signRefreshToken({ userId: user.id, familyId, jti });

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      userAgent: reqMeta?.ua ?? null,
      ipAddress: reqMeta?.ip ?? null,
    },
  });

  return { accessToken, refreshToken };
}

const registerSchema = z.object({
  fullName: z.string().min(2).max(120),
  email: z.string().email().optional(),
  phone: z.string().min(8).max(20).optional(),
  password: z.string().min(6).max(128),
  role: z.enum(['CUSTOMER', 'VENDOR', 'DELIVERY_PARTNER']).optional(),
});

router.post(
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { fullName, email, phone, password, role } = req.body;
    if (!email && !phone) {
      return res.status(400).json({ error: 'Either email or phone number is required.' });
    }

    const existing = await prisma.user.findFirst({
      where: {
        OR: [
          ...(email ? [{ email: email.toLowerCase() }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
    });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email or phone already exists.' });
    }

    const assignedRole: UserRoleType =
      role === 'VENDOR'
        ? UserRoleType.VENDOR
        : role === 'DELIVERY_PARTNER'
        ? UserRoleType.DELIVERY_PARTNER
        : UserRoleType.CUSTOMER;

    const passwordHash = await hashPassword(password);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName,
          email: email ? email.toLowerCase() : null,
          phone: phone ?? null,
          passwordHash,
          role: assignedRole,
          isVerified: false,
        },
      });
      if (assignedRole === UserRoleType.CUSTOMER) {
        await tx.customer.create({
          data: {
            userId: created.id,
            cart: { create: {} },
          },
        });
      }
      return created;
    });

    const tokens = await issueTokens(user, { ua: req.headers['user-agent'], ip: req.ip });
    await logAudit({
      userId: user.id,
      userRole: user.role,
      action: 'REGISTER',
      module: 'AUTH',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      ...tokens,
    });
  })
);

const loginSchema = z.object({
  identifier: z.string().min(3), // email or phone
  password: z.string().min(1),
});

router.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body;
    const normalized = identifier.trim().toLowerCase();

    const user = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ email: normalized }, { phone: identifier.trim() }],
      },
      include: {
        vendor: { select: { id: true, shopName: true, status: true } },
        customer: { select: { id: true } },
        deliveryPartner: { select: { id: true, status: true, isOnline: true } },
      },
    });

    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'Your account has been deactivated. Contact support.' });
    }

    const ok = await comparePassword(password, user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await issueTokens(user, { ua: req.headers['user-agent'], ip: req.ip });
    await logAudit({
      userId: user.id,
      userRole: user.role,
      action: 'LOGIN',
      module: 'AUTH',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        avatarUrl: user.avatarUrl,
        vendor: user.vendor,
        customer: user.customer,
        deliveryPartner: user.deliveryPartner,
      },
      ...tokens,
    });
  })
);

const otpRequestSchema = z.object({
  phone: z.string().min(8).max(20),
  purpose: z.enum(['LOGIN', 'REGISTER', 'VERIFY']).optional(),
});

router.post(
  '/otp/request',
  otpLimiter,
  validateBody(otpRequestSchema),
  asyncHandler(async (req, res) => {
    const phone = req.body.phone.trim();
    const purpose = req.body.purpose || 'LOGIN';
    const otp = generateOtp(6);
    const codeHash = hashToken(otp);

    await prisma.otpCode.create({
      data: {
        phone,
        codeHash,
        purpose,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });

    res.json({
      message: 'OTP sent successfully.',
      expiresInSeconds: 300,
      ...(env.OTP_DEV_ECHO ? { devOtp: otp } : {}),
    });
  })
);

const otpVerifySchema = z.object({
  phone: z.string().min(8).max(20),
  otp: z.string().length(6),
  fullName: z.string().min(2).max(120).optional(),
  purpose: z.enum(['LOGIN', 'REGISTER', 'VERIFY']).optional(),
});

router.post(
  '/otp/verify',
  authLimiter,
  validateBody(otpVerifySchema),
  asyncHandler(async (req, res) => {
    const phone = req.body.phone.trim();
    const otp = req.body.otp.trim();
    const purpose = req.body.purpose || 'LOGIN';

    const record = await prisma.otpCode.findFirst({
      where: {
        phone,
        purpose,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      return res.status(400).json({ error: 'OTP expired or not found. Please request a new one.' });
    }
    if (record.attempts >= 5) {
      return res.status(429).json({ error: 'Maximum OTP attempts exceeded.' });
    }

    if (record.codeHash !== hashToken(otp)) {
      await prisma.otpCode.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return res.status(400).json({ error: 'Invalid OTP code.' });
    }

    await prisma.otpCode.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });

    let user = await prisma.user.findUnique({
      where: { phone },
      include: { customer: true, vendor: true, deliveryPartner: true },
    });

    if (!user) {
      user = await prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            phone,
            fullName: req.body.fullName || `RocketWheel User ${phone.slice(-4)}`,
            role: UserRoleType.CUSTOMER,
            isVerified: true,
          },
        });
        await tx.customer.create({
          data: { userId: u.id, cart: { create: {} } },
        });
        return tx.user.findUniqueOrThrow({
          where: { id: u.id },
          include: { customer: true, vendor: true, deliveryPartner: true },
        });
      });
    } else if (!user.isVerified) {
      await prisma.user.update({ where: { id: user.id }, data: { isVerified: true, lastLoginAt: new Date() } });
    }

    const tokens = await issueTokens(user, { ua: req.headers['user-agent'], ip: req.ip });
    res.json({
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        customer: user.customer,
        vendor: user.vendor,
        deliveryPartner: user.deliveryPartner,
      },
      ...tokens,
    });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (!refreshToken || typeof refreshToken !== 'string') {
      return res.status(400).json({ error: 'Refresh token is required.' });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired refresh token.' });
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      // Token reuse protection: revoke whole family if previously used
      if (stored?.familyId) {
        await prisma.refreshToken.updateMany({
          where: { familyId: stored.familyId },
          data: { revokedAt: new Date() },
        });
      }
      return res.status(401).json({ error: 'Refresh token revoked or expired.' });
    }

    const user = await prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || !user.isActive || user.deletedAt) {
      return res.status(401).json({ error: 'User account inactive.' });
    }

    // Rotate refresh token
    await prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });

    const newAccess = signAccessToken({
      userId: user.id,
      role: user.role,
      email: user.email,
      phone: user.phone,
    });
    const newRefresh = signRefreshToken({
      userId: user.id,
      familyId: stored.familyId,
      jti: uuid(),
    });

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(newRefresh),
        familyId: stored.familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip ?? null,
      },
    });

    res.json({ accessToken: newAccess, refreshToken: newRefresh });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const refreshToken = req.body?.refreshToken;
    if (refreshToken && typeof refreshToken === 'string') {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken) },
        data: { revokedAt: new Date() },
      });
    }
    res.json({ message: 'Logged out successfully.' });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        avatarUrl: true,
        role: true,
        isVerified: true,
        isActive: true,
        restrictedVendorIds: true,
        restrictedCities: true,
        restrictedStates: true,
        customer: { include: { addresses: true } },
        vendor: { include: { location: true, shopCategory: true, documents: true } },
        deliveryPartner: true,
        roleRef: { select: { id: true, name: true } },
      },
    });
    res.json({
      ...user,
      permissions: req.user!.permissions,
    });
  })
);

router.patch(
  '/profile',
  authenticate,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(120).optional(),
      email: z.string().email().optional().nullable(),
      phone: z.string().min(8).max(20).optional().nullable(),
      avatarUrl: z.string().optional().nullable(),
      fcmToken: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile data', details: parsed.error.flatten() });
    }
    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: parsed.data,
      select: { id: true, fullName: true, email: true, phone: true, avatarUrl: true, role: true },
    });
    res.json(updated);
  })
);

export default router;
