import { createHash } from "node:crypto";
import { Prisma, type Order } from "@prisma/client";
import { AppError, forbidden, notFound, validationError } from "@/domain/errors";
import {
  createOrderSchema,
  idempotencyKeySchema,
  listOrdersQuerySchema,
  uuidSchema,
  type CreateOrderInput,
} from "@/domain/schemas";
import { auditLogRepository } from "@/repositories/auditLogRepository";
import { mailboxRepository } from "@/repositories/mailboxRepository";
import { orderRepository } from "@/repositories/orderRepository";
import type { SessionUser } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { transitionOrder } from "./orderTransitions";

export interface CreateOrderResult {
  order: Order;
  /** true when the Idempotency-Key matched an existing order and nothing new was created. */
  replayed: boolean;
}

function requestHash(input: CreateOrderInput): string {
  return createHash("sha256")
    .update(JSON.stringify([input.domain, input.provider, input.mailboxCount]))
    .digest("hex");
}

function mailboxAddresses(input: CreateOrderInput): string[] {
  // MAX_MAILBOXES is 50, so two digits always suffice: mailbox01@example.com ... mailbox50@example.com
  return Array.from({ length: input.mailboxCount }, (_, i) => `mailbox${String(i + 1).padStart(2, "0")}@${input.domain}`);
}

function replayOrConflict(existing: Order, hash: string): CreateOrderResult {
  if (existing.requestHash !== hash) {
    throw new AppError(
      "IDEMPOTENCY_KEY_REUSED",
      "This Idempotency-Key was already used for a different order",
      { orderId: existing.id },
    );
  }
  return { order: existing, replayed: true };
}

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

export const orderService = {
  /**
   * Idempotent: the same (customer, Idempotency-Key, payload) always yields the same order.
   * Two concurrent requests with one key race on the unique index; the loser re-reads.
   */
  async createOrder(user: SessionUser, rawInput: unknown, rawKey: unknown): Promise<CreateOrderResult> {
    if (user.role !== "CUSTOMER") throw forbidden("Only customers can place orders");
    const input = createOrderSchema.parse(rawInput);
    const key = idempotencyKeySchema.safeParse(rawKey);
    if (!key.success) {
      throw validationError("Request is invalid", [{ path: "Idempotency-Key", message: key.error.issues[0].message }]);
    }
    const idempotencyKey = key.data;
    const hash = requestHash(input);

    const existing = await orderRepository.findByIdempotencyKey(prisma, user.id, idempotencyKey);
    if (existing) return replayOrConflict(existing, hash);

    try {
      const order = await prisma.$transaction(async (tx) => {
        const created = await orderRepository.create(tx, {
          customerId: user.id,
          domain: input.domain,
          provider: input.provider,
          mailboxCount: input.mailboxCount,
          idempotencyKey,
          requestHash: hash,
          mailboxes: { create: mailboxAddresses(input).map((address) => ({ address })) },
        });
        await auditLogRepository.append(tx, {
          orderId: created.id,
          fromStatus: null,
          toStatus: "PENDING",
          actorType: "USER",
          actorId: user.id,
          reason: "Order created",
        });
        return created;
      });
      return { order, replayed: false };
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const winner = await orderRepository.findByIdempotencyKey(prisma, user.id, idempotencyKey);
      if (!winner) throw err;
      return replayOrConflict(winner, hash);
    }
  },

  /** Customers only see their own orders; a foreign id is reported as not found. */
  async getOrderDetail(user: SessionUser, rawId: unknown) {
    const id = uuidSchema.safeParse(rawId);
    if (!id.success) throw notFound("Order");
    const order = await orderRepository.findDetail(prisma, id.data);
    if (!order || (user.role !== "ADMIN" && order.customerId !== user.id)) throw notFound("Order");
    return order;
  },

  async listOrders(user: SessionUser, rawQuery: unknown) {
    const query = listOrdersQuerySchema.parse(rawQuery);
    const { items, total } = await orderRepository.list(
      prisma,
      {
        customerId: user.role === "ADMIN" ? undefined : user.id,
        status: query.status,
        provider: query.provider,
      },
      query.page,
      query.pageSize,
    );
    return {
      items,
      total,
      page: query.page,
      pageSize: query.pageSize,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      filters: { status: query.status, provider: query.provider },
    };
  },

  /** Admin retry: FAILED -> PENDING. Only mailboxes that failed are provisioned again. */
  async retryOrder(user: SessionUser, rawId: unknown): Promise<Order> {
    if (user.role !== "ADMIN") throw forbidden("Only admins can retry orders");
    const id = uuidSchema.safeParse(rawId);
    if (!id.success) throw notFound("Order");

    return prisma.$transaction(async (tx) => {
      const order = await orderRepository.findById(tx, id.data);
      if (!order) throw notFound("Order");
      await transitionOrder(tx, {
        orderId: order.id,
        from: order.status,
        to: "PENDING",
        actor: "ADMIN",
        actorId: user.id,
        reason: `Retried by ${user.email}`,
        data: { lockedBy: null, lockedAt: null, lastError: null },
      });
      await mailboxRepository.resetFailed(tx, order.id);
      return (await orderRepository.findById(tx, order.id))!;
    });
  },
};
