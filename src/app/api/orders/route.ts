import { NextResponse, type NextRequest } from "next/server";
import { orderService } from "@/services/orderService";
import { requireUser } from "@/server/auth/session";
import { readJson, withErrorHandling } from "@/server/http";

/** GET /api/orders?status=&provider=&page=&pageSize= (customers: own orders, admins: all). */
export const GET = withErrorHandling(async (request: NextRequest) => {
  const user = await requireUser();
  const result = await orderService.listOrders(user, Object.fromEntries(request.nextUrl.searchParams));
  return NextResponse.json(result);
});

/** POST /api/orders  (header: Idempotency-Key). 201 when created, 200 when replayed. */
export const POST = withErrorHandling(async (request: NextRequest) => {
  const user = await requireUser();
  const { order, replayed } = await orderService.createOrder(
    user,
    await readJson(request),
    request.headers.get("idempotency-key") ?? undefined,
  );
  return NextResponse.json(
    { order },
    { status: replayed ? 200 : 201, headers: { "Idempotent-Replayed": String(replayed) } },
  );
});
