import { Tray } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/states";
import { requireUser } from "@/lib/auth/guards";
import { countDocuments, listDocuments, PAGE_SIZE } from "@/lib/documents/list";

export const metadata = { title: "Inbox — DocuMax" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function InboxPage({ searchParams }: { searchParams: Promise<SP> }) {
  const user = await requireUser();
  const p = await searchParams;

  const total = await countDocuments("inbox");
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(one(p.page)) || 1), totalPages);
  const rows = await listDocuments("inbox", {}, page);

  const countLabel =
    total > PAGE_SIZE
      ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} of ${total} to review`
      : `${total} document${total === 1 ? "" : "s"} to review`;

  return (
    <>
      <LiveRefresh />
      {rows.length === 0 ? (
        <EmptyState icon={<Tray size={26} />} title="Inbox zero">
          New documents land here the moment they arrive — upload them, email them
          to your ingest mailbox, or send them to your Telegram bot.
        </EmptyState>
      ) : (
        <>
          <DocList
            rows={rows}
            grouped
            approvable
            canDelete={user.role === "admin"}
            showConfidence
            countLabel={countLabel}
          />
          <Pagination page={page} totalPages={totalPages} />
        </>
      )}
    </>
  );
}
