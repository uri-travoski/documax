import { Tray } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { EmptyState } from "@/components/states";
import { requireUser } from "@/lib/auth/guards";
import { listDocuments } from "@/lib/documents/list";

export const metadata = { title: "Inbox — DocuMax" };

export default async function InboxPage() {
  const user = await requireUser();
  const rows = await listDocuments("inbox");
  return (
    <>
      <LiveRefresh />
      {rows.length === 0 ? (
        <EmptyState icon={<Tray size={26} />} title="Inbox zero">
          New documents land here the moment they arrive — upload them, email them
          to your ingest mailbox, or send them to your Telegram bot.
        </EmptyState>
      ) : (
        <DocList
          rows={rows}
          grouped
          approvable
          canDelete={user.role === "admin"}
          showConfidence
          countLabel={`${rows.length} document${rows.length === 1 ? "" : "s"} to review`}
        />
      )}
    </>
  );
}
