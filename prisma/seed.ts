import bcrypt from "bcryptjs";
import { PrismaClient, type Role } from "@prisma/client";

const prisma = new PrismaClient();

// Demo credentials, documented in README.md. Not for production use.
const USERS: { email: string; name: string; password: string; role: Role }[] = [
  { email: "admin@example.com", name: "Ada Admin", password: "admin123", role: "ADMIN" },
  { email: "alice@example.com", name: "Alice Customer", password: "customer123", role: "CUSTOMER" },
  { email: "bob@example.com", name: "Bob Customer", password: "customer123", role: "CUSTOMER" },
];

async function main() {
  for (const u of USERS) {
    const passwordHash = await bcrypt.hash(u.password, 10);
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, passwordHash },
      create: { email: u.email, name: u.name, role: u.role, passwordHash },
    });
  }
  console.log(`Seeded ${USERS.length} users: ${USERS.map((u) => `${u.email} (${u.role})`).join(", ")}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
