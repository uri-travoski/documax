"use client";

import { X } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { FormRow, jsonHeaders, SaveButton, useSave } from "@/components/settings/ui";

type Status = {
  token_set: boolean;
  registered: boolean;
  url?: string;
  pending?: number;
  lastError?: string | null;
  mode?: "webhook" | "polling";
};
type Sender = { publicId: string; telegramId: string; username: string | null; note: string | null };

export function TelegramSettings() {
  const [status, setStatus] = useState<Status | null>(null);
  const [senders, setSenders] = useState<Sender[]>([]);
  const [token, setToken] = useState("");
  const [newSender, setNewSender] = useState({ telegramId: "", username: "" });
  const tokenSave = useSave();
  const senderSave = useSave();
  const [registerMsg, setRegisterMsg] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const s = await fetch("/api/settings/telegram").catch(() => null);
    if (s?.ok) setStatus(await s.json());
    const w = await fetch("/api/settings/telegram/senders").catch(() => null);
    if (w?.ok) setSenders(await w.json());
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const mode = status?.mode ?? "webhook";
  const changeMode = async (m: "webhook" | "polling") => {
    await fetch("/api/settings/telegram", { method: "PUT", headers: jsonHeaders, body: JSON.stringify({ mode: m }) });
    reload();
  };

  return (
    <>
      <div className="settings-head">
        <h2>Telegram</h2>
        <p>Whitelisted senders message your bot and files land in the Inbox.</p>
      </div>

      <FormRow
        label="Delivery"
        description={
          mode === "polling"
            ? "The worker pulls updates from Telegram — no public URL needed. Works behind Tailscale/NAT; just keep the worker running."
            : "Telegram pushes updates to a public HTTPS webhook URL (set APP_BASE_URL)."
        }
      >
        <div className="flex gap-2">
          <button type="button" className={`filter-chip${mode === "webhook" ? " is-on" : ""}`} onClick={() => changeMode("webhook")}>
            Webhook
          </button>
          <button type="button" className={`filter-chip${mode === "polling" ? " is-on" : ""}`} onClick={() => changeMode("polling")}>
            Long-polling
          </button>
        </div>
      </FormRow>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await tokenSave.save(() =>
            fetch("/api/settings/telegram", { method: "PUT", headers: jsonHeaders, body: JSON.stringify({ token }) }),
          );
          if (ok) {
            setToken("");
            reload();
          }
        }}
      >
        <FormRow label="Bot token" description={status?.token_set ? "A token is stored — leave blank to keep it." : "From @BotFather."}>
          <input className="input input--mono w-72" type="password" value={token} onChange={(e) => setToken(e.target.value)} />
        </FormRow>
        {mode === "webhook" && (
        <FormRow
          label="Webhook"
          description={
            status?.registered
              ? `Registered: ${status.url}${status.pending ? ` · ${status.pending} pending` : ""}`
              : status?.token_set
                ? `Not registered${status?.lastError ? ` — ${status.lastError}` : ""}`
                : "Save a token first."
          }
        >
          <span className={`chip ${status?.registered ? "chip--valid" : "chip--expiring"}`}>
            {status?.registered ? "registered" : "not registered"}
          </span>
          {status?.token_set && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={async () => {
                const res = await fetch("/api/settings/telegram/webhook", { method: "POST" });
                const body = await res.json().catch(() => null);
                setRegisterMsg(res.ok ? "Webhook registered." : body?.error ?? body?.description ?? "Registration failed.");
                reload();
              }}
            >
              Register webhook
            </button>
          )}
        </FormRow>
        )}
        {registerMsg && mode === "webhook" && <p className="help">{registerMsg}</p>}
        <div className="mt-4 flex justify-end"><SaveButton state={tokenSave.state}>Save token</SaveButton></div>
      </form>

      <div className="settings-head mt-8">
        <h2>Allowed senders</h2>
        <p>Only these Telegram user ids can file documents. Everyone else gets a polite decline.</p>
      </div>
      {senders.map((s) => (
        <FormRow key={s.publicId} label={s.username ? `@${s.username}` : s.telegramId} description={s.username ? `id ${s.telegramId}` : (s.note ?? undefined)}>
          <button
            className="btn btn--ghost btn--sm"
            aria-label={`Remove sender ${s.telegramId}`}
            onClick={async () => {
              await fetch(`/api/settings/telegram/senders/${s.publicId}`, { method: "DELETE" });
              reload();
            }}
          >
            <X size={14} /> Remove
          </button>
        </FormRow>
      ))}
      <form
        className="mt-3 flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await senderSave.save(() =>
            fetch("/api/settings/telegram/senders", { method: "POST", headers: jsonHeaders, body: JSON.stringify(newSender) }),
          );
          if (ok) {
            setNewSender({ telegramId: "", username: "" });
            reload();
          }
        }}
      >
        <div className="field"><label className="label">Telegram user id</label>
          <input className="input input--mono w-44" value={newSender.telegramId} onChange={(e) => setNewSender({ ...newSender, telegramId: e.target.value })} placeholder="123456789" required /></div>
        <div className="field"><label className="label">Username (optional)</label>
          <input className="input w-44" value={newSender.username} onChange={(e) => setNewSender({ ...newSender, username: e.target.value })} placeholder="maya" /></div>
        <SaveButton state={senderSave.state}>Add sender</SaveButton>
      </form>
    </>
  );
}
