import { CaretLeft } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { BrandMark } from "@/components/brand";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "User manual — DocuMax" };

const NAV: { group: string; items: [string, string][] }[] = [
  { group: "Start here", items: [["overview", "What DocuMax is"]] },
  {
    group: "The pages",
    items: [
      ["inbox", "Inbox"],
      ["library", "All Documents"],
      ["expiring", "Expiring Soon"],
      ["search", "Search"],
      ["detail", "A document's page"],
      ["settings-tour", "Settings"],
    ],
  },
  {
    group: "How documents flow",
    items: [
      ["ingest", "Getting documents in"],
      ["dedup", "Deduplication"],
      ["ai", "AI processing"],
      ["embeddings", "Embeddings & search"],
      ["rules-flow", "Rules"],
      ["review", "Review & approve"],
      ["expiry", "Expiry"],
      ["reminders", "Reminders"],
      ["archive", "Archiving"],
    ],
  },
  {
    group: "Setting up",
    items: [
      ["ai-setup", "AI providers"],
      ["email-setup", "Email"],
      ["telegram-setup", "Telegram"],
      ["storage-setup", "Storage"],
      ["taxonomy-setup", "Taxonomy"],
      ["users-setup", "Users & roles"],
      ["agents-setup", "AI Agents & the API"],
      ["prefs-setup", "Preferences"],
    ],
  },
  { group: "Reference", items: [["rules-deep", "Rules in depth"], ["api-ref", "The API"]] },
];

export default async function ManualLayout({ children }: { children: React.ReactNode }) {
  await requireUser();
  return (
    <div className="manual">
      <aside className="manual-side">
        <div className="manual-brandrow">
          <span className="manual-brand">
            <span className="text-accent">
              <BrandMark size={22} />
            </span>
            <span className="font-display font-semibold">DocuMax</span>
          </span>
          <Link href="/inbox" className="manual-back">
            <CaretLeft size={13} /> App
          </Link>
        </div>
        <nav className="manual-toc">
          {NAV.map((g) => (
            <div className="manual-tocgroup" key={g.group}>
              <span className="manual-toctitle">{g.group}</span>
              {g.items.map(([id, label]) => (
                <a key={id} href={`#${id}`} className="manual-toclink">
                  {label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <main className="manual-main">{children}</main>
    </div>
  );
}
