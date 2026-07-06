import { ClockCountdown } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/states";
import { countDocuments, listDocuments, PAGE_SIZE } from "@/lib/documents/list";

export const metadata = { title: "Expiring Soon — DocuMax" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ExpiringPage({ searchParams }: { searchParams: Promise<SP> }) {
  const p = await searchParams;

  const total = await countDocuments("expiring");
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(one(p.page)) || 1), totalPages);
  const rows = await listDocuments("expiring", {}, page);

  const countLabel =
    total > PAGE_SIZE
      ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} of ${total} expiring in the next 60 days`
      : `${total} expiring in the next 60 days`;

  return (
    <>
      <LiveRefresh />
      {rows.length === 0 ? (
        <EmptyState icon={<ClockCountdown size={26} />} title="Nothing expiring">
          Approved documents with an expiry date in the next 60 days appear here,
          most urgent first. Reminders go out by email and Telegram regardless.
        </EmptyState>
      ) : (
        <>
          <DocList rows={rows} countLabel={countLabel} />
          <Pagination page={page} totalPages={totalPages} />
        </>
      )}
    </>
  );
}
