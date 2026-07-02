"use client";

import { ArrowDown, ArrowUp, PencilSimple, Plus, Trash, X } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/dialog";
import { Toggle } from "@/components/settings/ui";

type Condition = { field: "type" | "text" | "amount" | "vendor"; op: "is" | "is_not" | "contains" | "between"; value: string; value2?: string };
type Action = { kind: "set_type" | "set_vendor" | "set_expiry" | "add_categories" | "add_users" | "add_tags"; value?: string; amount?: number; unit?: "days" | "months" | "years" };
type Rule = { publicId: string; name: string; enabled: boolean; matchLogic: "all" | "any"; conditions: Condition[]; actions: Action[]; hitCount: number; sortOrder: number };

const FIELD_LABEL: Record<Condition["field"], string> = { type: "Document type", text: "Extracted text", amount: "Amount", vendor: "Vendor" };
const OP_LABEL: Record<Condition["op"], string> = { is: "is", is_not: "is not", contains: "contains", between: "between" };
const ACTION_LABEL: Record<Action["kind"], string> = {
  set_type: "Set document type", set_vendor: "Set vendor", set_expiry: "Set expiry",
  add_categories: "Add categories", add_users: "Add users", add_tags: "Add tags",
};
const opsFor = (field: Condition["field"]): Condition["op"][] =>
  field === "amount" ? ["is", "is_not", "between"] : ["is", "is_not", "contains"];

const jsonHeaders = { "Content-Type": "application/json" };

function summarize(r: Rule): { conds: string[]; joiner: string; acts: string[] } {
  const conds = r.conditions.map((c) =>
    c.op === "between"
      ? `${FIELD_LABEL[c.field]} between ${c.value} and ${c.value2 ?? "?"}`
      : `${FIELD_LABEL[c.field]} ${OP_LABEL[c.op]} "${c.value}"`,
  );
  const acts = r.actions.map((a) => {
    if (a.kind === "set_expiry") return `set expiry +${a.amount} ${a.unit}`;
    if (a.kind === "add_tags") return `tag ${a.value}`;
    return `${ACTION_LABEL[a.kind].toLowerCase()} ${a.value}`;
  });
  return { conds, joiner: r.matchLogic === "any" ? " OR " : " AND ", acts };
}

const emptyDraft = (): Rule => ({
  publicId: "new", name: "", enabled: true, matchLogic: "all",
  conditions: [{ field: "type", op: "is", value: "" }],
  actions: [{ kind: "add_tags", value: "" }], hitCount: 0, sortOrder: 0,
});

