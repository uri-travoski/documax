"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

// windowed page list: 1 … (n-1) n (n+1) … last, collapsing to all pages when few
function pageWindow(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const out: (number | "ellipsis")[] = [1];
  const from = Math.max(2, current - 1);
  const to = Math.min(total - 1, current + 1);
  if (from > 2) out.push("ellipsis");
  for (let i = from; i <= to; i++) out.push(i);
  if (to < total - 1) out.push("ellipsis");
  out.push(total);
  return out;
}

export function Pagination({ page, totalPages }: { page: number; totalPages: number }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  if (totalPages <= 1) return null;

  // preserve every other filter param; page 1 drops the param for a clean URL
  const href = (p: number) => {
    const params = new URLSearchParams(sp.toString());
    if (p <= 1) params.delete("page");
    else params.set("page", String(p));
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  return (
    <nav className="pagination" aria-label="Pagination">
      {page > 1 ? (
        <Link className="btn btn--ghost btn--sm" href={href(page - 1)} rel="prev" aria-label="Previous page">
          <CaretLeft size={14} /> Prev
        </Link>
      ) : (
        <span className="btn btn--ghost btn--sm is-disabled" aria-disabled="true">
          <CaretLeft size={14} /> Prev
        </span>
      )}

      {pageWindow(page, totalPages).map((p, i) =>
        p === "ellipsis" ? (
          <span key={`e${i}`} className="page-ellipsis" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={p}
            className={`btn btn--sm page-num${p === page ? " is-current" : ""}`}
            href={href(p)}
            aria-label={`Page ${p}`}
            aria-current={p === page ? "page" : undefined}
          >
            {p}
          </Link>
        ),
      )}

      {page < totalPages ? (
        <Link className="btn btn--ghost btn--sm" href={href(page + 1)} rel="next" aria-label="Next page">
          Next <CaretRight size={14} />
        </Link>
      ) : (
        <span className="btn btn--ghost btn--sm is-disabled" aria-disabled="true">
          Next <CaretRight size={14} />
        </span>
      )}
    </nav>
  );
}
