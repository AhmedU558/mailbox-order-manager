import Link from "next/link";
import { notFound } from "next/navigation";
import { AutoRefresh } from "@/components/AutoRefresh";
import { RetryButton } from "@/components/RetryButton";
import { StatusBadge, formatDate, providerLabel } from "@/components/StatusBadge";
import { AppError } from "@/domain/errors";
import { isInFlight } from "@/domain/orderStateMachine";
import { requirePageUser } from "@/server/auth/pageGuards";
import { orderService } from "@/services/orderService";

async function loadOrder(user: Awaited<ReturnType<typeof requirePageUser>>, id: string) {
  try {
    return await orderService.getOrderDetail(user, id);
  } catch (err) {
    if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
    throw err;
  }
}

export default async function OrderDetailPage({ params }: PageProps<"/orders/[id]">) {
  const user = await requirePageUser();
  const { id } = await params;
  const order = await loadOrder(user, id);
  const active = order.mailboxes.filter((m) => m.status === "ACTIVE").length;

  return (
    <div className="space-y-8">
      <div>
        <Link href={user.role === "ADMIN" ? "/admin/orders" : "/orders"} className="text-sm text-slate-500 hover:underline">
          ← Back to orders
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{order.domain}</h1>
          <StatusBadge status={order.status} />
          {user.role === "ADMIN" && order.status === "FAILED" && <RetryButton orderId={order.id} />}
          <AutoRefresh active={isInFlight(order.status)} />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-8 gap-y-2 text-sm sm:grid-cols-4">
          <div><dt className="text-slate-500">Provider</dt><dd>{providerLabel(order.provider)}</dd></div>
          <div><dt className="text-slate-500">Mailboxes</dt><dd>{active} / {order.mailboxCount} active</dd></div>
          <div><dt className="text-slate-500">Attempts</dt><dd>{order.attempts}</dd></div>
          <div><dt className="text-slate-500">Customer</dt><dd>{order.customer.email}</dd></div>
          <div className="col-span-2"><dt className="text-slate-500">Order id</dt><dd className="font-mono text-xs">{order.id}</dd></div>
          <div className="col-span-2"><dt className="text-slate-500">Created</dt><dd>{formatDate(order.createdAt)}</dd></div>
        </dl>
        {order.lastError && (
          <p className="mt-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{order.lastError}</p>
        )}
      </div>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Mailboxes</h2>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Address</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Provider id / error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {order.mailboxes.map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-2 font-mono text-xs">{m.address}</td>
                  <td className="px-4 py-2"><StatusBadge status={m.status} /></td>
                  <td className="px-4 py-2 text-xs">
                    {m.error ? <span className="text-rose-700">{m.error}</span> : <span className="font-mono text-slate-500">{m.externalId ?? "—"}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">Audit log</h2>
        <ol className="space-y-2">
          {order.auditLogs.map((log) => (
            <li key={log.id} className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm">
              <span className="w-56 shrink-0 text-xs text-slate-500">{formatDate(log.createdAt)}</span>
              {log.fromStatus ? <StatusBadge status={log.fromStatus} /> : <span className="text-xs text-slate-400">created</span>}
              <span className="text-slate-400">→</span>
              <StatusBadge status={log.toStatus} />
              <span className="text-xs uppercase text-slate-500">{log.actorType.toLowerCase()}</span>
              {log.reason && <span className="text-slate-700">{log.reason}</span>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
