import type { Mailbox, Order, OrderAuditLog } from "@prisma/client";

/**
 * API response shapes. Internal columns (requestHash, idempotencyKey, lockedBy/lockedAt)
 * never leave the server.
 */
export function toOrderDto(order: Order & { customer?: { email: string } }) {
  return {
    id: order.id,
    customerId: order.customerId,
    customerEmail: order.customer?.email,
    domain: order.domain,
    provider: order.provider,
    mailboxCount: order.mailboxCount,
    status: order.status,
    attempts: order.attempts,
    lastError: order.lastError,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}

export function toOrderDetailDto(
  order: Order & { customer: { email: string }; mailboxes: Mailbox[]; auditLogs: OrderAuditLog[] },
) {
  return {
    ...toOrderDto(order),
    mailboxes: order.mailboxes.map((m) => ({
      id: m.id,
      address: m.address,
      status: m.status,
      externalId: m.externalId,
      error: m.error,
    })),
    auditLog: order.auditLogs.map((l) => ({
      id: l.id,
      fromStatus: l.fromStatus,
      toStatus: l.toStatus,
      actorType: l.actorType,
      actorId: l.actorId,
      reason: l.reason,
      at: l.createdAt.toISOString(),
    })),
  };
}
