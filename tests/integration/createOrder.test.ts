import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import { orderService } from "@/services/orderService";
import { createUser, prisma, resetDatabase } from "./helpers";
import type { SessionUser } from "@/server/auth/session";

let alice: SessionUser;
let bob: SessionUser;
let admin: SessionUser;

beforeEach(async () => {
  await resetDatabase();
  alice = await createUser("CUSTOMER", "alice@test.local");
  bob = await createUser("CUSTOMER", "bob@test.local");
  admin = await createUser("ADMIN", "admin@test.local");
});
afterAll(() => prisma.$disconnect());

const input = { domain: "Acme.io", provider: "google", mailboxCount: 3 };

describe("orderService.createOrder (integration, real Postgres)", () => {
  it("creates a PENDING order with its mailboxes and a creation audit entry", async () => {
    const { order, replayed } = await orderService.createOrder(alice, input, randomUUID());

    expect(replayed).toBe(false);
    expect(order).toMatchObject({ status: "PENDING", domain: "acme.io", provider: "GOOGLE", mailboxCount: 3 });

    const detail = await orderService.getOrderDetail(alice, order.id);
    expect(detail.mailboxes.map((m) => m.address)).toEqual([
      "mailbox01@acme.io",
      "mailbox02@acme.io",
      "mailbox03@acme.io",
    ]);
    expect(detail.mailboxes.every((m) => m.status === "PENDING")).toBe(true);
    expect(detail.auditLogs).toHaveLength(1);
    expect(detail.auditLogs[0]).toMatchObject({ fromStatus: null, toStatus: "PENDING", actorType: "USER", actorId: alice.id });
  });

  it("is idempotent: replaying the same key returns the same order", async () => {
    const key = randomUUID();
    const first = await orderService.createOrder(alice, input, key);
    const second = await orderService.createOrder(alice, input, key);

    expect(second.replayed).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.mailbox.count()).toBe(3);
  });

  it("is idempotent under concurrency: 10 parallel requests with one key create one order", async () => {
    const key = randomUUID();
    const results = await Promise.all(Array.from({ length: 10 }, () => orderService.createOrder(alice, input, key)));

    expect(new Set(results.map((r) => r.order.id)).size).toBe(1);
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(await prisma.order.count()).toBe(1);
    expect(await prisma.orderAuditLog.count()).toBe(1);
  });

  it("rejects reusing a key with a different payload", async () => {
    const key = randomUUID();
    await orderService.createOrder(alice, input, key);
    await expect(orderService.createOrder(alice, { ...input, mailboxCount: 4 }, key)).rejects.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
    });
  });

  it("scopes keys per customer", async () => {
    const key = randomUUID();
    const a = await orderService.createOrder(alice, input, key);
    const b = await orderService.createOrder(bob, input, key);
    expect(a.order.id).not.toBe(b.order.id);
  });

  it("validates input and requires a key", async () => {
    await expect(orderService.createOrder(alice, { ...input, mailboxCount: 51 }, randomUUID())).rejects.toThrow();
    await expect(orderService.createOrder(alice, input, undefined)).rejects.toThrow();
    expect(await prisma.order.count()).toBe(0);
  });

  it("only lets customers create orders, and hides other customers' orders", async () => {
    await expect(orderService.createOrder(admin, input, randomUUID())).rejects.toBeInstanceOf(AppError);
    const { order } = await orderService.createOrder(alice, input, randomUUID());
    await expect(orderService.getOrderDetail(bob, order.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(orderService.getOrderDetail(admin, order.id)).resolves.toMatchObject({ id: order.id });
  });
});
