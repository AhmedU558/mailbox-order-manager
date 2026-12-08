import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/server/auth/session";
import { withErrorHandling } from "@/server/http";

export const POST = withErrorHandling(async () => {
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
});
