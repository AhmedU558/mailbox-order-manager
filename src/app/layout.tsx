import type { Metadata } from "next";
import { Suspense } from "react";
import { Header } from "@/components/Header";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mailbox Order Manager",
  description: "Internal tool for ordering pre-warmed Google and Microsoft mailboxes",
};

// Every screen is per-user (reads the session cookie), so the static shell is just the
// chrome below; Header and page content stream in behind Suspense boundaries.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<div className="h-[53px] border-b border-slate-200 bg-white" />}>
          <Header />
        </Suspense>
        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
          <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>{children}</Suspense>
        </main>
      </body>
    </html>
  );
}
