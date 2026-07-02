"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/inbox", label: "Inbox", countKey: "inbox" as const },
  { href: "/documents", label: "All Documents", countKey: null },
  { href: "/expiring", label: "Expiring Soon", countKey: "expiring" as const },
];

export function TabStrip({ counts }: { counts: { inbox: number; expiring: number } }) {
  const pathname = usePathname();
  return (
    <nav className="tabstrip" aria-label="Main">
      <div className="tabs">
        {TABS.map((tab) => {
          const active = pathname.startsWith(tab.href);
          const n = tab.countKey ? counts[tab.countKey] : 0;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`tab${active ? " is-active" : ""}`}
              aria-current={active ? "page" : undefined}
            >
              {tab.label}
              {tab.countKey && n > 0 && <span className="count-badge">{n}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
