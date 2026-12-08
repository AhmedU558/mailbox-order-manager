import { NextResponse, type NextRequest } from "next/server";
import { orderService } from "@/services/orderService";
import { requireUser } from "@/server/auth/session";
import { withErrorHandling } from "@/server/http";

export const GET = withErrorHandling(async (_request: NextRequest, ctx: RouteContext<"/api/orders/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json({ order: await orderService.getOrderDetail(user, id) });
});
