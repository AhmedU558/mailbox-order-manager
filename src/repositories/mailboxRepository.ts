import type { Db } from "@/server/db";

export const mailboxRepository = {
  listNotActive(db: Db, orderId: string) {
    return db.mailbox.findMany({
      where: { orderId, status: { not: "ACTIVE" } },
      orderBy: { address: "asc" },
    });
  },
  markActive(db: Db, id: string, externalId: string) {
    return db.mailbox.update({ where: { id }, data: { status: "ACTIVE", externalId, error: null } });
  },
  markFailed(db: Db, id: string, error: string) {
    return db.mailbox.update({ where: { id }, data: { status: "FAILED", error } });
  },
  resetFailed(db: Db, orderId: string) {
    return db.mailbox.updateMany({
      where: { orderId, status: "FAILED" },
      data: { status: "PENDING", error: null },
    });
  },
};
