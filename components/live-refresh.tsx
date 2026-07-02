"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

// Polls the tiny /api/pulse signal and soft-refreshes the current route when
// documents change (a file arrives, a status updates) — so lists update live
// with no user action. Polling pauses while the tab is hidden. router.refresh()
// re-fetches server data but preserves client state (selection, scroll).
export function LiveRefresh({ intervalMs = 6000 }: { intervalMs?: number }) {
  const router = useRouter();
  const last = useRef<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function tick() {
      if (!stopped && document.visibilityState === "visible") {
        try {
          const res = await fetch("/api/pulse", { cache: "no-store" });
          if (res.ok) {
            const { v } = await res.json();
            if (last.current !== null && v !== last.current) router.refresh();
            last.current = v;
          }
        } catch {
          /* transient — try again next tick */
        }
      }
      timer = setTimeout(tick, intervalMs);
    }

    timer = setTimeout(tick, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, intervalMs]);

  return null;
}
