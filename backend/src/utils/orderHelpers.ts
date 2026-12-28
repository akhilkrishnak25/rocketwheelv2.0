import crypto from 'crypto';
import { OrderStatus } from '@prisma/client';
import { roundMoney } from './geo';

function randomSuffix(len = 4): string {
  return crypto.randomBytes(len).toString('hex').slice(0, len).toUpperCase();
}

export function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `RW-${datePart}-${randomSuffix(5)}`;
}

export function generateSubOrderNumber(parentOrderNumber: string, index: number): string {
  return `${parentOrderNumber}-V${index + 1}`;
}

export function generateSettlementNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `STL-${datePart}-${randomSuffix(4)}`;
}

export function generateTicketNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `TKT-${datePart}-${randomSuffix(4)}`;
}

export function generateDeliveryOtp(): string {
  return String(crypto.randomInt(1000, 9999));
}

export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  ORDER_PLACED: [
    OrderStatus.PAYMENT_PENDING,
    OrderStatus.PAYMENT_CONFIRMED,
    OrderStatus.VENDOR_NOTIFIED,
    OrderStatus.CANCELLED,
  ],
  PAYMENT_PENDING: [OrderStatus.PAYMENT_CONFIRMED, OrderStatus.CANCELLED, OrderStatus.REFUND_INITIATED],
  PAYMENT_CONFIRMED: [OrderStatus.VENDOR_NOTIFIED, OrderStatus.CANCELLED, OrderStatus.REFUND_INITIATED],
  VENDOR_NOTIFIED: [
    OrderStatus.ACCEPTED_BY_VENDOR,
    OrderStatus.REJECTED_BY_VENDOR,
    OrderStatus.CANCELLED,
    OrderStatus.REFUND_INITIATED,
  ],
  ACCEPTED_BY_VENDOR: [
    OrderStatus.AWAITING_CUSTOMER_APPROVAL,
    OrderStatus.CONFIRMED,
    OrderStatus.PREPARING,
    OrderStatus.CANCELLED,
    OrderStatus.REFUND_INITIATED,
  ],
  REJECTED_BY_VENDOR: [OrderStatus.CANCELLED, OrderStatus.REFUND_INITIATED, OrderStatus.REFUNDED],
  AWAITING_CUSTOMER_APPROVAL: [
    OrderStatus.CONFIRMED,
    OrderStatus.ACCEPTED_BY_VENDOR,
    OrderStatus.CANCELLED,
    OrderStatus.REFUND_INITIATED,
  ],
  CONFIRMED: [OrderStatus.PREPARING, OrderStatus.AWAITING_CUSTOMER_APPROVAL, OrderStatus.CANCELLED, OrderStatus.REFUND_INITIATED],
  PREPARING: [OrderStatus.READY_FOR_PICKUP, OrderStatus.DELIVERY_PARTNER_ASSIGNED, OrderStatus.CANCELLED],
  READY_FOR_PICKUP: [OrderStatus.DELIVERY_PARTNER_ASSIGNED, OrderStatus.PICKED_UP, OrderStatus.CANCELLED],
  DELIVERY_PARTNER_ASSIGNED: [OrderStatus.PICKED_UP, OrderStatus.READY_FOR_PICKUP, OrderStatus.CANCELLED],
  PICKED_UP: [OrderStatus.ON_THE_WAY, OrderStatus.DELIVERED],
  ON_THE_WAY: [OrderStatus.DELIVERED],
  DELIVERED: [OrderStatus.REFUND_INITIATED],
  CANCELLED: [OrderStatus.REFUND_INITIATED, OrderStatus.REFUNDED],
  REFUND_INITIATED: [OrderStatus.REFUNDED],
  REFUNDED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true;
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function computeCommission(
  subtotal: number,
  commissionRule?: { type: 'PERCENTAGE' | 'FIXED'; value: number } | null
): number {
  if (!commissionRule) return roundMoney(subtotal * 0.12); // default 12%
  if (commissionRule.type === 'FIXED') {
    return roundMoney(Math.min(commissionRule.value, subtotal));
  }
  return roundMoney((subtotal * commissionRule.value) / 100);
}
