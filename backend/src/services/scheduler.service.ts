import cron from 'node-cron';
import {
  DeliveryAssignmentStatus,
  ModificationStatus,
  OrderStatus,
} from '@prisma/client';
import { prisma } from '../config/prisma';
import { calculateDistanceKm } from '../utils/geo';
import { emitToRoom } from './socket.service';
import { notifyVendorNewOrder, sendNotification } from './notification.service';

export async function getSettingNumber(key: string, fallback: number): Promise<number> {
  try {
    const s = await prisma.appSetting.findUnique({ where: { key } });
    if (!s) return fallback;
    const val = Number(s.value);
    return Number.isFinite(val) ? val : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Intelligent automatic delivery partner assignment.
 * Ranks online, approved, non-busy partners by distance from vendor and workload.
 */
export async function autoAssignDeliveryPartner(
  vendorOrderId: string,
  excludePartnerIds: string[] = []
) {
  const vendorOrder = await prisma.vendorOrder.findUnique({
    where: { id: vendorOrderId },
    include: {
      vendor: { include: { location: true } },
      order: true,
      deliveryAssignments: {
        where: { status: { in: [DeliveryAssignmentStatus.OFFERED, DeliveryAssignmentStatus.ACCEPTED, DeliveryAssignmentStatus.PICKED_UP] } },
      },
    },
  });

  if (!vendorOrder) return null;
  if (
    vendorOrder.status === OrderStatus.CANCELLED ||
    vendorOrder.status === OrderStatus.REJECTED_BY_VENDOR ||
    vendorOrder.status === OrderStatus.DELIVERED ||
    vendorOrder.status === OrderStatus.REFUNDED
  ) {
    return null;
  }
  // Never double-assign
  if (vendorOrder.deliveryAssignments.length > 0) {
    return vendorOrder.deliveryAssignments[0];
  }

  const vendorLat = vendorOrder.vendor.location?.latitude ?? 0;
  const vendorLng = vendorOrder.vendor.location?.longitude ?? 0;

  const partners = await prisma.deliveryPartner.findMany({
    where: {
      status: 'APPROVED',
      isOnline: true,
      deletedAt: null,
      id: { notIn: excludePartnerIds },
    },
    include: {
      assignments: {
        where: { status: { in: [DeliveryAssignmentStatus.ACCEPTED, DeliveryAssignmentStatus.PICKED_UP] } },
      },
    },
  });

  if (partners.length === 0) return null;

  const ranked = partners
    .map((p) => {
      const dist =
        p.currentLatitude != null && p.currentLongitude != null && vendorLat && vendorLng
          ? calculateDistanceKm(vendorLat, vendorLng, p.currentLatitude, p.currentLongitude)
          : 10;
      const activeWorkload = p.assignments.length;
      const score = dist + activeWorkload * 3;
      return { partner: p, distanceKm: dist, activeWorkload, score };
    })
    .sort((a, b) => a.score - b.score);

  const chosen = ranked[0];
  const timeoutSec = await getSettingNumber('delivery_offer_timeout_sec', 90);
  const expiresAt = new Date(Date.now() + timeoutSec * 1000);

  const assignment = await prisma.deliveryAssignment.create({
    data: {
      vendorOrderId: vendorOrder.id,
      deliveryPartnerId: chosen.partner.id,
      assignedByMode: 'AUTO',
      status: DeliveryAssignmentStatus.OFFERED,
      earningAmount: vendorOrder.deliveryEarning || Math.max(25, vendorOrder.deliveryCharge),
      distanceKm: vendorOrder.distanceKm,
      expiresAt,
    },
    include: { deliveryPartner: true },
  });

  await sendNotification({
    userId: chosen.partner.userId,
    title: 'New Delivery Assignment',
    body: `Pickup from ${vendorOrder.vendor.shopName} (${chosen.distanceKm} km away). Earn ₹${assignment.earningAmount}.`,
    event: 'DELIVERY_ASSIGNMENT_OFFERED',
    soundChannel: 'rocketwheel_delivery_alert',
    payload: {
      assignmentId: assignment.id,
      vendorOrderId: vendorOrder.id,
      subOrderNumber: vendorOrder.subOrderNumber,
      shopName: vendorOrder.vendor.shopName,
      earningAmount: assignment.earningAmount,
      distanceKm: assignment.distanceKm,
    },
  });

  emitToRoom(`delivery:${chosen.partner.id}`, 'delivery:assignment_offer', {
    assignment,
    vendorOrder: {
      id: vendorOrder.id,
      subOrderNumber: vendorOrder.subOrderNumber,
      shopName: vendorOrder.vendor.shopName,
      shopAddress: vendorOrder.vendor.location?.address,
      shopLatitude: vendorOrder.vendor.location?.latitude,
      shopLongitude: vendorOrder.vendor.location?.longitude,
      deliveryAddress: vendorOrder.order.deliveryAddress,
      totalAmount: vendorOrder.totalAmount,
      paymentMethod: vendorOrder.order.paymentMethod,
      distanceKm: vendorOrder.distanceKm,
    },
  });

  wakeScheduler();
  return assignment;
}

let schedulerTimer: NodeJS.Timeout | null = null;
let schedulerTickRunning = false;

async function runSchedulerTick(): Promise<boolean> {
  if (schedulerTickRunning) return true;
  schedulerTickRunning = true;
  try {
    const now = new Date();

    // 1. Retry unacknowledged vendor orders & escalate timeouts
    const pendingVendorOrders = await prisma.vendorOrder.findMany({
      where: {
        status: OrderStatus.VENDOR_NOTIFIED,
        vendorAckAt: null,
      },
      include: {
        vendor: true,
        items: true,
      },
    });

    if (pendingVendorOrders.length > 0) {
      const maxRetries = await getSettingNumber('vendor_order_max_retries', 5);
      for (const vo of pendingVendorOrders) {
        if (vo.vendorTimeoutAt && vo.vendorTimeoutAt <= now) {
          emitToRoom('admin:all', 'admin:escalation', {
            type: 'VENDOR_ACCEPT_TIMEOUT',
            vendorOrderId: vo.id,
            subOrderNumber: vo.subOrderNumber,
            vendorName: vo.vendor.shopName,
          });
          await prisma.vendorOrder.update({
            where: { id: vo.id },
            data: { vendorTimeoutAt: new Date(Date.now() + 5 * 60 * 1000) },
          });
        } else if (vo.vendorNotifyRetries < maxRetries) {
          const lastNotify = vo.vendorNotifiedAt ? vo.vendorNotifiedAt.getTime() : 0;
          if (Date.now() - lastNotify > 25000) {
            await prisma.vendorOrder.update({
              where: { id: vo.id },
              data: {
                vendorNotifyRetries: { increment: 1 },
                vendorNotifiedAt: new Date(),
              },
            });
            await notifyVendorNewOrder(vo.vendorId, vo.vendor.userId, {
              vendorOrderId: vo.id,
              orderId: vo.orderId,
              subOrderNumber: vo.subOrderNumber,
              totalAmount: vo.totalAmount,
              itemCount: vo.items.length,
              retry: vo.vendorNotifyRetries + 1,
            });
          }
        }
      }
    }

    // 2. Escalate expired customer modification approvals
    const pendingMods = await prisma.orderModification.findMany({
      where: {
        status: ModificationStatus.PENDING_CUSTOMER_APPROVAL,
        escalatedAt: null,
      },
      include: { vendorOrder: { include: { vendor: true, order: { include: { customer: true } } } } },
    });

    for (const mod of pendingMods) {
      if (mod.expiresAt && mod.expiresAt <= now) {
        await prisma.orderModification.update({
          where: { id: mod.id },
          data: { escalatedAt: now },
        });
        emitToRoom('admin:all', 'admin:escalation', {
          type: 'CUSTOMER_MOD_TIMEOUT',
          vendorOrderId: mod.vendorOrderId,
          modificationId: mod.id,
          subOrderNumber: mod.vendorOrder.subOrderNumber,
        });
        await sendNotification({
          userId: mod.vendorOrder.order.customer.userId,
          title: 'Action Required: Order Modification Waiting',
          body: `Please review suggested item updates for order ${mod.vendorOrder.subOrderNumber} so the shop can pack it.`,
          event: 'MOD_REQUEST_REMINDER',
          payload: { vendorOrderId: mod.vendorOrderId, modificationId: mod.id },
        });
      }
    }

    // 3. Reassign expired delivery offers
    const openOffers = await prisma.deliveryAssignment.findMany({
      where: {
        status: DeliveryAssignmentStatus.OFFERED,
      },
    });

    for (const offer of openOffers) {
      if (offer.expiresAt && offer.expiresAt <= now) {
        await prisma.deliveryAssignment.update({
          where: { id: offer.id },
          data: { status: DeliveryAssignmentStatus.EXPIRED, respondedAt: now },
        });
        const previous = await prisma.deliveryAssignment.findMany({
          where: { vendorOrderId: offer.vendorOrderId },
          select: { deliveryPartnerId: true },
        });
        await autoAssignDeliveryPartner(
          offer.vendorOrderId,
          previous.map((p) => p.deliveryPartnerId)
        );
      }
    }

    return pendingVendorOrders.length > 0 || pendingMods.length > 0 || openOffers.length > 0;
  } catch (err) {
    console.error('[SCHEDULER] error:', err);
    return false;
  } finally {
    schedulerTickRunning = false;
  }
}

/**
 * Demand-driven scheduler: wakes only when an active order, modification,
 * or delivery offer exists, and automatically stops once all work clears
 * so serverless PostgreSQL (Neon) can scale to zero when idle.
 */
export function wakeScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    const hasWork = await runSchedulerTick();
    if (!hasWork && schedulerTimer) {
      clearInterval(schedulerTimer);
      schedulerTimer = null;
    }
  }, 30_000);
}

export function startBackgroundSchedulers() {
  // Off by default to avoid keeping Neon compute awake 24/7.
  // Enable only on dedicated non-scale-to-zero databases via ENABLE_ALWAYS_ON_SCHEDULER=true.
  if (process.env.ENABLE_ALWAYS_ON_SCHEDULER === 'true') {
    cron.schedule('*/30 * * * * *', () => {
      void runSchedulerTick();
    });
  }
}
