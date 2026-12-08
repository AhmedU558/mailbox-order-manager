import { prisma } from "@/server/db";
import type { SessionUser } from "@/server/auth/session";

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "order_audit_logs", "mailboxes", "orders", "users" RESTART IDENTITY CASCADE',
  );
}

export async function createUser(role: "CUSTOMER" | "ADMIN", email: string): Promise<SessionUser> {
  const user = await prisma.user.create({
    data: { email, name: email.split("@")[0], role, passwordHash: "not-used-in-tests" },
  });
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

export { prisma };
