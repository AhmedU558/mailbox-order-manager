import type { Order, PrismaClient } from "@prisma/client";
import { AppError } from "@/domain/errors";
import { forEachWithConcurrency } from "@/lib/concurrency";
import { mailboxRepository } from "@/repositories/mailboxRepository";
import { orderRepository } from "@/repositories/orderRepository";
import type { ProviderRegistry } from "@/providers/types";
import { transitionOrder } from "./orderTransitions";

export interface ProvisioningDeps {
  db: PrismaClient;
  providers: ProviderRegistry;
  workerId: string;
  /** A PROVISIONING order whose lease is older than this is considered abandoned. */
  leaseMs: number;
  /** Parallel provider calls per order. */
  mailboxConcurrency?: number;
  log?: (msg: string) => void;
}

export type ProvisionOutcome = "ACTIVE" | "FAILED" | "LEASE_LOST";

const isConflict = (err: unknown) => err instanceof AppError && err.code === "CONCURRENT_MODIFICATION";

/**
 * Worker-side use cases. Safety comes from the database, not from the process:
 *  - claim: SELECT ... FOR UPDATE SKIP LOCKED + PENDING->PROVISIONING in one transaction,
 *    so two workers can never claim the same order;
 *  - finish: compare-and-set on status AND lockedBy (fencing), so a worker whose lease was
 *    reaped cannot overwrite the result of whoever owns the order now;
 *  - provider calls use the mailbox id as idempotency key, so a re-run never double-creates.
 */
export class ProvisioningService {
  private readonly log: (msg: string) => void;

  constructor(private readonly deps: ProvisioningDeps) {
    this.log = deps.log ?? (() => {});
  }

  async claimNext(): Promise<Order | null> {
    const { db, workerId } = this.deps;
    return db.$transaction(async (tx) => {
      const id = await orderRepository.lockNextPending(tx);
      if (!id) return null;
      await transitionOrder(tx, {
        orderId: id,
        from: "PENDING",
        to: "PROVISIONING",
        actor: "WORKER",
        actorId: workerId,
        reason: "Claimed by worker",
        data: { lockedBy: workerId, lockedAt: new Date(), attempts: { increment: 1 } },
      });
      return tx.order.findUniqueOrThrow({ where: { id } });
    });
  }

  async provision(order: Order): Promise<ProvisionOutcome> {
    const { db, providers, workerId } = this.deps;
    const provider = providers.get(order.provider);
    const mailboxes = await mailboxRepository.listNotActive(db, order.id);
    const failures: string[] = [];
    let leaseLost = false;

    await forEachWithConcurrency(mailboxes, this.deps.mailboxConcurrency ?? 5, async (mailbox) => {
      if (leaseLost) return;
      try {
        const result = await provider.createMailbox({
          domain: order.domain,
          address: mailbox.address,
          idempotencyKey: mailbox.id,
        });
        await mailboxRepository.markActive(db, mailbox.id, result.externalId);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        failures.push(`${mailbox.address}: ${message}`);
        await mailboxRepository.markFailed(db, mailbox.id, message);
      }
      if (!(await orderRepository.heartbeat(db, order.id, workerId))) leaseLost = true;
    });

    if (leaseLost) {
      this.log(`order ${order.id}: lease lost, leaving result to the current owner`);
      return "LEASE_LOST";
    }

    const succeeded = failures.length === 0;
    const to = succeeded ? "ACTIVE" : "FAILED";
    const reason = succeeded
      ? `All ${order.mailboxCount} mailboxes provisioned`
      : `${failures.length} of ${mailboxes.length} mailboxes failed: ${failures.slice(0, 3).join("; ")}${failures.length > 3 ? "; ..." : ""}`;

    try {
      await db.$transaction((tx) =>
        transitionOrder(tx, {
          orderId: order.id,
          from: "PROVISIONING",
          to,
          actor: "WORKER",
          actorId: workerId,
          reason,
          lockedBy: workerId,
          data: { lockedBy: null, lockedAt: null, lastError: succeeded ? null : reason },
        }),
      );
    } catch (err) {
      if (isConflict(err)) {
        this.log(`order ${order.id}: lease was taken over before finishing`);
        return "LEASE_LOST";
      }
      throw err;
    }
    return to;
  }

  /** Fails PROVISIONING orders whose worker stopped heartbeating (crash, kill -9, deploy). */
  async reapExpiredLeases(now = new Date()): Promise<number> {
    const { db, leaseMs } = this.deps;
    const expired = await orderRepository.findExpiredLeases(db, new Date(now.getTime() - leaseMs));
    let reaped = 0;
    for (const { id, lockedBy } of expired) {
      try {
        await db.$transaction((tx) =>
          transitionOrder(tx, {
            orderId: id,
            from: "PROVISIONING",
            to: "FAILED",
            actor: "SYSTEM",
            reason: `Worker lease expired (worker ${lockedBy ?? "unknown"} stopped responding)`,
            lockedBy: lockedBy ?? undefined,
            data: { lockedBy: null, lockedAt: null, lastError: "Worker lease expired" },
          }),
        );
        reaped++;
      } catch (err) {
        if (!isConflict(err)) throw err;
      }
    }
    return reaped;
  }

  /** One worker tick. Returns true if an order was processed. */
  async runOnce(): Promise<boolean> {
    const reaped = await this.reapExpiredLeases();
    if (reaped) this.log(`reaped ${reaped} order(s) with expired leases`);
    const order = await this.claimNext();
    if (!order) return false;
    this.log(`order ${order.id}: claimed (${order.provider}, ${order.mailboxCount} mailboxes, attempt ${order.attempts})`);
    const outcome = await this.provision(order);
    this.log(`order ${order.id}: ${outcome}`);
    return true;
  }
}
