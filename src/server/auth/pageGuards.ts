import { redirect } from "next/navigation";
import { getSessionUser, type Role, type SessionUser } from "./session";

/** For server components: redirects instead of throwing. */
export async function requirePageUser(role?: Role): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (role && user.role !== role) redirect("/");
  return user;
}
