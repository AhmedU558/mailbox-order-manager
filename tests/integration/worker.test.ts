import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createProviderRegistry } from "@/providers/registry";
import type { CreateMailboxRequest, MailboxProvider } from "@/providers/types";
import { ProviderError } from "@/providers/types";
import type { ProviderName } from "@/domain/schemas";
import { orderService } from "@/services/orderService";
import { ProvisioningService } from "@/services/provisioningService";
import { createUser, prisma, resetDatabase } from "./helpers";
import type { SessionUser } from "@/server/auth/session";

/** Records every call; fails addresses listed in `failFor`. */
class RecordingProvider implements MailboxProvider {
  calls: CreateMailboxRequest[] = [];
  failFor = new Set<string>();
  constructor(readonly name: ProviderName) {}
  async createMailbox(req: CreateMailboxRequest) {
    this.calls.push(req);
    await new Promise((r) => setTimeout(r, 5));
    if (this.failFor.has(req.address)) throw new ProviderError(this.name, "simulated outage");
    return { externalId: `ext-${req.idempotencyKey}` };
  }
}

let alice: SessionUser;
let admin: SessionUser;
let google: RecordingProvider;
let microsoft: RecordingProvider;

const worker = (workerId: string, leaseMs = 60_000) =>
  new ProvisioningService({ db: prisma, providers: createProviderRegistry([google, microsoft]), workerId, leaseMs });

beforeEach(async () => {
  await resetDatabase();
  alice = await createUser("CUSTOMER", "alice@test.local");
  admin = await createUser("ADMIN", "admin@test.local");
  google = new RecordingProvider("GOOGLE");
  microsoft = new RecordingProvider("MICROSOFT");
});
afterAll(() => prisma.$disconnect());

async function drain(service: ProvisioningService) {
  while (await service.runOnce()) {
    /* keep going until no PENDING order is left */
  }
}

describe("provisioning worker (integration, real Postgres)", () => {
  it("never processes an order twice when several workers run at once", async () => {
    for (let i = 0; i < 12; i++) {
      await orderService.createOrder(
        alice,
        { domain: `d${i}.example.com`, provider: i % 2 ? "google" : "microsoft", mailboxCount: 2 },
        randomUUID(),
      );
    }

    await Promise.all([drain(worker("w1")), drain(worker("w2")), drain(worker("w3")), drain(worker("w4"))]);

    const orders = await prisma.order.findMany({ include: { auditLogs: true } });
    expect(orders.every((o) => o.status === "ACTIVE" && o.attempts === 1 && o.lockedBy === null)).toBe(true);
    for (const o of orders) {
      expect(o.auditLogs.filter((l) => l.toStatus === "PROVISIONING")).toHaveLength(1);
      expect(o.auditLogs.filter((l) => l.toStatus === "ACTIVE")).toHaveLength(1);
    }
    // 12 orders x 2 mailboxes, each provider call made exactly once
    const keys = [...google.calls, ...microsoft.calls].map((c) => c.idempotencyKey);
    expect(keys).toHaveLength(24);
    expect(new Set(keys).size).toBe(24);
  });

  it("marks the order FAILED on provider errors and, after an admin retry, only re-provisions failed mailboxes", async () => {
    const { order } = await orderService.createOrder(
      alice,
      { domain: "acme.io", provider: "google", mailboxCount: 3 },
      randomUUID(),
    );
    google.failFor.add("mailbox02@acme.io");

    await drain(worker("w1"));
    let detail = await orderService.getOrderDetail(admin, order.id);
    expect(detail.status).toBe("FAILED");
    expect(detail.lastError).toContain("mailbox02@acme.io");
    expect(detail.mailboxes.map((m) => m.status)).toEqual(["ACTIVE", "FAILED", "ACTIVE"]);

    // retry is admin-only and only valid from FAILED
    await expect(orderService.retryOrder(alice, order.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await orderService.retryOrder(admin, order.id);
    await expect(orderService.retryOrder(admin, order.id)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });

    google.failFor.clear();
    google.calls = [];
    await drain(worker("w2"));

    detail = await orderService.getOrderDetail(admin, order.id);
    expect(detail.status).toBe("ACTIVE");
    expect(detail.attempts).toBe(2);
    expect(google.calls.map((c) => c.address)).toEqual(["mailbox02@acme.io"]);
    expect(detail.auditLogs.map((l) => `${l.fromStatus ?? "-"}>${l.toStatus}:${l.actorType}`)).toEqual([
      "->PENDING:USER",
      "PENDING>PROVISIONING:WORKER",
      "PROVISIONING>FAILED:WORKER",
      "FAILED>PENDING:USER",
      "PENDING>PROVISIONING:WORKER",
      "PROVISIONING>ACTIVE:WORKER",
    ]);
  });

  it("reaps an abandoned PROVISIONING order and fences the stale worker out", async () => {
    const { order } = await orderService.createOrder(
      alice,
      { domain: "acme.io", provider: "microsoft", mailboxCount: 1 },
      randomUUID(),
    );
    const crashed = worker("crashed", 1_000);
    const claimed = await crashed.claimNext(); // claims, then "crashes" before provisioning
    expect(claimed?.id).toBe(order.id);

    const reaper = worker("reaper", 1_000);
    expect(await reaper.reapExpiredLeases(new Date(Date.now() + 5_000))).toBe(1);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("FAILED");

    // The stale worker wakes up: it must not overwrite the reaped order.
    expect(await crashed.provision(claimed!)).toBe("LEASE_LOST");
    const after = await orderService.getOrderDetail(admin, order.id);
    expect(after.status).toBe("FAILED");
    expect(after.auditLogs.at(-1)).toMatchObject({ toStatus: "FAILED", actorType: "SYSTEM" });
  });
});
