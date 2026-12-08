import { NextResponse, type NextRequest } from "next/server";
import { orderService } from "@/services/orderService";
import { requireUser } from "@/server/auth/session";
import { withErrorHandling } from "@/server/http";

/** POST /api/orders/:id/retry  (admin only): FAILED -> PENDING. */
export const POST = withErrorHandling(async (_request: NextRequest, ctx: RouteContext<"/api/orders/[id]/retry">) => {
  const user = await requireUser("ADMIN");
  const { id } = await ctx.params;
  return NextResponse.json({ order: await orderService.retryOrder(user, id) });
});
