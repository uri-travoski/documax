import { CommandPalette } from "@/components/command-palette";
import { DialogProvider } from "@/components/dialog";
import { FilterPanel } from "@/components/filter-panel";
import { TabStrip } from "@/components/tab-strip";
import { TopBar } from "@/components/topbar";
import { StorageWarning } from "@/components/storage-warning";
import { requireUser } from "@/lib/auth/guards";
import { tabCounts } from "@/lib/documents/list";
import { getSection } from "@/lib/settings";
import type { StorageSettings } from "@/lib/storage/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const counts = await tabCounts();
  const storage = user.role === "admin" ? await getSection<StorageSettings>("storage") : null;
  return (
    <DialogProvider>
      <div className="app">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:text-ink"
        >
          Skip to content
        </a>
        <CommandPalette />
        <TopBar isAdmin={user.role === "admin"} />
        <TabStrip counts={counts} />
        {storage?.fallback && <StorageWarning from={storage.fallback.from} />}
        <FilterPanel />
        <main className="content" id="main">
          <div className="content-inner">{children}</div>
        </main>
      </div>
    </DialogProvider>
  );
}
