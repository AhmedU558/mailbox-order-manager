import { NextResponse } from "next/server";
import { authService } from "@/services/authService";
import { setSessionCookie } from "@/server/auth/session";
import { readJson, withErrorHandling } from "@/server/http";

export const POST = withErrorHandling(async (request: Request) => {
  const user = await authService.login(await readJson(request));
  await setSessionCookie(user);
  return NextResponse.json({ user });
});
