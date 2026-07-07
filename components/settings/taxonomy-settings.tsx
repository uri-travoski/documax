"use client";

import { X } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { jsonHeaders } from "@/components/settings/ui";

type Item = { publicId: string; name: string };
const KINDS = [
  { kind: "types", title: "Document types", hint: "Passport, Receipt, Invoice…" },
  { kind: "categories", title: "Categories", hint: "Identity, Finance, Household… (a document can have several)" },
  { kind: "users", title: "Document users", hint: "People a document belongs to or is for; also reminder recipients." },
  { kind: "vendors", title: "Vendors", hint: "Companies/issuers on your documents (Woolworths, NRMA…). The AI adds these automatically; add your own too." },
  { kind: "tags", title: "Tags", hint: "Lowercase keywords; unused tags are pruned weekly." },
] as const;

function KindColumn({ kind, title, hint }: (typeof KINDS)[number]) {
  const [items, setItems] = useState<Item[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch(`/api/taxonomy/${kind}`).catch(() => null);
    if (res?.ok) setItems(await res.json());
  }, [kind]);
  useEffect(() => {
    reload();
  }, [reload]);

  return (
    <div>
      <h3 className="font-display font-semibold text-ink">{title}</h3>
      <p className="help mb-3">{hint}</p>
      <div className="flex flex-wrap gap-2">
        {items.map((item) => (
          <span className="tag" key={item.publicId}>
            {item.name}
            <button
              aria-label={`Delete ${item.name}`}
              onClick={async () => {
                const res = await fetch(`/api/taxonomy/${kind}?id=${item.publicId}`, { method: "DELETE" });
                if (res.ok) reload();
              }}
            >
              <X size={12} />
            </button>
          </span>
        ))}
        {items.length === 0 && <span className="text-sm text-ink-muted">None yet.</span>}
      </div>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          const res = await fetch(`/api/taxonomy/${kind}`, {
            method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: draft }),
          }).catch(() => null);
          if (res?.ok) {
            setDraft("");
            reload();
          } else setError((await res?.json().catch(() => null))?.error ?? "Failed.");
        }}
      >
        <input className="input w-56" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add…" required />
        <button className="btn btn--secondary btn--sm" type="submit">Add</button>
        {error && <span className="text-sm" style={{ color: "var(--color-danger-default)" }}>{error}</span>}
      </form>
    </div>
  );
}

export function TaxonomySettings() {
  return (
    <>
      <div className="settings-head">
        <h2>Taxonomy</h2>
        <p>The vocabulary the AI is steered toward. Types and categories are matched only — unknown suggestions stay unmapped for a human; tags are created freely.</p>
      </div>
      <div className="flex flex-col gap-8">
        {KINDS.map((k) => (
          <KindColumn key={k.kind} {...k} />
        ))}
      </div>
    </>
  );
}
