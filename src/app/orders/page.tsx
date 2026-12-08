import Link from "next/link";
import { redirect } from "next/navigation";
import { Pagination } from "@/components/Pagination";
import { StatusBadge, formatDate, providerLabel } from "@/components/StatusBadge";
import { requirePageUser } from "@/server/auth/pageGuards";
import { orderService } from "@/services/orderService";

export default async function MyOrdersPage({ searchParams }: PageProps<"/orders">) {
  const user = await requirePageUser();
  if (user.role === "ADMIN") redirect("/admin/orders");
  const sp = await searchParams;
  const result = await orderService.listOrders(user, { page: sp.page });

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">My orders</h1>
        <Link href="/orders/new" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-700">
          New order
        </Link>
      </div>
      {result.items.length === 0 ? (
        <p className="rounded-md border border-dashed border-slate-300 bg-white p-8 text-center text-slate-500">
          No orders yet. <Link className="underline" href="/orders/new">Create your first order</Link>.
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Domain</th>
                <th className="px-4 py-2 font-medium">Provider</th>
                <th className="px-4 py-2 font-medium">Mailboxes</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {result.items.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2">
                    <Link className="font-medium underline-offset-2 hover:underline" href={`/orders/${o.id}`}>
                      {o.domain}
                    </Link>
                  </td>
                  <td className="px-4 py-2">{providerLabel(o.provider)}</td>
                  <td className="px-4 py-2">{o.mailboxCount}</td>
                  <td className="px-4 py-2"><StatusBadge status={o.status} /></td>
                  <td className="px-4 py-2 text-slate-500">{formatDate(o.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.total > 0 && (
        <Pagination basePath="/orders" page={result.page} totalPages={result.totalPages} total={result.total} params={{}} />
      )}
    </div>
  );
}
