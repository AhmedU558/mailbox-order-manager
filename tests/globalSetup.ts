import { execSync } from "node:child_process";

/** Applies migrations to the test database before any integration test runs. */
export default function setup() {
  const url = process.env.DATABASE_URL ?? "";
  if (!url.includes("mailbox_test")) {
    // Unit-only runs (npm run test:unit) need no database.
    return;
  }
  execSync("npx prisma migrate deploy", { stdio: "inherit", env: process.env });
}
