import Link from "next/link";
import { getSessionUser } from "@/server/auth/session";
import { LogoutButton } from "./LogoutButton";

export async function Header() {
  const user = await getSessionUser();
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
        <Link href="/" className="font-semibold tracking-tight">
          Mailbox Order Manager
        </Link>
        {user && (
          <nav className="flex items-center gap-4 text-sm">
            {user.role === "ADMIN" ? (
              <Link href="/admin/orders" className="text-slate-600 hover:text-slate-900">
                All orders
              </Link>
            ) : (
              <>
                <Link href="/orders" className="text-slate-600 hover:text-slate-900">
                  My orders
                </Link>
                <Link href="/orders/new" className="text-slate-600 hover:text-slate-900">
                  New order
                </Link>
              </>
            )}
            <span className="text-slate-400">|</span>
            <span className="text-slate-600">
              {user.email} <span className="text-xs uppercase text-slate-400">({user.role.toLowerCase()})</span>
            </span>
            <LogoutButton />
          </nav>
        )}
      </div>
    </header>
  );
}
