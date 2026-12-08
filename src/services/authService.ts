import bcrypt from "bcryptjs";
import { AppError } from "@/domain/errors";
import { loginSchema } from "@/domain/schemas";
import { userRepository } from "@/repositories/userRepository";
import type { SessionUser } from "@/server/auth/session";
import { prisma } from "@/server/db";

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.qd8eA4sYzQ9Y7S0tYbI5n3nH0QXy";

export const authService = {
  async login(rawInput: unknown): Promise<SessionUser> {
    const { email, password } = loginSchema.parse(rawInput);
    const user = await userRepository.findByEmail(prisma, email);
    const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new AppError("UNAUTHENTICATED", "Invalid email or password");
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  },
};
