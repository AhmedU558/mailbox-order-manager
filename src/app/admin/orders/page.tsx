import Link from "next/link";
import { Pagination } from "@/components/Pagination";
import { RetryButton } from "@/components/RetryButton";
import { StatusBadge, formatDate, providerLabel } from "@/components/StatusBadge";
import { ORDER_STATUSES } from "@/domain/orderStateMachine";
import { PROVIDERS } from "@/domain/schemas";
import { requirePageUser } from "@/server/auth/pageGuards";
import { orderService } from "@/services/orderService";
import { AutoRefresh } from "@/components/AutoRefresh";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminOrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  const user = await requirePageUser("ADMIN");
  const sp = await searchParams;
  const query = { status: one(sp.status), provider: one(sp.provider), page: one(sp.page) };
  const result = await orderService.listOrders(user, query);
  const select = "rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm";
  const anyInFlight = result.items.some((o) => o.status === "PENDING" || o.status === "PROVISIONING");

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">All orders</h1>
        <AutoRefresh active={anyInFlight} intervalMs={3000} />
      </div>

      <form method="get" className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-slate-500">Status</span>
          <select name="status" defaultValue={result.filters.status ?? ""} className={select}>
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-slate-500">Provider</span>
          <select name="provider" defaultValue={result.filters.provider ?? ""} className={select}>
            <option value="">All</option>
            {PROVIDERS.map((p) => <option key={p} value={p}>{providerLabel(p)}</option>)}
          </select>
        </label>
        <button className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">Filter</button>
        <Link href="/admin/orders" className="px-2 py-1.5 text-sm text-slate-500 hover:underline">Reset</Link>
      </form>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Domain</th>
              <th className="px-4 py-2 font-medium">Customer</th>
              <th className="px-4 py-2 font-medium">Provider</th>
              <th className="px-4 py-2 font-medium">Mailboxes</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Attempts</th>
              <th className="px-4 py-2 font-medium">Created</th>
              <th className="px-4 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {result.items.length === 0 && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">No orders match these filters.</td></tr>
            )}
            {result.items.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <td className="px-4 py-2">
                  <Link className="font-medium underline-offset-2 hover:underline" href={`/orders/${o.id}`}>{o.domain}</Link>
                </td>
                <td className="px-4 py-2 text-slate-600">{o.customer.email}</td>
                <td className="px-4 py-2">{providerLabel(o.provider)}</td>
                <td className="px-4 py-2">{o.mailboxCount}</td>
                <td className="px-4 py-2"><StatusBadge status={o.status} /></td>
                <td className="px-4 py-2">{o.attempts}</td>
                <td className="px-4 py-2 text-slate-500">{formatDate(o.createdAt)}</td>
                <td className="px-4 py-2 text-right">
                  {o.status === "FAILED" && <RetryButton orderId={o.id} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination
        basePath="/admin/orders"
        page={result.page}
        totalPages={result.totalPages}
        total={result.total}
        params={{ status: result.filters.status, provider: result.filters.provider }}
      />
    </div>
  );
}
