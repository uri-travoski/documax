import { ClockCountdown } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { EmptyState } from "@/components/states";
import { listDocuments } from "@/lib/documents/list";

export const metadata = { title: "Expiring Soon — DocuMax" };

export default async function ExpiringPage() {
  const rows = await listDocuments("expiring");
  return (
    <>
      <LiveRefresh />
      {rows.length === 0 ? (
        <EmptyState icon={<ClockCountdown size={26} />} title="Nothing expiring">
          Approved documents with an expiry date in the next 60 days appear here,
          most urgent first. Reminders go out by email and Telegram regardless.
        </EmptyState>
      ) : (
        <DocList rows={rows} countLabel={`${rows.length} expiring in the next 60 days`} />
      )}
    </>
  );
}
