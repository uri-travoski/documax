import { Files } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { LiveRefresh } from "@/components/live-refresh";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/states";
import { countDocuments, listDocuments, PAGE_SIZE, type ListFilters } from "@/lib/documents/list";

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

  // Export the current filtered view — only offered when a filter is active.
  const exportParams = new URLSearchParams();
  for (const k of ["types", "categories", "users", "vendor", "amountMin", "amountMax", "dateFrom", "dateTo"] as const) {
    const v = one(p[k]);
    if (v) exportParams.set(k, v);
  }
  const exportHref = active ? `/api/documents/export?${exportParams}` : undefined;

  const total = await countDocuments("all", filters);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(one(p.page)) || 1), totalPages);
  const rows = await listDocuments("all", filters, page);

  const suffix = active ? " matching filters" : "";
  const countLabel =
    total > PAGE_SIZE
      ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + rows.length} of ${total}${suffix}`
      : `${total} document${total === 1 ? "" : "s"}${suffix}`;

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
        <>
          <DocList rows={rows} countLabel={countLabel} exportHref={exportHref} />
          <Pagination page={page} totalPages={totalPages} />
        </>
      )}
    </>
  );
}