function Builder({ initial, onDone }: { initial: Rule; onDone: () => void }) {
  const [rule, setRule] = useState<Rule>(structuredClone(initial));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isEdit = initial.publicId !== "new";

  const setCond = (i: number, patch: Partial<Condition>) =>
    setRule((r) => ({ ...r, conditions: r.conditions.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const setAct = (i: number, patch: Partial<Action>) =>
    setRule((r) => ({ ...r, actions: r.actions.map((a, j) => (j === i ? { ...a, ...patch } : a)) }));

  async function save() {
    if (!rule.name.trim()) { setError("Give the rule a name."); return; }
    setBusy(true);
    setError(null);
    const body = { name: rule.name, enabled: rule.enabled, matchLogic: rule.matchLogic, conditions: rule.conditions, actions: rule.actions };
    const res = await fetch(isEdit ? `/api/settings/rules/${initial.publicId}` : "/api/settings/rules", {
      method: isEdit ? "PATCH" : "POST", headers: jsonHeaders, body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) onDone();
    else setError((await res?.json().catch(() => null))?.error ?? "Save failed.");
  }

  return (
    <div className="builder">
      <div className="flex items-center justify-between">
        <span className="eyebrow">{isEdit ? "Edit rule" : "New rule"}</span>
        <span className="text-sm text-ink-muted">runs after AI extraction</span>
      </div>
      {error && <div className="banner banner--error">{error}</div>}
      <div className="field">
        <label className="label">Rule name</label>
        <input className="input" value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} placeholder="Product receipts → 1-year warranty" />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="label">When</span>
          <select className="select h-8 w-auto" value={rule.matchLogic} onChange={(e) => setRule({ ...rule, matchLogic: e.target.value as Rule["matchLogic"] })}>
            <option value="all">all</option>
            <option value="any">any</option>
          </select>
          <span className="label">conditions match</span>
        </div>
        {rule.conditions.map((c, i) => (
          <div className="cond-row" key={i}>
            <select className="select w-40" value={c.field}
              onChange={(e) => { const field = e.target.value as Condition["field"]; setCond(i, { field, op: opsFor(field)[0] }); }}>
              {(Object.keys(FIELD_LABEL) as Condition["field"][]).map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
            </select>
            <select className="select w-28" value={c.op} onChange={(e) => setCond(i, { op: e.target.value as Condition["op"] })}>
              {opsFor(c.field).map((o) => <option key={o} value={o}>{OP_LABEL[o]}</option>)}
            </select>
            <input className="input min-w-28 flex-1" value={c.value} onChange={(e) => setCond(i, { value: e.target.value })}
              placeholder={c.op === "between" ? "min" : "value"} type={c.field === "amount" ? "number" : "text"} />
            {c.op === "between" && (
              <>
                <span className="text-ink-muted">and</span>
                <input className="input w-28" type="number" value={c.value2 ?? ""} onChange={(e) => setCond(i, { value2: e.target.value })} placeholder="max" />
              </>
            )}
            <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Remove condition"
              onClick={() => setRule((r) => ({ ...r, conditions: r.conditions.filter((_, j) => j !== i) }))}>
              <X size={14} />
            </button>
          </div>
        ))}
        <button className="btn btn--ghost btn--sm self-start"
          onClick={() => setRule((r) => ({ ...r, conditions: [...r.conditions, { field: "text", op: "contains", value: "" }] }))}>
          <Plus size={13} /> Add condition
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="label">Then</span>
        {rule.actions.map((a, i) => (
          <div className="cond-row" key={i}>
            <select className="select w-44" value={a.kind}
              onChange={(e) => { const kind = e.target.value as Action["kind"]; setAct(i, kind === "set_expiry" ? { kind, amount: 1, unit: "years", value: undefined } : { kind, value: "", amount: undefined, unit: undefined }); }}>
              {(Object.keys(ACTION_LABEL) as Action["kind"][]).map((k) => <option key={k} value={k}>{ACTION_LABEL[k]}</option>)}
            </select>
            {a.kind === "set_expiry" ? (
              <>
                <span className="text-ink-muted">= document date +</span>
                <input className="input input--mono w-16" type="number" value={a.amount ?? 1} onChange={(e) => setAct(i, { amount: Number(e.target.value) })} />
                <select className="select w-28" value={a.unit ?? "years"} onChange={(e) => setAct(i, { unit: e.target.value as Action["unit"] })}>
                  <option value="days">days</option><option value="months">months</option><option value="years">years</option>
                </select>
              </>
            ) : (
              <input className="input min-w-28 flex-1" value={a.value ?? ""} onChange={(e) => setAct(i, { value: e.target.value })}
                placeholder={a.kind === "set_type" || a.kind === "set_vendor" ? "value" : "comma, separated"} />
            )}
            <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Remove action"
              onClick={() => setRule((r) => ({ ...r, actions: r.actions.filter((_, j) => j !== i) }))}>
              <X size={14} />
            </button>
          </div>
        ))}
        <button className="btn btn--ghost btn--sm self-start"
          onClick={() => setRule((r) => ({ ...r, actions: [...r.actions, { kind: "add_tags", value: "" }] }))}>
          <Plus size={13} /> Add action
        </button>
      </div>

      <div className="flex justify-end gap-2">
        <button className="btn btn--ghost" onClick={onDone}>Cancel</button>
        <button className="btn btn--primary" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save rule"}</button>
      </div>
    </div>
  );
}

export function RulesSettings() {
  const { confirm } = useDialog();
  const [list, setList] = useState<Rule[]>([]);
  const [editing, setEditing] = useState<string | "new" | null>(null);

  const reload = useCallback(async () => {
    const res = await fetch("/api/settings/rules").catch(() => null);
    if (res?.ok) setList(await res.json());
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const patch = async (publicId: string, body: object) => {
    await fetch(`/api/settings/rules/${publicId}`, { method: "PATCH", headers: jsonHeaders, body: JSON.stringify(body) });
    reload();
  };
  const reorder = async (from: number, to: number) => {
    if (to < 0 || to >= list.length) return;
    const next = [...list];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    setList(next);
    await fetch("/api/settings/rules/reorder", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ publicIds: next.map((r) => r.publicId) }) });
    reload();
  };

  return (
    <>
      <div className="settings-head flex items-start justify-between">
        <div>
          <h2>Rules</h2>
          <p>Run automatically after AI extraction, top to bottom (twice, so rules can build on each other). Single-value actions use first-match-wins; categories/users/tags accumulate.</p>
        </div>
        {editing === null && (
          <button className="btn btn--secondary btn--sm" onClick={() => setEditing("new")}><Plus size={13} /> New rule</button>
        )}
      </div>

      {list.length > 0 && (
        <div className="doc-list mb-4">
          {list.map((r, i) => {
            const s = summarize(r);
            return (
              <div className="rule-item" key={r.publicId}>
                <Toggle on={r.enabled} label={`${r.name} enabled`} onChange={(v) => patch(r.publicId, { enabled: v })} />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="font-medium text-ink">{r.name}</span>
                  <span className="rule-summary">
                    <span className="when">WHEN</span> {s.conds.join(s.joiner) || "(no conditions)"} <span className="then">THEN</span> {s.acts.join(", ") || "(no actions)"}
                  </span>
                </span>
                <span className="only-desktop font-mono text-sm text-ink-muted">{r.enabled ? `${r.hitCount} hits` : "paused"}</span>
                <span className="flex items-center">
                  <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Move up" disabled={i === 0} onClick={() => reorder(i, i - 1)}><ArrowUp size={14} /></button>
                  <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Move down" disabled={i === list.length - 1} onClick={() => reorder(i, i + 1)}><ArrowDown size={14} /></button>
                  <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Edit rule" onClick={() => setEditing(r.publicId)}><PencilSimple size={14} /></button>
                  <button className="btn btn--ghost btn--sm btn--icononly" aria-label="Delete rule"
                    onClick={async () => {
                      const ok = await confirm({ title: "Delete this rule?", message: `"${r.name}" will be removed. Documents it already changed keep their values.`, confirmLabel: "Delete", danger: true });
                      if (ok) { await fetch(`/api/settings/rules/${r.publicId}`, { method: "DELETE" }); reload(); }
                    }}>
                    <Trash size={14} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {editing === "new" && <Builder initial={emptyDraft()} onDone={() => { setEditing(null); reload(); }} />}
      {editing && editing !== "new" && (() => {
        const r = list.find((x) => x.publicId === editing);
        return r ? <Builder initial={r} onDone={() => { setEditing(null); reload(); }} /> : null;
      })()}

      {list.length === 0 && editing === null && (
        <p className="text-ink-muted">No rules yet. Rules let you auto-assign type, categories, users, vendor, tags and expiry based on what a document contains.</p>
      )}
    </>
  );
}
