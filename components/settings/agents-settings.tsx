"use client";

import { Copy, Plus, Trash } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/dialog";

type Agent = { publicId: string; name: string; enabled: boolean; lastUsedAt: string | null; createdAt: string };

const jsonHeaders = { "Content-Type": "application/json" };

export function AgentsSettings() {
  const { confirm } = useDialog();
  const [list, setList] = useState<Agent[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const reload = useCallback(async () => {
    const res = await fetch("/api/api-keys").catch(() => null);
    if (res?.ok) setList(await res.json());
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  async function create() {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/api-keys", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: name.trim() }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      const d = await res.json();
      setNewKey({ name: d.name, key: d.key });
      setCopied(false);
      setName("");
      reload();
    } else {
      setError((await res?.json().catch(() => null))?.error ?? "Could not create agent.");
    }
  }

  async function revoke(a: Agent) {
    const ok = await confirm({
      title: `Revoke "${a.name}"?`,
      message: "Its API key stops working immediately. This cannot be undone.",
      confirmLabel: "Revoke",
      danger: true,
    });
    if (!ok) return;
    await fetch(`/api/api-keys/${a.publicId}`, { method: "DELETE" });
    reload();
  }

  return (
    <>
      <div className="settings-head">
        <h2>AI Agents</h2>
        <p>
          API users with full app access <em>except</em> settings and deleting documents. Give an agent a key so it can
          upload and manage documents programmatically with <code>Authorization: Bearer &lt;key&gt;</code>.
        </p>
      </div>

      {newKey && (
        <div className="banner banner--ok flex-col gap-2">
          <span className="font-medium">Key for “{newKey.name}” — copy it now, it is shown only once.</span>
          <div className="flex w-full items-center gap-2">
            <code className="input input--mono min-w-0 flex-1 truncate">{newKey.key}</code>
            <button
              className="btn btn--secondary btn--sm"
              onClick={() => {
                navigator.clipboard?.writeText(newKey.key).catch(() => {});
                setCopied(true);
              }}
            >
              <Copy size={14} /> {copied ? "Copied" : "Copy"}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={() => setNewKey(null)}>
              Done
            </button>
          </div>
        </div>
      )}

      <div className="flex items-end gap-2">
        <div className="field flex-1">
          <label className="label">New agent name</label>
          <input
            className="input"
            value={name}
            placeholder="e.g. Home Assistant"
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && create()}
          />
        </div>
        <button className="btn btn--primary" onClick={create} disabled={busy || !name.trim()}>
          <Plus size={14} /> Create agent
        </button>
      </div>
      {error && <div className="banner banner--error">{error}</div>}

      {list.length > 0 ? (
        <div className="doc-list">
          {list.map((a) => (
            <div className="rule-item" key={a.publicId}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium text-ink">{a.name}</span>
                <span className="text-sm text-ink-muted">
                  Last used {a.lastUsedAt ? new Date(a.lastUsedAt).toLocaleString() : "never"}
                </span>
              </span>
              <button className="btn btn--danger btn--sm btn--icononly" aria-label={`Revoke ${a.name}`} onClick={() => revoke(a)}>
                <Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-ink-muted">No agents yet.</p>
      )}
    </>
  );
}
