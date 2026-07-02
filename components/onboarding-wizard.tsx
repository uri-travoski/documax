"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Brand } from "@/components/brand";
import { jsonHeaders } from "@/components/settings/ui";

const STEPS = ["Basics", "AI provider", "Embeddings", "Storage", "Channels", "Done"];

type TestResult = Record<string, { ok: boolean; latencyMs?: number; error?: string }>;

export function OnboardingWizard({ defaultTimezone }: { defaultTimezone: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [basics, setBasics] = useState({ instanceName: "DocuMax", timezone: defaultTimezone });
  const [ai, setAi] = useState({ name: "", baseUrl: "https://api.openai.com/v1", model: "", apiKey: "", supportsVision: true });
  const [aiTest, setAiTest] = useState<TestResult | null>(null);
  const [aiCreated, setAiCreated] = useState<string | null>(null);
  const [embed, setEmbed] = useState({ name: "", baseUrl: "https://api.openai.com/v1", model: "", apiKey: "", embeddingModel: "", embeddingDimension: 1536 });
  const [s3, setS3] = useState({ use: false, endpoint: "", region: "auto", bucket: "", accessKeyId: "", secretAccessKey: "", forcePathStyle: true });
  const [channels, setChannels] = useState({ imapHost: "", imapUser: "", imapPassword: "", telegramToken: "" });

  const next = () => {
    setError(null);
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
      return;
    }
    setBusy(false);
    next();
  }

  const post = async (url: string, method: string, body: object) => {
    const res = await fetch(url, { method, headers: jsonHeaders, body: JSON.stringify(body) });
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `${url} failed`);
    return res.json();
  };

  const finish = async () => {
    setBusy(true);
    await post("/api/settings/general", "PUT", { onboardingComplete: true }).catch(() => {});
    router.push("/inbox");
    router.refresh();
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 p-6">
      <div className="flex flex-col items-center gap-4 pt-6">
        <Brand large />
        <div className="stepper" aria-label="Setup progress">
          {STEPS.map((label, i) => (
            <span key={label} className="flex items-center gap-2">
              {i > 0 && <span className="step-line" />}
              <span className={`step${i === step ? " is-active" : ""}${i < step ? " is-done" : ""}`}>
                <span className="num">{i + 1}</span>
                <span className="only-desktop">{label}</span>
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-lg border border-edge bg-surface p-6 shadow-sm">
        {error && <div className="banner banner--error" role="alert">{error}</div>}

        {step === 0 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">Basics</h1>
            <div className="field"><label className="label">Instance name</label>
              <input className="input" value={basics.instanceName} onChange={(e) => setBasics({ ...basics, instanceName: e.target.value })} /></div>
            <div className="field"><label className="label">Timezone</label>
              <select className="select" value={basics.timezone} onChange={(e) => setBasics({ ...basics, timezone: e.target.value })}>
                {Intl.supportedValuesOf("timeZone").map((tz) => <option key={tz} value={tz}>{tz}</option>)}
              </select>
              <p className="help">Anchors reminders, lifecycle sweeps and date fallbacks.</p></div>
            <div className="flex justify-end">
              <button className="btn btn--primary" disabled={busy}
                onClick={() => run(() => post("/api/settings/general", "PUT", basics).then(() => undefined))}>
                Continue
              </button>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">AI provider</h1>
            <p className="text-ink-secondary">Reads and classifies every document. Any OpenAI-compatible API works. You can add more later with failover priorities.</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="field"><label className="label">Name</label>
                <input className="input" value={ai.name} onChange={(e) => setAi({ ...ai, name: e.target.value })} placeholder="OpenAI" /></div>
              <div className="field"><label className="label">Model</label>
                <input className="input input--mono" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder="gpt-5.2" /></div>
            </div>
            <div className="field"><label className="label">Base URL</label>
              <input className="input input--mono" value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} /></div>
            <div className="field"><label className="label">API key</label>
              <input className="input input--mono" type="password" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} /></div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
              <input type="checkbox" checked={ai.supportsVision} onChange={(e) => setAi({ ...ai, supportsVision: e.target.checked })} />
              Supports vision (reads photos and scanned PDFs)
            </label>
            {aiTest && (
              <div className="flex gap-2">
                {Object.entries(aiTest).map(([cap, r]) => (
                  <span key={cap} className={`chip ${r.ok ? "chip--valid" : "chip--failed"}`} title={r.error}>
                    {cap} {r.ok ? `${r.latencyMs}ms` : `failed — ${r.error?.slice(0, 60)}`}
                  </span>
                ))}
              </div>
            )}
            <div className="flex justify-between">
              <button className="btn btn--ghost" onClick={next}>Skip for now</button>
              <button className="btn btn--primary" disabled={busy || !ai.name || !ai.model || (!ai.apiKey && !aiCreated)}
                onClick={() =>
                  run(async () => {
                    let publicId = aiCreated;
                    if (!publicId) {
                      const created = await post("/api/settings/ai/providers", "POST", { ...ai, supportsChat: true, priority: 10 });
                      publicId = created.publicId as string;
                      setAiCreated(publicId);
                    }
                    const test = await post(`/api/settings/ai/providers/${publicId}/test`, "POST", {});
                    setAiTest(test);
                    if (Object.values(test as TestResult).some((r) => !r.ok)) {
                      throw new Error("The live test failed — check the key and URL, then Save & test again (or skip).");
                    }
                  })
                }>
                {busy ? "Testing…" : "Save & test"}
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">Embeddings (optional)</h1>
            <p className="text-ink-secondary">A separate provider and API key just for semantic search. Skip it and search stays keyword-only — you can enable it any time.</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="field"><label className="label">Name</label>
                <input className="input" value={embed.name} onChange={(e) => setEmbed({ ...embed, name: e.target.value })} placeholder="OpenAI embeddings" /></div>
              <div className="field"><label className="label">Embedding model</label>
                <input className="input input--mono" value={embed.embeddingModel} onChange={(e) => setEmbed({ ...embed, embeddingModel: e.target.value })} placeholder="text-embedding-3-small" /></div>
            </div>
            <div className="field"><label className="label">Base URL</label>
              <input className="input input--mono" value={embed.baseUrl} onChange={(e) => setEmbed({ ...embed, baseUrl: e.target.value })} /></div>
            <div className="field"><label className="label">API key (separate)</label>
              <input className="input input--mono" type="password" value={embed.apiKey} onChange={(e) => setEmbed({ ...embed, apiKey: e.target.value })} /></div>
            <div className="flex justify-between">
              <button className="btn btn--ghost" onClick={next}>Skip</button>
              <button className="btn btn--primary" disabled={busy || !embed.name || !embed.apiKey || !embed.embeddingModel}
                onClick={() =>
                  run(async () => {
                    const created = await post("/api/settings/ai/providers", "POST", {
                      name: embed.name, baseUrl: embed.baseUrl, model: embed.embeddingModel,
                      apiKey: embed.apiKey, supportsEmbeddings: true,
                      embeddingModel: embed.embeddingModel, embeddingDimension: Number(embed.embeddingDimension), priority: 50,
                    });
                    await post(`/api/settings/ai/providers/${created.publicId}`, "PATCH", { isActiveEmbeddings: true });
                  })
                }>
                Save & activate
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">Storage</h1>
            <p className="text-ink-secondary">Files live on local disk by default — zero setup. Switch to S3-compatible storage (R2, MinIO, AWS) if you prefer.</p>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-secondary">
              <input type="checkbox" checked={s3.use} onChange={(e) => setS3({ ...s3, use: e.target.checked })} />
              Use S3-compatible storage
            </label>
            {s3.use && (
              <div className="grid grid-cols-2 gap-3">
                <div className="field"><label className="label">Endpoint</label>
                  <input className="input input--mono" value={s3.endpoint} onChange={(e) => setS3({ ...s3, endpoint: e.target.value })} placeholder="https://…r2.cloudflarestorage.com" /></div>
                <div className="field"><label className="label">Bucket</label>
                  <input className="input input--mono" value={s3.bucket} onChange={(e) => setS3({ ...s3, bucket: e.target.value })} /></div>
                <div className="field"><label className="label">Access key id</label>
                  <input className="input input--mono" value={s3.accessKeyId} onChange={(e) => setS3({ ...s3, accessKeyId: e.target.value })} /></div>
                <div className="field"><label className="label">Secret access key</label>
                  <input className="input input--mono" type="password" value={s3.secretAccessKey} onChange={(e) => setS3({ ...s3, secretAccessKey: e.target.value })} /></div>
              </div>
            )}
            <div className="flex justify-between">
              <button className="btn btn--ghost" onClick={next}>Keep local storage</button>
              <button className="btn btn--primary" disabled={busy || (s3.use && (!s3.bucket || !s3.accessKeyId || !s3.secretAccessKey))}
                onClick={() =>
                  run(() =>
                    post("/api/settings/storage", "PUT", s3.use ? { provider: "s3", s3 } : { provider: "local" }).then(() => undefined),
                  )
                }>
                Save storage
              </button>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">Capture channels (optional)</h1>
            <p className="text-ink-secondary">Both configurable later under Settings — skip freely.</p>
            <div className="field"><label className="label">IMAP host (email ingestion)</label>
              <input className="input input--mono" value={channels.imapHost} onChange={(e) => setChannels({ ...channels, imapHost: e.target.value })} placeholder="imap.example.com" /></div>
            {channels.imapHost && (
              <div className="grid grid-cols-2 gap-3">
                <div className="field"><label className="label">IMAP user</label>
                  <input className="input input--mono" value={channels.imapUser} onChange={(e) => setChannels({ ...channels, imapUser: e.target.value })} /></div>
                <div className="field"><label className="label">IMAP password</label>
                  <input className="input input--mono" type="password" value={channels.imapPassword} onChange={(e) => setChannels({ ...channels, imapPassword: e.target.value })} /></div>
              </div>
            )}
            <div className="field"><label className="label">Telegram bot token</label>
              <input className="input input--mono" type="password" value={channels.telegramToken} onChange={(e) => setChannels({ ...channels, telegramToken: e.target.value })} placeholder="from @BotFather" /></div>
            <div className="flex justify-between">
              <button className="btn btn--ghost" onClick={next}>Skip</button>
              <button className="btn btn--primary" disabled={busy}
                onClick={() =>
                  run(async () => {
                    if (channels.imapHost) {
                      await post("/api/settings/email", "PUT", {
                        imap: { host: channels.imapHost, user: channels.imapUser, password: channels.imapPassword || undefined },
                      });
                    }
                    if (channels.telegramToken) {
                      await post("/api/settings/telegram", "PUT", { token: channels.telegramToken });
                    }
                  })
                }>
                Save channels
              </button>
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <h1 className="font-display text-xl font-semibold text-ink">All set</h1>
            <p className="text-ink-secondary">
              Documents you upload, email in, or send to your bot land in the Inbox with
              AI-suggested metadata. You approve them into the library — nothing is filed
              without you. Everything here can be changed under Settings.
            </p>
            <div className="flex justify-end">
              <button className="btn btn--primary" disabled={busy} onClick={finish}>
                Open the Inbox
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
