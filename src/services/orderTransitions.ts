import type { ActorType, OrderStatus, Prisma } from "@prisma/client";
import { AppError } from "@/domain/errors";
import { assertTransition, type TransitionActor } from "@/domain/orderStateMachine";
import { auditLogRepository } from "@/repositories/auditLogRepository";
import { orderRepository } from "@/repositories/orderRepository";

export interface TransitionCommand {
  orderId: string;
  from: OrderStatus;
  to: OrderStatus;
  actor: TransitionActor;
  actorId?: string | null;
  reason?: string | null;
  /** Fencing token: only apply if the order is still leased by this worker. */
  lockedBy?: string;
  data?: Prisma.OrderUpdateManyMutationInput;
}

const ACTOR_TYPE: Record<TransitionActor, ActorType> = { ADMIN: "USER", WORKER: "WORKER", SYSTEM: "SYSTEM" };

/**
 * The only way an order's status changes. In one transaction it:
 *  1. validates the move against the state machine,
 *  2. applies it with compare-and-set on the current status (and lease owner),
 *  3. writes the audit log row.
 * If another actor changed the order first, nothing is written and
 * CONCURRENT_MODIFICATION is thrown.
 */
export async function transitionOrder(tx: Prisma.TransactionClient, cmd: TransitionCommand): Promise<void> {
  assertTransition(cmd.from, cmd.to, cmd.actor);

  const changed = await orderRepository.compareAndSetStatus(tx, {
    id: cmd.orderId,
    from: cmd.from,
    to: cmd.to,
    lockedBy: cmd.lockedBy,
    data: cmd.data,
  });
  if (changed === 0) {
    throw new AppError("CONCURRENT_MODIFICATION", "Order was changed by someone else; reload and try again", {
      orderId: cmd.orderId,
      expectedStatus: cmd.from,
    });
  }

  await auditLogRepository.append(tx, {
    orderId: cmd.orderId,
    fromStatus: cmd.from,
    toStatus: cmd.to,
    actorType: ACTOR_TYPE[cmd.actor],
    actorId: cmd.actorId ?? null,
    reason: cmd.reason ?? null,
  });
}
