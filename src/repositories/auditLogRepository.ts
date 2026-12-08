import type { ActorType, OrderStatus } from "@prisma/client";
import type { Db } from "@/server/db";

export interface AuditEntry {
  orderId: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  actorType: ActorType;
  actorId?: string | null;
  reason?: string | null;
}

export const auditLogRepository = {
  append(db: Db, entry: AuditEntry) {
    return db.orderAuditLog.create({ data: entry });
  },
  listForOrder(db: Db, orderId: string) {
    return db.orderAuditLog.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } });
  },
};
