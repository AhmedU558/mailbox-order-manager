import { AppError } from "./errors";

/**
 * Order lifecycle as an explicit, table-driven state machine.
 *
 *   PENDING ──► PROVISIONING ──► ACTIVE
 *                    │
 *                    ▼
 *                 FAILED ──(admin retry)──► PENDING
 *
 * Kept free of Prisma/Next imports so it is pure and unit-testable; the string
 * literals match the Prisma `OrderStatus` enum.
 */
export const ORDER_STATUSES = ["PENDING", "PROVISIONING", "ACTIVE", "FAILED"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Who is allowed to trigger a transition. */
export type TransitionActor = "WORKER" | "ADMIN" | "SYSTEM";

interface TransitionRule {
  to: OrderStatus;
  allowedActors: readonly TransitionActor[];
}

const TRANSITIONS: Record<OrderStatus, readonly TransitionRule[]> = {
  PENDING: [{ to: "PROVISIONING", allowedActors: ["WORKER"] }],
  PROVISIONING: [
    { to: "ACTIVE", allowedActors: ["WORKER"] },
    // SYSTEM: the lease reaper fails orders whose worker died mid-provisioning.
    { to: "FAILED", allowedActors: ["WORKER", "SYSTEM"] },
  ],
  ACTIVE: [],
  FAILED: [{ to: "PENDING", allowedActors: ["ADMIN"] }],
};

export function allowedTransitions(from: OrderStatus): OrderStatus[] {
  return TRANSITIONS[from].map((r) => r.to);
}

export function canTransition(from: OrderStatus, to: OrderStatus, actor: TransitionActor): boolean {
  return TRANSITIONS[from].some((r) => r.to === to && r.allowedActors.includes(actor));
}

/** Throws INVALID_TRANSITION unless `actor` may move an order from `from` to `to`. */
export function assertTransition(from: OrderStatus, to: OrderStatus, actor: TransitionActor): void {
  if (!canTransition(from, to, actor)) {
    throw new AppError("INVALID_TRANSITION", `Cannot move order from ${from} to ${to} (actor: ${actor})`, {
      from,
      to,
      actor,
      allowed: allowedTransitions(from),
    });
  }
}

export function isTerminal(status: OrderStatus): boolean {
  return TRANSITIONS[status].length === 0;
}

export function isInFlight(status: OrderStatus): boolean {
  return status === "PENDING" || status === "PROVISIONING";
}
