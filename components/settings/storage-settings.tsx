"use client";

import { useEffect, useState } from "react";
import { FormRow, jsonHeaders, SaveButton, Toggle, useSave } from "@/components/settings/ui";

type Config = {
  provider: "local" | "s3" | "gdrive";
  s3: { endpoint: string; region: string; bucket: string; accessKeyId: string; forcePathStyle: boolean; secretAccessKey_set: boolean };
  gdrive: { clientId: string; folderId: string; clientSecret_set: boolean; refreshToken_set: boolean };
};

const PROVIDERS: [Config["provider"], string][] = [
  ["local", "On this server"],
  ["s3", "S3 / R2 / B2"],
  ["gdrive", "Google Drive"],
];

const S3_PRESETS = {
  s3: { label: "AWS S3", endpoint: "", region: "us-east-1", forcePathStyle: false },
  r2: { label: "Cloudflare R2", endpoint: "https://<account-id>.r2.cloudflarestorage.com", region: "auto", forcePathStyle: false },
  b2: { label: "Backblaze B2", endpoint: "https://s3.<region>.backblazeb2.com", region: "<region>", forcePathStyle: true },
};

export function StorageSettings() {
  const { state, save } = useSave();
  const [cfg, setCfg] = useState<Config | null>(null);
  const [s3secret, setS3secret] = useState("");
  const [gSecret, setGSecret] = useState("");
  const [gRefresh, setGRefresh] = useState("");
  const [test, setTest] = useState<{ ok: boolean; msg: string } | null>(null);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    fetch("/api/settings/storage").then((r) => r.json()).then(setCfg).catch(() => {});
  }, []);
  if (!cfg) return <p className="text-ink-muted">Loading…</p>;

  const setProvider = (provider: Config["provider"]) => { setCfg({ ...cfg, provider }); setTest(null); };
  const setS3 = (patch: Partial<Config["s3"]>) => setCfg({ ...cfg, s3: { ...cfg.s3, ...patch } });
  const setGd = (patch: Partial<Config["gdrive"]>) => setCfg({ ...cfg, gdrive: { ...cfg.gdrive, ...patch } });
  const preset = (p: keyof typeof S3_PRESETS) =>
    setS3({ endpoint: S3_PRESETS[p].endpoint, region: S3_PRESETS[p].region, forcePathStyle: S3_PRESETS[p].forcePathStyle });

  const payload = () => ({
    provider: cfg.provider,
    s3: {
      endpoint: cfg.s3.endpoint, region: cfg.s3.region, bucket: cfg.s3.bucket,
      accessKeyId: cfg.s3.accessKeyId, forcePathStyle: cfg.s3.forcePathStyle,
      ...(s3secret ? { secretAccessKey: s3secret } : {}),
    },
    gdrive: {
      clientId: cfg.gdrive.clientId, folderId: cfg.gdrive.folderId,
      ...(gSecret ? { clientSecret: gSecret } : {}),
      ...(gRefresh ? { refreshToken: gRefresh } : {}),
    },
  });
  const put = () => fetch("/api/settings/storage", { method: "PUT", headers: jsonHeaders, body: JSON.stringify(payload()) });
  const clearSecrets = () => { setS3secret(""); setGSecret(""); setGRefresh(""); };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await save(put)) clearSecrets();
  };
  const onTest = async () => {
    setTesting(true);
    setTest(null);
    const saved = await put();
    if (!saved.ok) { setTest({ ok: false, msg: "Could not save settings." }); setTesting(false); return; }
    clearSecrets();
    const res = await fetch("/api/settings/storage/test", { method: "POST", headers: jsonHeaders, body: JSON.stringify({ provider: cfg.provider }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setTest(j?.ok ? { ok: true, msg: "Connection OK — wrote, read and deleted a test file." } : { ok: false, msg: j?.error ?? "Connection failed." });
    setTesting(false);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <div className="settings-head">
        <h2>Storage</h2>
        <p>Where new documents are stored. Changing this affects new uploads only — existing files keep working from wherever they were saved.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PROVIDERS.map(([id, label]) => (
          <button type="button" key={id} className={`filter-chip${cfg.provider === id ? " is-on" : ""}`} onClick={() => setProvider(id)}>
            {cfg.provider === id && <span className="dot" />}
            {label}{cfg.provider === id ? " - Active" : ""}
          </button>
        ))}
      </div>

      {cfg.provider === "local" && (
        <p className="text-ink-secondary">Files are stored on the server&apos;s document volume. No configuration needed.</p>
      )}

      {cfg.provider === "s3" && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <span className="label">Preset</span>
            {(["s3", "r2", "b2"] as const).map((p) => (
              <button type="button" key={p} className="btn btn--ghost btn--sm" onClick={() => preset(p)}>{S3_PRESETS[p].label}</button>
            ))}
          </div>
          <FormRow label="Endpoint" description="Blank for AWS S3; the R2 / B2 URL otherwise.">
            <input className="input" value={cfg.s3.endpoint} placeholder="https://…" onChange={(e) => setS3({ endpoint: e.target.value })} />
          </FormRow>
          <FormRow label="Region"><input className="input" value={cfg.s3.region} placeholder="auto / us-east-1" onChange={(e) => setS3({ region: e.target.value })} /></FormRow>
          <FormRow label="Bucket"><input className="input" value={cfg.s3.bucket} onChange={(e) => setS3({ bucket: e.target.value })} /></FormRow>
          <FormRow label="Access key ID"><input className="input" value={cfg.s3.accessKeyId} onChange={(e) => setS3({ accessKeyId: e.target.value })} /></FormRow>
          <FormRow label="Secret access key" description={cfg.s3.secretAccessKey_set ? "Stored — leave blank to keep it." : undefined}>
            <input className="input" type="password" autoComplete="off" value={s3secret}
              placeholder={cfg.s3.secretAccessKey_set ? "•••••••• (set)" : ""} onChange={(e) => setS3secret(e.target.value)} />
          </FormRow>
          <FormRow label="Path-style URLs" description="On for Backblaze B2 / MinIO; off for AWS S3 and R2.">
            <Toggle on={cfg.s3.forcePathStyle} label="Path-style URLs" onChange={(v) => setS3({ forcePathStyle: v })} />
          </FormRow>
        </>
      )}

      {cfg.provider === "gdrive" && (
        <>
          <div className="banner banner--ok flex-col items-start gap-1">
            <span className="font-medium">Personal Google account (not Workspace).</span>
            <span className="text-sm">
              In Google Cloud: enable the Drive API, create an OAuth client (scope <code>drive.file</code>), and obtain a
              refresh token. Paste the values below — a self-hosted HTTP install must paste credentials because the
              in-browser connect flow needs HTTPS.
            </span>
            <span className="text-sm font-medium">
              Important: set the OAuth consent screen&apos;s publishing status to &ldquo;In production&rdquo;. While it is
              in &ldquo;Testing&rdquo;, Google expires refresh tokens after 7 days and Drive storage stops working weekly.
            </span>
          </div>
          <FormRow label="Client ID"><input className="input" value={cfg.gdrive.clientId} onChange={(e) => setGd({ clientId: e.target.value })} /></FormRow>
          <FormRow label="Client secret" description={cfg.gdrive.clientSecret_set ? "Stored — leave blank to keep it." : undefined}>
            <input className="input" type="password" autoComplete="off" value={gSecret}
              placeholder={cfg.gdrive.clientSecret_set ? "•••••••• (set)" : ""} onChange={(e) => setGSecret(e.target.value)} />
          </FormRow>
          <FormRow label="Refresh token" description={cfg.gdrive.refreshToken_set ? "Stored — leave blank to keep it." : undefined}>
            <input className="input" type="password" autoComplete="off" value={gRefresh}
              placeholder={cfg.gdrive.refreshToken_set ? "•••••••• (set)" : ""} onChange={(e) => setGRefresh(e.target.value)} />
          </FormRow>
          <FormRow label="Folder ID" description="The Drive folder to store files in. Blank = My Drive root.">
            <input className="input" value={cfg.gdrive.folderId} placeholder="root" onChange={(e) => setGd({ folderId: e.target.value })} />
          </FormRow>
        </>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SaveButton state={state} />
        {cfg.provider !== "local" && (
          <button type="button" className="btn btn--secondary" onClick={onTest} disabled={testing}>
            {testing ? "Testing…" : "Save & test connection"}
          </button>
        )}
        {test && (
          <span className="text-sm" style={{ color: test.ok ? "var(--color-success-default)" : "var(--color-danger-default)" }}>
            {test.msg}
          </span>
        )}
      </div>
    </form>
  );
}
