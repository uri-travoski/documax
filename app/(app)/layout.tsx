import { CommandPalette } from "@/components/command-palette";
import { TabStrip } from "@/components/tab-strip";
import { TopBar } from "@/components/topbar";
import { requireUser } from "@/lib/auth/guards";
import { tabCounts } from "@/lib/documents/list";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  const counts = await tabCounts();
  return (
    <div className="app">
      <CommandPalette />
      <TopBar />
      <TabStrip counts={counts} />
      <main className="content">
        <div className="content-inner">{children}</div>
      </main>
    </div>
  );
}
