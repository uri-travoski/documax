"use client";

import { PencilSimple, Plus, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { startTransition, useState } from "react";

type Option = { id: number; name: string };
type Doc = {
  publicId: string;
  name: string | null;
  vendor: string | null;
  documentDate: string | null;
  expiryDate: string | null;
  amount: string | null;
  currency: string | null;
  typeIds: number[];
  categoryIds: number[];
  ownerIds: number[];
  tagNames: string[];
  notes: string | null;
  reminderIntervals: number[] | null;
  reviewed: boolean;
  aiConfidence: number | null;
};

const jsonHeaders = { "Content-Type": "application/json" };

async function patch(publicId: string, body: object): Promise<string | null> {
  const res = await fetch(`/api/documents/${publicId}`, {
    method: "PATCH",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  }).catch(() => null);
  if (res?.ok) return null;
  return (await res?.json().catch(() => null))?.error ?? "Save failed — check the connection.";
}

function Row({
  label,
  display,
  mono = false,
  editor,
}: {
  label: string;
  display: React.ReactNode;
  mono?: boolean;
  editor: (close: () => void) => React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="field-row">
      <span className="field-key">{label}</span>
      {editing ? (
        <span className="field-val">{editor(() => setEditing(false))}</span>
      ) : (
        <span className={`field-val${mono ? " mono" : ""}`}>
          {display ?? <span className="text-ink-muted">—</span>}
        </span>
      )}
      {!editing && (
        <button className="field-edit" aria-label={`Edit ${label}`} onClick={() => setEditing(true)}>
          <PencilSimple size={15} />
        </button>
      )}
    </div>
  );
}

function InlineForm({
  defaultValue,
  type = "text",
  placeholder,
  onSave,
  close,
  options,
  hint,
  multiline = false,
}: {
  defaultValue: string;
  type?: string;
  placeholder?: string;
  onSave: (value: string) => Promise<string | null>;
  close: () => void;
  options?: Option[];
  hint?: string;
  multiline?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const save = async () => {
    if (busy) return;
    setBusy(true);
    const err = await onSave(value);
    if (err) {
      setError(err);
      setBusy(false);
    } else {
      // Commit the editor close together with the refreshed server values.
      startTransition(() => {
        router.refresh();
        close();
      });
    }
  };
  return (
    <span className="flex flex-col gap-2">
      <span className={`flex gap-2 ${multiline ? "flex-col items-stretch" : "items-center"}`}>
        {options ? (
          <select className="select" value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
            <option value="">—</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        ) : multiline ? (
          <textarea className="input" rows={3} disabled={busy} value={value} placeholder={placeholder} autoFocus
            onChange={(e) => setValue(e.target.value)} />
        ) : (
          <input className="input" type={type} disabled={busy} value={value} placeholder={placeholder} autoFocus
            onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        )}
        <span className="flex items-center gap-2">
          <button className="btn btn--primary btn--sm" onClick={save} disabled={busy}>Save</button>
          <button className="btn btn--ghost btn--sm" disabled={busy} onClick={close}>Cancel</button>
        </span>
      </span>
      {hint && <span className="text-sm text-ink-muted">{hint}</span>}
      {error && <span className="text-sm" style={{ color: "var(--color-danger-default)" }}>{error}</span>}
    </span>
  );
}

// multi-value chips (categories, document users) picked from a fixed option set
function MultiRow({
  label,
  selectedIds,
  options,
  patchKey,
  publicId,
  refresh,
}: {
  label: string;
  selectedIds: number[];
  options: Option[];
  patchKey: "categoryIds" | "ownerIds" | "typeIds";
  publicId: string;
  refresh: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const byId = new Map(options.map((o) => [o.id, o.name]));
  const available = options.filter((o) => !selectedIds.includes(o.id));
  const set = async (ids: number[]) => {
    setBusy(true);
    const error = await patch(publicId, { [patchKey]: ids });
    if (error) window.alert(error);
    startTransition(() => {
      setBusy(false);
      setAdding(false);
      refresh();
    });
  };
  return (
    <div className="field-row">
      <span className="field-key">{label}</span>
      <span className="field-val flex flex-wrap items-center gap-2">
        {selectedIds.map((id) => (
          <span className="tag" key={id}>
            {byId.get(id) ?? `#${id}`}
            <button aria-label={`Remove ${byId.get(id)}`} disabled={busy}
              onClick={() => set(selectedIds.filter((x) => x !== id))}>
              <X size={12} />
            </button>
          </span>
        ))}
        {selectedIds.length === 0 && !adding && <span className="text-ink-muted">—</span>}
        {adding ? (
          <select className="select h-8 w-40" autoFocus disabled={busy} defaultValue=""
            onChange={(e) => e.target.value && set([...selectedIds, Number(e.target.value)])}>
            <option value="" disabled>Choose…</option>
            {available.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        ) : (
          available.length > 0 && (
            <button className="btn btn--ghost btn--sm" onClick={() => setAdding(true)}>
              <Plus size={13} /> Add
            </button>
          )
        )}
      </span>
    </div>
  );
}

function TagsEditor({ doc, refresh }: { doc: Doc; refresh: () => void }) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const setTags = async (tags: string[]) => {
    setBusy(true);
    const error = await patch(doc.publicId, { tags });
    if (error) window.alert(error);
    startTransition(() => {
      if (!error) setDraft("");
      setBusy(false);
      refresh();
    });
  };
  return (
    <div className="field-row">
      <span className="field-key">Tags</span>
      <span className="field-val flex flex-wrap items-center gap-2">
        {doc.tagNames.map((t) => (
          <span className="tag" key={t}>
            {t}
            <button aria-label={`Remove tag ${t}`} disabled={busy} onClick={() => setTags(doc.tagNames.filter((x) => x !== t))}>
              <X size={12} />
            </button>
          </span>
        ))}
        <input className="input h-8 w-32" placeholder="add tag" value={draft} disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) { setTags([...doc.tagNames, draft.trim().toLowerCase()]); }
          }} />
      </span>
    </div>
  );
}

