"use client";

import { useEffect, useState } from "react";
import { FormRow, jsonHeaders, SaveButton, Toggle, useSave } from "@/components/settings/ui";

type MailDto = {
  imap: { host: string; port: number; secure: boolean; user: string; password_set: boolean; pollSeconds: number; alwaysCaptureBody: boolean };
  smtp: { host: string; port: number; secure: boolean; user: string; password_set: boolean; from: string };
};

type TestState = { testing: boolean; result: { ok: boolean; latencyMs?: number; error?: string } | null };
const IDLE_TEST: TestState = { testing: false, result: null };

export function MailSettings() {
  const [data, setData] = useState<MailDto | null>(null);
  const [imapPw, setImapPw] = useState("");
  const [smtpPw, setSmtpPw] = useState("");
  const imapSave = useSave();
  const smtpSave = useSave();
  const [imapTest, setImapTest] = useState<TestState>(IDLE_TEST);
  const [smtpTest, setSmtpTest] = useState<TestState>(IDLE_TEST);

  useEffect(() => {
    fetch("/api/settings/email").then(async (r) => r.ok && setData(await r.json())).catch(() => {});
  }, []);
  if (!data) return <p className="text-ink-muted">Loading…</p>;

  const setImap = (k: string, v: unknown) => setData({ ...data, imap: { ...data.imap, [k]: v } });
  const setSmtp = (k: string, v: unknown) => setData({ ...data, smtp: { ...data.smtp, [k]: v } });

  async function testConnection(kind: "imap" | "smtp", setTest: (s: TestState) => void) {
    setTest({ testing: true, result: null });
    const res = await fetch("/api/settings/email/test", {
      method: "POST", headers: jsonHeaders, body: JSON.stringify({ kind }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setTest({ testing: false, result: body ?? { ok: false, error: "Could not reach the server." } });
  }

  const saveImap = () =>
    fetch("/api/settings/email", {
      method: "PUT", headers: jsonHeaders,
      body: JSON.stringify({ imap: { ...data.imap, password: imapPw || undefined } }),
    });
  const saveSmtp = () =>
    fetch("/api/settings/email", {
      method: "PUT", headers: jsonHeaders,
      body: JSON.stringify({ smtp: { ...data.smtp, password: smtpPw || undefined } }),
    });

  return (
    <>
      <div className="settings-head">
        <h2>Mail ingestion (IMAP)</h2>
        <p>DocuMax polls this mailbox and files attachments — or the mail body itself — into the Inbox. Changes take effect after a worker restart.</p>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await imapSave.save(saveImap);
          if (ok) setImapPw("");
        }}
      >
        <FormRow label="Host"><input className="input input--mono w-64" value={data.imap.host} onChange={(e) => setImap("host", e.target.value)} placeholder="imap.example.com" /></FormRow>
        <FormRow label="Port"><input className="input input--mono w-28" type="number" value={data.imap.port} onChange={(e) => setImap("port", Number(e.target.value))} /></FormRow>
        <FormRow label="TLS" description="Off for plaintext test servers only."><Toggle on={data.imap.secure} label="IMAP TLS" onChange={(v) => setImap("secure", v)} /></FormRow>
        <FormRow label="User"><input className="input input--mono w-64" value={data.imap.user} onChange={(e) => setImap("user", e.target.value)} placeholder="ingest@example.com" /></FormRow>
        <FormRow label="Password" description={data.imap.password_set ? "A password is stored — leave blank to keep it." : "Not set."}>
          <input className="input input--mono w-64" type="password" value={imapPw} onChange={(e) => setImapPw(e.target.value)} />
        </FormRow>
        <FormRow label="Poll every (seconds)"><input className="input input--mono w-28" type="number" min={15} value={data.imap.pollSeconds} onChange={(e) => setImap("pollSeconds", Number(e.target.value))} /></FormRow>
        <FormRow label="Always capture body" description="Also ingest the mail body as a PDF even when attachments exist.">
          <Toggle on={data.imap.alwaysCaptureBody} label="Always capture body" onChange={(v) => setImap("alwaysCaptureBody", v)} />
        </FormRow>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {imapTest.result && (
            <span
              className="text-sm"
              style={{ color: imapTest.result.ok ? "var(--color-success-default)" : "var(--color-danger-default)" }}
            >
              {imapTest.result.ok ? `Connected — ${imapTest.result.latencyMs}ms` : imapTest.result.error}
            </span>
          )}
          <button
            type="button"
            className="btn btn--secondary"
            disabled={imapTest.testing}
            onClick={async () => {
              const ok = await imapSave.save(saveImap);
              if (ok) {
                setImapPw("");
                await testConnection("imap", setImapTest);
              }
            }}
          >
            {imapTest.testing ? "Testing…" : "Save & test connection"}
          </button>
          <SaveButton state={imapSave.state}>Save IMAP</SaveButton>
        </div>
      </form>

      <div className="settings-head mt-8">
        <h2>Outgoing mail (SMTP)</h2>
        <p>Used for expiry reminders to document owners.</p>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await smtpSave.save(saveSmtp);
          if (ok) setSmtpPw("");
        }}
      >
        <FormRow label="Host"><input className="input input--mono w-64" value={data.smtp.host} onChange={(e) => setSmtp("host", e.target.value)} placeholder="smtp.example.com" /></FormRow>
        <FormRow label="Port"><input className="input input--mono w-28" type="number" value={data.smtp.port} onChange={(e) => setSmtp("port", Number(e.target.value))} /></FormRow>
        <FormRow label="TLS"><Toggle on={data.smtp.secure} label="SMTP TLS" onChange={(v) => setSmtp("secure", v)} /></FormRow>
        <FormRow label="User" description="Leave blank for unauthenticated relays."><input className="input input--mono w-64" value={data.smtp.user} onChange={(e) => setSmtp("user", e.target.value)} /></FormRow>
        <FormRow label="Password" description={data.smtp.password_set ? "A password is stored — leave blank to keep it." : "Not set."}>
          <input className="input input--mono w-64" type="password" value={smtpPw} onChange={(e) => setSmtpPw(e.target.value)} />
        </FormRow>
        <FormRow label="From address"><input className="input input--mono w-64" value={data.smtp.from} onChange={(e) => setSmtp("from", e.target.value)} placeholder="documax@example.com" /></FormRow>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {smtpTest.result && (
            <span
              className="text-sm"
              style={{ color: smtpTest.result.ok ? "var(--color-success-default)" : "var(--color-danger-default)" }}
            >
              {smtpTest.result.ok ? `Connected — ${smtpTest.result.latencyMs}ms` : smtpTest.result.error}
            </span>
          )}
          <button
            type="button"
            className="btn btn--secondary"
            disabled={smtpTest.testing}
            onClick={async () => {
              const ok = await smtpSave.save(saveSmtp);
              if (ok) {
                setSmtpPw("");
                await testConnection("smtp", setSmtpTest);
              }
            }}
          >
            {smtpTest.testing ? "Testing…" : "Save & test connection"}
          </button>
          <SaveButton state={smtpSave.state}>Save SMTP</SaveButton>
        </div>
      </form>
    </>
  );
}
