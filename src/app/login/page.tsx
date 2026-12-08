import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth/session";
import { LoginForm } from "./LoginForm";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  return (
    <div className="mx-auto mt-12 max-w-sm">
      <h1 className="mb-6 text-2xl font-semibold">Sign in</h1>
      <LoginForm />
      <div className="mt-6 rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <p className="mb-1 font-medium text-slate-800">Seeded demo users</p>
        <p>admin@example.com / admin123</p>
        <p>alice@example.com / customer123</p>
        <p>bob@example.com / customer123</p>
      </div>
    </div>
  );
}
