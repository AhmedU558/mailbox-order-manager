import { describe, expect, it } from "vitest";
import { AppError } from "@/domain/errors";
import {
  ORDER_STATUSES,
  allowedTransitions,
  assertTransition,
  canTransition,
  isTerminal,
  type OrderStatus,
  type TransitionActor,
} from "@/domain/orderStateMachine";

const ACTORS: TransitionActor[] = ["WORKER", "ADMIN", "SYSTEM"];

// The complete set of legal moves. Anything not listed here must be rejected.
const LEGAL: Array<[OrderStatus, OrderStatus, TransitionActor]> = [
  ["PENDING", "PROVISIONING", "WORKER"],
  ["PROVISIONING", "ACTIVE", "WORKER"],
  ["PROVISIONING", "FAILED", "WORKER"],
  ["PROVISIONING", "FAILED", "SYSTEM"],
  ["FAILED", "PENDING", "ADMIN"],
];

describe("order state machine", () => {
  it.each(LEGAL)("allows %s -> %s by %s", (from, to, actor) => {
    expect(canTransition(from, to, actor)).toBe(true);
    expect(() => assertTransition(from, to, actor)).not.toThrow();
  });

  it("rejects every other (from, to, actor) combination", () => {
    const isLegal = (f: string, t: string, a: string) => LEGAL.some(([lf, lt, la]) => lf === f && lt === t && la === a);
    let checked = 0;
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        for (const actor of ACTORS) {
          if (isLegal(from, to, actor)) continue;
          expect(canTransition(from, to, actor), `${from}->${to} by ${actor}`).toBe(false);
          checked++;
        }
      }
    }
    expect(checked).toBe(4 * 4 * 3 - LEGAL.length);
  });

  it.each<[OrderStatus, OrderStatus, TransitionActor]>([
    ["PENDING", "ACTIVE", "WORKER"], // cannot skip PROVISIONING
    ["ACTIVE", "PENDING", "ADMIN"], // ACTIVE is terminal
    ["PROVISIONING", "PENDING", "ADMIN"], // retry only from FAILED
    ["FAILED", "PENDING", "WORKER"], // only an admin may retry
    ["PENDING", "FAILED", "SYSTEM"],
  ])("throws INVALID_TRANSITION for %s -> %s by %s", (from, to, actor) => {
    try {
      assertTransition(from, to, actor);
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe("INVALID_TRANSITION");
      expect((err as AppError).httpStatus).toBe(409);
      expect((err as AppError).details).toMatchObject({ from, to, allowed: allowedTransitions(from) });
    }
  });

  it("treats ACTIVE as the only terminal state", () => {
    expect(ORDER_STATUSES.filter(isTerminal)).toEqual(["ACTIVE"]);
  });
});
