import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { emitToRoom } from './socket.service';

export interface NotifyInput {
  userId: string;
  title: string;
  body: string;
  event: string;
  soundChannel?: string;
  payload?: Record<string, unknown>;
}

export async function sendNotification(input: NotifyInput) {
  const notif = await prisma.notification.create({
    data: {
      userId: input.userId,
      title: input.title,
      body: input.body,
      event: input.event,
      soundChannel: input.soundChannel ?? null,
      payload: (input.payload ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });

  emitToRoom(`user:${input.userId}`, 'notification:new', notif);

  // Firebase Cloud Messaging hook: when FIREBASE_SERVICE_ACCOUNT_JSON is configured,
  // send native push with Android channel `rocketwheel_order_alert` & custom sound.
  return notif;
}

export async function notifyVendorNewOrder(vendorId: string, vendorUserId: string, orderData: Record<string, unknown>) {
  const notif = await sendNotification({
    userId: vendorUserId,
    title: 'New RocketWheel Order!',
    body: `Order ${orderData.subOrderNumber} — ₹${orderData.totalAmount} (${orderData.itemCount} items). Tap to accept.`,
    event: 'VENDOR_NEW_ORDER',
    soundChannel: 'rocketwheel_order_alert',
    payload: orderData,
  });

  emitToRoom(`vendor:${vendorId}`, 'vendor:incoming_order', {
    notificationId: notif.id,
    soundChannel: 'rocketwheel_order_alert',
    repeatSound: true,
    ...orderData,
  });

  emitToRoom('admin:all', 'admin:order_event', {
    type: 'VENDOR_NEW_ORDER',
    vendorId,
    ...orderData,
  });

  return notif;
}