export function MetaCard({
  doc,
  types,
  categories,
  owners,
}: {
  doc: Doc;
  types: Option[];
  categories: Option[];
  owners: Option[];
}) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const lowConfidence = doc.aiConfidence != null && doc.aiConfidence < 70 && !doc.reviewed;

  const saveField = (key: string) => async (value: string) => {
    const err = await patch(doc.publicId, { [key]: value === "" ? null : value });
    return err;
  };
  const saveReminder = async (value: string) => {
    const nums = value.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0);
    const err = await patch(doc.publicId, { reminderIntervals: nums.length ? [...new Set(nums)].sort((a, b) => a - b) : null });
    return err;
  };

  return (
    <div className="card card--pad">
      <div className="section-title">
        <span className="eyebrow">Metadata</span>
        {lowConfidence && <span className="chip chip--expiring">low confidence — check fields</span>}
      </div>
      <Row label="Name" display={doc.name}
        editor={(close) => <InlineForm defaultValue={doc.name ?? ""} onSave={saveField("name")} close={close} />} />
      <MultiRow label="Types" selectedIds={doc.typeIds} options={types} patchKey="typeIds" publicId={doc.publicId} refresh={refresh} />
      <MultiRow label="Categories" selectedIds={doc.categoryIds} options={categories} patchKey="categoryIds" publicId={doc.publicId} refresh={refresh} />
      <MultiRow label="Document users" selectedIds={doc.ownerIds} options={owners} patchKey="ownerIds" publicId={doc.publicId} refresh={refresh} />
      <Row label="Vendor" display={doc.vendor}
        editor={(close) => <InlineForm defaultValue={doc.vendor ?? ""} placeholder="Woolworths" onSave={saveField("vendor")} close={close} />} />
      <Row label="Document date" display={doc.documentDate} mono
        editor={(close) => <InlineForm type="date" defaultValue={doc.documentDate ?? ""} onSave={saveField("documentDate")} close={close} />} />
      <Row label="Expiry date" display={doc.expiryDate} mono
        editor={(close) => <InlineForm type="date" defaultValue={doc.expiryDate ?? ""} onSave={saveField("expiryDate")} close={close} />} />
      <Row label="Reminder schedule" mono
        display={doc.reminderIntervals?.length ? doc.reminderIntervals.join(", ") : <span className="text-ink-muted">Default (Preferences)</span>}
        editor={(close) => (
          <InlineForm
            defaultValue={doc.reminderIntervals?.join(", ") ?? ""}
            placeholder="7, 14, 30, 60, 90"
            hint="Comma-separated; the tightest one covering the days remaining fires. Leave blank to use the default from Preferences."
            onSave={saveReminder}
            close={close}
          />
        )} />
      <Row label="Amount" display={doc.amount ? `${doc.currency ?? ""} ${doc.amount}`.trim() : null} mono
        editor={(close) => <InlineForm defaultValue={doc.amount ?? ""} placeholder="148.20" onSave={saveField("amount")} close={close} />} />
      <Row label="Currency" display={doc.currency} mono
        editor={(close) => <InlineForm defaultValue={doc.currency ?? ""} placeholder="AUD" onSave={saveField("currency")} close={close} />} />
      <TagsEditor doc={doc} refresh={refresh} />
      <Row label="Notes" display={doc.notes}
        editor={(close) => <InlineForm defaultValue={doc.notes ?? ""} multiline placeholder="Anything worth remembering about this document…" onSave={saveField("notes")} close={close} />} />
    </div>
  );
}
