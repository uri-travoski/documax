"use client";

import { Funnel, MagnifyingGlass } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { OPEN_PALETTE_EVENT } from "@/components/command-palette";
import { TOGGLE_FILTER_EVENT } from "@/components/filter-panel";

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
      <div className="tabstrip-tools">
        <button
          className="search-trigger only-desktop"
          onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        >
          <MagnifyingGlass size={15} />
          <span className="flex-1 text-left">Search documents</span>
          <kbd>⌘K</kbd>
        </button>
        <button
          className="btn btn--sm only-mobile"
          style={{ color: "var(--color-header-fg)", background: "var(--color-header-field)" }}
          aria-label="Search"
          onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
        >
          <MagnifyingGlass size={16} />
        </button>
        <button
          className="btn btn--sm"
          style={{ color: "var(--color-header-fg)", background: "var(--color-header-field)" }}
          aria-label="Filter documents"
          onClick={() => window.dispatchEvent(new Event(TOGGLE_FILTER_EVENT))}
        >
          <Funnel size={18} />
        </button>
      </div>
    </nav>
  );
}
