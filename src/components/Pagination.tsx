import Link from "next/link";

interface Props {
  basePath: string;
  page: number;
  totalPages: number;
  total: number;
  params: Record<string, string | undefined>;
}

export function Pagination({ basePath, page, totalPages, total, params }: Props) {
  const href = (p: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    qs.set("page", String(p));
    return `${basePath}?${qs}`;
  };
  const btn = "rounded-md border border-slate-300 px-3 py-1 text-sm";
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
      <span>
        {total} order{total === 1 ? "" : "s"} · page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link className={`${btn} hover:bg-slate-100`} href={href(page - 1)}>
            Previous
          </Link>
        ) : (
          <span className={`${btn} opacity-40`}>Previous</span>
        )}
        {page < totalPages ? (
          <Link className={`${btn} hover:bg-slate-100`} href={href(page + 1)}>
            Next
          </Link>
        ) : (
          <span className={`${btn} opacity-40`}>Next</span>
        )}
      </div>
    </div>
  );
}
