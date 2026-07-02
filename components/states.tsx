import type { ReactNode } from "react";

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export function SkeletonList({ rows = 6 }: { rows?: number }) {
  return (
    <>
      <div className="list-head">
        <span className="skeleton inline-block h-4 w-40" />
      </div>
      <div className="doc-list" aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div className="sk-row" key={i}>
            <span className="skeleton h-[18px] w-[18px]" />
            <span className="skeleton h-11 w-9" />
            <span className="flex min-w-0 flex-1 flex-col gap-2">
              <span className="skeleton h-4 w-1/3" />
              <span className="skeleton h-3 w-1/4" />
            </span>
            <span className="skeleton h-[22px] w-24" />
          </div>
        ))}
      </div>
    </>
  );
}
