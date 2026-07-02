import { Files } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { EmptyState } from "@/components/states";
import { listDocuments, type ListFilters } from "@/lib/documents/list";

export const metadata = { title: "All Documents — DocuMax" };

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) =>
  (one(v) ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export default async function AllDocumentsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const p = await searchParams;
  const filters: ListFilters = {
    types: many(p.types),
    categories: many(p.categories),
    users: many(p.users),
    vendor: one(p.vendor) || undefined,
    amountMin: one(p.amountMin) ? Number(one(p.amountMin)) : undefined,
    amountMax: one(p.amountMax) ? Number(one(p.amountMax)) : undefined,
    dateFrom: one(p.dateFrom) || undefined,
    dateTo: one(p.dateTo) || undefined,
  };
  const active =
    filters.types!.length || filters.categories!.length || filters.users!.length ||
    filters.vendor || filters.amountMin != null || filters.amountMax != null ||
    filters.dateFrom || filters.dateTo;

  const rows = await listDocuments("all", filters);

  return (
    <>
      <LiveRefresh />
      {rows.length === 0 ? (
        <EmptyState icon={<Files size={26} />} title={active ? "No matches" : "No documents yet"}>
          {active
            ? "Nothing in your library matches these filters. Adjust or clear them from the filter panel."
            : "Approve documents from the Inbox and they build your searchable library here."}
        </EmptyState>
      ) : (
        <DocList
          rows={rows}
          countLabel={`${rows.length} document${rows.length === 1 ? "" : "s"}${active ? " matching filters" : ""}`}
        />
      )}
    </>
  );
}
