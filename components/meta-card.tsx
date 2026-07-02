"use client";

import { PencilSimple, X } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Option = { id: number; name: string };
type Doc = {
  publicId: string;
  name: string | null;
  documentDate: string | null;
  expiryDate: string | null;
  amount: string | null;
  currency: string | null;
  typeId: number | null;
  categoryId: number | null;
  tagNames: string[];
  reviewed: boolean;
  reviewedLabel: string | null;
  aiConfidence: number | null;
};

async function patch(publicId: string, body: object): Promise<string | null> {
  const res = await fetch(`/api/documents/${publicId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (res?.ok) return null;
  const data = await res?.json().catch(() => null);
  return data?.error ?? "Save failed — check the connection and try again.";
}

function Row({
  label,
  display,
  mono = false,
  needsReview = false,
  editor,
}: {
  label: string;
  display: React.ReactNode;
  mono?: boolean;
  needsReview?: boolean;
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
          {needsReview && <span className="chip chip--expiring ml-2">check</span>}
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
}: {
  defaultValue: string;
  type?: string;
  placeholder?: string;
  onSave: (value: string) => Promise<string | null>;
  close: () => void;
  options?: Option[];
}) {
  const [value, setValue] = useState(defaultValue);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const err = await onSave(value);
    if (err) {
      setError(err);
      setBusy(false);
    } else close();
  };
  return (
    <span className="flex flex-col gap-2">
      <span className="flex items-center gap-2">
        {options ? (
          <select className="select" value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
            <option value="">—</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.name}</option>
            ))}
          </select>
        ) : (
          <input
            className="input"
            type={type}
            value={value}
            placeholder={placeholder}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
            autoFocus
          />
        )}
        <button className="btn btn--primary btn--sm" onClick={save} disabled={busy}>Save</button>
        <button className="btn btn--ghost btn--sm" onClick={close}>Cancel</button>
      </span>
      {error && <span className="text-sm" style={{ color: "var(--color-danger-default)" }}>{error}</span>}
    </span>
  );
}

function TagsEditor({ doc, refresh }: { doc: Doc; refresh: () => void }) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const setTags = async (tags: string[]) => {
    setBusy(true);
    await patch(doc.publicId, { tags });
    setBusy(false);
    refresh();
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
        <input
          className="input h-7 w-32"
          placeholder="add tag"
          value={draft}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft.trim()) {
              setTags([...doc.tagNames, draft.trim().toLowerCase()]);
              setDraft("");
            }
          }}
        />
      </span>
    </div>
  );
}

export function MetaCard({
  doc,
  types,
  categories,
}: {
  doc: Doc;
  types: Option[];
  categories: Option[];
}) {
  const router = useRouter();
  const refresh = () => router.refresh();
  const save = (body: object) => async () => patch(doc.publicId, body);
  const lowConfidence = doc.aiConfidence != null && doc.aiConfidence < 70 && !doc.reviewed;
  const typeName = types.find((t) => t.id === doc.typeId)?.name ?? null;
  const categoryName = categories.find((c) => c.id === doc.categoryId)?.name ?? null;

  const saveField = (key: string) => async (value: string) => {
    const err = await patch(doc.publicId, { [key]: value === "" ? null : value });
    if (!err) refresh();
    return err;
  };
  const saveIdField = (key: string) => async (value: string) => {
    const err = await patch(doc.publicId, { [key]: value === "" ? null : Number(value) });
    if (!err) refresh();
    return err;
  };
  void save;

  return (
    <div className="card card--pad">
      <div className="section-title">
        <span className="eyebrow">Metadata</span>
        {lowConfidence && <span className="chip chip--expiring">low confidence — check fields</span>}
      </div>
      <Row label="Name" display={doc.name} needsReview={lowConfidence && !doc.name}
        editor={(close) => <InlineForm defaultValue={doc.name ?? ""} onSave={saveField("name")} close={close} />} />
      <Row label="Type" display={typeName}
        editor={(close) => <InlineForm defaultValue={doc.typeId ? String(doc.typeId) : ""} options={types} onSave={saveIdField("typeId")} close={close} />} />
      <Row label="Category" display={categoryName}
        editor={(close) => <InlineForm defaultValue={doc.categoryId ? String(doc.categoryId) : ""} options={categories} onSave={saveIdField("categoryId")} close={close} />} />
      <Row label="Document date" display={doc.documentDate} mono
        editor={(close) => <InlineForm type="date" defaultValue={doc.documentDate ?? ""} onSave={saveField("documentDate")} close={close} />} />
      <Row label="Expiry date" display={doc.expiryDate} mono
        editor={(close) => <InlineForm type="date" defaultValue={doc.expiryDate ?? ""} onSave={saveField("expiryDate")} close={close} />} />
      <Row label="Amount" display={doc.amount ? `${doc.currency ?? ""} ${doc.amount}`.trim() : null} mono
        editor={(close) => <InlineForm defaultValue={doc.amount ?? ""} placeholder="148.20" onSave={saveField("amount")} close={close} />} />
      <Row label="Currency" display={doc.currency} mono
        editor={(close) => <InlineForm defaultValue={doc.currency ?? ""} placeholder="AUD" onSave={saveField("currency")} close={close} />} />
      <TagsEditor doc={doc} refresh={refresh} />
    </div>
  );
}
