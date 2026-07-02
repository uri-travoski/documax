import { Tray } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { EmptyState } from "@/components/states";
import { listDocuments } from "@/lib/documents/list";

export const metadata = { title: "Inbox — DocuMax" };

export default async function InboxPage() {
  const rows = await listDocuments("inbox");
  if (rows.length === 0) {
    return (
      <EmptyState icon={<Tray size={26} />} title="Inbox zero">
        New documents land here the moment they arrive — upload them, email them
        to your ingest mailbox, or send them to your Telegram bot.
      </EmptyState>
    );
  }
  return (
    <DocList
      rows={rows}
      grouped
      approvable
      countLabel={`${rows.length} document${rows.length === 1 ? "" : "s"} to review`}
    />
  );
}
