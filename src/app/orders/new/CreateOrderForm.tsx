"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/apiClient";

const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 focus:border-slate-500 focus:outline-none";

interface FieldError {
  path: string;
  message: string;
}

export function CreateOrderForm() {
  const router = useRouter();
  // One key per order attempt: double clicks and retries after a network error reuse it,
  // so the server creates at most one order. It is replaced only after a confirmed
  // success. Next 16 keeps this component's state alive across client navigations, so
  // without the rotation the next order would replay the previous one.
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  return (
    <form
      className="space-y-5 rounded-lg border border-slate-200 bg-white p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const formEl = e.currentTarget;
        const form = new FormData(formEl);
        setBusy(true);
        setError(null);
        setFieldErrors({});
        try {
          const { order } = await apiFetch<{ order: { id: string } }>("/api/orders", {
            method: "POST",
            headers: { "Idempotency-Key": idempotencyKey },
            body: JSON.stringify({
              domain: form.get("domain"),
              provider: form.get("provider"),
              mailboxCount: Number(form.get("mailboxCount")),
            }),
          });
          setIdempotencyKey(crypto.randomUUID());
          setBusy(false);
          formEl.reset();
          router.push(`/orders/${order.id}`);
          router.refresh();
        } catch (err) {
          if (err instanceof ApiClientError) {
            setError(err.message);
            if (Array.isArray(err.details)) {
              setFieldErrors(Object.fromEntries((err.details as FieldError[]).map((d) => [d.path, d.message])));
            }
          } else {
            setError("Could not reach the server. Submitting again is safe.");
          }
          setBusy(false);
        }
      }}
    >
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Domain</span>
        <input name="domain" placeholder="acme.io" required className={input} />
        {fieldErrors.domain && <span className="mt-1 block text-rose-600">{fieldErrors.domain}</span>}
      </label>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium">Provider</legend>
        <div className="flex gap-4">
          <label className="flex items-center gap-2">
            <input type="radio" name="provider" value="google" defaultChecked /> Google Workspace
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="provider" value="microsoft" /> Microsoft 365
          </label>
        </div>
        {fieldErrors.provider && <span className="mt-1 block text-rose-600">{fieldErrors.provider}</span>}
      </fieldset>
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Mailbox count (1-50)</span>
        <input name="mailboxCount" type="number" min={1} max={50} defaultValue={1} required className={input} />
        {fieldErrors.mailboxCount && <span className="mt-1 block text-rose-600">{fieldErrors.mailboxCount}</span>}
      </label>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button
        disabled={busy}
        className="rounded-md bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {busy ? "Placing order…" : "Place order"}
      </button>
    </form>
  );
}
