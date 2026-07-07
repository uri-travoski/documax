"use client";

import { Trash } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/dialog";
import { FormRow, jsonHeaders, SaveButton, Toggle, useSave } from "@/components/settings/ui";

type Provider = {
  publicId: string;
  name: string;
  baseUrl: string;
  model: string;
  key_set: boolean;
  supportsChat: boolean;
  supportsVision: boolean;
  supportsEmbeddings: boolean;
  embeddingModel: string | null;
  embeddingDimension: number | null;
  isActiveEmbeddings: boolean;
  priority: number;
  rpm: number;
  enabled: boolean;
};
type TestResult = Record<string, { ok: boolean; latencyMs?: number; error?: string }>;
type Reembed = { scanned: number; embedded: number; failed: number; firstError: string | null; finishedAt: string } | null;

const EMPTY = {
  name: "", baseUrl: "", model: "", apiKey: "",
  supportsChat: true, supportsVision: false, supportsEmbeddings: false,
  embeddingModel: "", embeddingDimension: 1536, priority: 100, rpm: 60,
};

function ProviderForm({
  initial,
  onDone,
}: {
  initial: (typeof EMPTY & { publicId?: string }) | null;
  onDone: () => void;
}) {
  const [form, setForm] = useState({ ...EMPTY, ...initial });
  const { state, save } = useSave();
  const set = (k: string, v: unknown) => setForm((f) => ({ ...f, [k]: v }));
  const isEdit = Boolean(initial?.publicId);

  return (
    <form
      className="mt-3 flex flex-col gap-3 rounded-lg border border-edge bg-subtle p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = {
          ...form,
          embeddingModel: form.embeddingModel || undefined,
          embeddingDimension: form.supportsEmbeddings ? Number(form.embeddingDimension) : undefined,
          priority: Number(form.priority),
          rpm: Number(form.rpm),
        };
        const ok = await save(() =>
          fetch(isEdit ? `/api/settings/ai/providers/${initial!.publicId}` : "/api/settings/ai/providers", {
            method: isEdit ? "PATCH" : "POST",
            headers: jsonHeaders,
            body: JSON.stringify(body),
          }),
        );
        if (ok) onDone();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label className="label">Name</label>
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} required /></div>
        <div className="field"><label className="label">Model</label>
          <input className="input input--mono" value={form.model} onChange={(e) => set("model", e.target.value)} placeholder="gpt-5.2" required /></div>
      </div>
      <div className="field"><label className="label">Base URL (OpenAI-compatible)</label>
        <input className="input input--mono" value={form.baseUrl} onChange={(e) => set("baseUrl", e.target.value)} placeholder="https://api.openai.com/v1" required /></div>
      <div className="field"><label className="label">API key</label>
        <input className="input input--mono" type="password" value={form.apiKey} onChange={(e) => set("apiKey", e.target.value)}
          placeholder={isEdit ? "leave blank to keep the stored key" : "sk-…"} {...(isEdit ? {} : { required: true })} />
        <p className="help">Encrypted at rest; never shown again.</p></div>
      <div className="flex flex-wrap items-center gap-5">
        {(["supportsChat", "supportsVision", "supportsEmbeddings"] as const).map((cap) => (
          <label key={cap} className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
            <input type="checkbox" checked={form[cap]} onChange={(e) => set(cap, e.target.checked)} />
            {cap.replace("supports", "")}
          </label>
        ))}
      </div>
      {form.supportsEmbeddings && (
        <div className="grid grid-cols-2 gap-3">
          <div className="field"><label className="label">Embedding model</label>
            <input className="input input--mono" value={form.embeddingModel} onChange={(e) => set("embeddingModel", e.target.value)} placeholder="text-embedding-3-small" /></div>
          <div className="field"><label className="label">Dimension (pinned)</label>
            <input className="input input--mono" type="number" value={form.embeddingDimension} onChange={(e) => set("embeddingDimension", e.target.value)} />
            <p className="help">Must match the database vector column (default 1536).</p></div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="field"><label className="label">Priority (lower tries first)</label>
          <input className="input input--mono" type="number" value={form.priority} onChange={(e) => set("priority", e.target.value)} /></div>
        <div className="field"><label className="label">Requests / minute</label>
          <input className="input input--mono" type="number" value={form.rpm} onChange={(e) => set("rpm", e.target.value)} /></div>
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn btn--ghost" onClick={onDone}>Cancel</button>
        <SaveButton state={state}>{isEdit ? "Save provider" : "Add provider"}</SaveButton>
      </div>
    </form>
  );
}

