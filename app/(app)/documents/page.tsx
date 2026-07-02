import { Files } from "@phosphor-icons/react/dist/ssr";
import { DocList } from "@/components/doc-list";
import { EmptyState } from "@/components/states";
import { listDocuments, listDocumentTypes } from "@/lib/documents/list";

export const metadata = { title: "All Documents — DocuMax" };

const LIFECYCLES = ["current", "expired", "archived", "voided"];

export default async function AllDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ lifecycle?: string; type?: string }>;
}) {
  const params = await searchParams;
  const types = await listDocumentTypes();
  const typeId = params.type ? types.find((t) => String(t.id) === params.type)?.id : undefined;
  const rows = await listDocuments("all", { lifecycle: params.lifecycle, typeId });
  const filtered = Boolean(params.lifecycle || typeId);

  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-3" method="get">
        <div className="field">
          <label className="label" htmlFor="lifecycle">Lifecycle</label>
          <select className="select w-40" id="lifecycle" name="lifecycle" defaultValue={params.lifecycle ?? ""}>
            <option value="">All</option>
            {LIFECYCLES.map((l) => (
              <option key={l} value={l}>{l[0].toUpperCase() + l.slice(1)}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="type">Type</label>
          <select className="select w-48" id="type" name="type" defaultValue={params.type ?? ""}>
            <option value="">All</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <button className="btn btn--secondary" type="submit">Apply</button>
        {filtered && <a className="btn btn--ghost" href="/documents">Clear</a>}
      </form>
      {rows.length === 0 ? (
        <EmptyState icon={<Files size={26} />} title={filtered ? "No matches" : "No documents yet"}>
          {filtered
            ? "Nothing in your library matches these filters."
            : "Approve documents from the Inbox and they build your searchable library here."}
        </EmptyState>
      ) : (
        <DocList rows={rows} countLabel={`${rows.length} document${rows.length === 1 ? "" : "s"}`} />
      )}
    </>
  );
}
