import type { OrderStatus, Prisma, Provider } from "@prisma/client";
import type { Db } from "@/server/db";

export interface OrderListFilter {
  customerId?: string;
  status?: OrderStatus;
  provider?: Provider;
}

export const orderRepository = {
  findById(db: Db, id: string) {
    return db.order.findUnique({ where: { id } });
  },

  findDetail(db: Db, id: string) {
    return db.order.findUnique({
      where: { id },
      include: {
        customer: { select: { id: true, email: true, name: true } },
        mailboxes: { orderBy: { address: "asc" } },
        auditLogs: { orderBy: { createdAt: "asc" } },
      },
    });
  },

  findByIdempotencyKey(db: Db, customerId: string, idempotencyKey: string) {
    return db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } });
  },

  create(db: Db, data: Prisma.OrderUncheckedCreateInput) {
    return db.order.create({ data });
  },

  async list(db: Db, filter: OrderListFilter, page: number, pageSize: number) {
    const where: Prisma.OrderWhereInput = {
      customerId: filter.customerId,
      status: filter.status,
      provider: filter.provider,
    };
    const [items, total] = await Promise.all([
      db.order.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { customer: { select: { email: true, name: true } } },
      }),
      db.order.count({ where }),
    ]);
    return { items, total };
  },

  /**
   * Compare-and-set status update: only succeeds if the row is still in `from`
   * (and, optionally, still leased by `lockedBy`). Returns the number of rows changed (0 or 1).
   */
  async compareAndSetStatus(
    db: Db,
    args: { id: string; from: OrderStatus; to: OrderStatus; lockedBy?: string; data?: Prisma.OrderUpdateManyMutationInput },
  ): Promise<number> {
    const { count } = await db.order.updateMany({
      where: { id: args.id, status: args.from, ...(args.lockedBy ? { lockedBy: args.lockedBy } : {}) },
      data: { ...args.data, status: args.to },
    });
    return count;
  },

  /**
   * Picks the oldest PENDING order and row-locks it. SKIP LOCKED means concurrent
   * workers never block on, or both receive, the same row. Must run inside a transaction.
   */
  async lockNextPending(tx: Prisma.TransactionClient): Promise<string | null> {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "orders"
      WHERE status = 'PENDING'
      ORDER BY "createdAt" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED`;
    return rows[0]?.id ?? null;
  },

  /** Extends the worker lease; returns false if the worker no longer owns the order. */
  async heartbeat(db: Db, id: string, workerId: string): Promise<boolean> {
    const { count } = await db.order.updateMany({
      where: { id, status: "PROVISIONING", lockedBy: workerId },
      data: { lockedAt: new Date() },
    });
    return count === 1;
  },

  findExpiredLeases(db: Db, leaseExpiredBefore: Date, limit = 20) {
    return db.order.findMany({
      where: { status: "PROVISIONING", lockedAt: { lt: leaseExpiredBefore } },
      select: { id: true, lockedBy: true },
      take: limit,
    });
  },
};