export function AiSettings() {
  const { confirm } = useDialog();
  const [providers, setProviders] = useState<Provider[]>([]);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [tests, setTests] = useState<Record<string, TestResult | "running">>({});
  const [reembed, setReembed] = useState<Reembed>(null);

  const reload = useCallback(async () => {
    const res = await fetch("/api/settings/ai/providers").catch(() => null);
    if (res?.ok) setProviders(await res.json());
    const rr = await fetch("/api/settings/reembed").catch(() => null);
    if (rr?.ok) setReembed(await rr.json());
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const patch = async (publicId: string, body: object) => {
    await fetch(`/api/settings/ai/providers/${publicId}`, { method: "PATCH", headers: jsonHeaders, body: JSON.stringify(body) });
    reload();
  };
  const remove = async (p: Provider) => {
    const ok = await confirm({
      title: `Delete ${p.name}?`,
      message: "This AI provider is removed. Documents it already processed keep their data; new processing fails over to your other providers.",
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    await fetch(`/api/settings/ai/providers/${p.publicId}`, { method: "DELETE" });
    reload();
  };
  const runTest = async (publicId: string) => {
    setTests((t) => ({ ...t, [publicId]: "running" }));
    const res = await fetch(`/api/settings/ai/providers/${publicId}/test`, { method: "POST" }).catch(() => null);
    setTests((t) => ({ ...t, [publicId]: res?.ok ? "running" : t[publicId] }));
    const data = res ? await res.json().catch(() => null) : null;
    setTests((t) => ({ ...t, [publicId]: data ?? { error: { ok: false, error: "test failed" } } }));
  };

  const embeddingProviders = providers.filter((p) => p.supportsEmbeddings);

  return (
    <>
      <div className="settings-head">
        <h2>AI Setup</h2>
        <p>Prioritized providers for reading and classifying documents. Lower priority is tried first; failures fail over to the next.</p>
      </div>

      {providers.map((p) => (
        <div className="mb-3 rounded-lg border border-edge p-4" key={p.publicId}>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-ink">{p.name}</span>
            <span className="font-mono text-sm text-ink-muted">{p.model}</span>
            {p.supportsChat && <span className="chip chip--new">chat</span>}
            {p.supportsVision && <span className="chip chip--new">vision</span>}
            {p.supportsEmbeddings && <span className="chip chip--new">embeddings</span>}
            <span className="font-mono text-sm text-ink-muted">prio {p.priority} · {p.rpm}/min</span>
            <span className="ml-auto flex items-center gap-2">
              {tests[p.publicId] === "running" ? (
                <span className="chip chip--processing"><span className="dot" />testing</span>
              ) : tests[p.publicId] ? (
                Object.entries(tests[p.publicId] as TestResult).map(([cap, r]) => (
                  <span key={cap} className={`chip ${r.ok ? "chip--valid" : "chip--failed"}`} title={r.error}>
                    {cap} {r.ok ? `${r.latencyMs}ms` : "failed"}
                  </span>
                ))
              ) : null}
              <button className="btn btn--secondary btn--sm" onClick={() => runTest(p.publicId)}>Test</button>
              <button className="btn btn--secondary btn--sm" onClick={() => setEditing(editing === p.publicId ? null : p.publicId)}>Edit</button>
              <button className="btn btn--delete btn--sm btn--icononly" onClick={() => remove(p)} aria-label={`Delete ${p.name}`} title="Delete">
                <Trash size={18} />
              </button>
              <Toggle on={p.enabled} label={`${p.name} enabled`} onChange={(v) => patch(p.publicId, { enabled: v })} />
            </span>
          </div>
          <div className="mt-1 font-mono text-sm text-ink-muted">{p.baseUrl}</div>
          {tests[p.publicId] && tests[p.publicId] !== "running" &&
            Object.entries(tests[p.publicId] as TestResult).filter(([, r]) => !r.ok).map(([cap, r]) => (
              <div key={cap} className="banner banner--error mt-2">{cap}: {r.error}</div>
            ))}
          {editing === p.publicId && (
            <ProviderForm
              initial={{ ...EMPTY, ...p, apiKey: "", embeddingModel: p.embeddingModel ?? "", embeddingDimension: p.embeddingDimension ?? 1536 }}
              onDone={() => { setEditing(null); reload(); }}
            />
          )}
        </div>
      ))}

      {editing === "new" ? (
        <ProviderForm initial={null} onDone={() => { setEditing(null); reload(); }} />
      ) : (
        <button className="btn btn--secondary" onClick={() => setEditing("new")}>Add AI provider</button>
      )}

      <div className="settings-head mt-8">
        <h2>Embeddings</h2>
        <p>Semantic search uses one dedicated provider with its own API key. Changing it re-embeds your library in the background.</p>
      </div>
      {embeddingProviders.length === 0 ? (
        <p className="text-ink-muted">No provider with the embeddings capability yet — add one above and tick “Embeddings”.</p>
      ) : (
        embeddingProviders.map((p) => (
          <FormRow key={p.publicId} label={p.name} description={`${p.embeddingModel ?? "model not set"} · ${p.embeddingDimension ?? "?"} dims`}>
            {p.isActiveEmbeddings ? (
              <span className="chip chip--valid">active</span>
            ) : (
              <button className="btn btn--secondary btn--sm" onClick={() => patch(p.publicId, { isActiveEmbeddings: true })}>
                Make active
              </button>
            )}
          </FormRow>
        ))
      )}
      {reembed && (
        <p className="help mt-3">
          Last re-embed: {reembed.embedded}/{reembed.scanned} embedded
          {reembed.failed > 0 ? `, ${reembed.failed} failed (${reembed.firstError})` : ""} · {reembed.finishedAt}
        </p>
      )}
    </>
  );
}
