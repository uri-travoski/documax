"use client";

import { useEffect, useRef, useState } from "react";
import { useDialog } from "@/components/dialog";
import { jsonHeaders } from "@/components/settings/ui";

type Provider = "local" | "s3" | "gdrive";

const PROVIDERS: [Provider, string][] = [
  ["local", "On this server"],
  ["s3", "S3 / R2 / B2"],
  ["gdrive", "Google Drive"],
];
const labelFor = (p: string) => PROVIDERS.find(([id]) => id === p)?.[1] ?? p;

type MoveProgress = {
  total: number;
  moved: number;
  failed: number;
  currentFile: string | null;
  etaSeconds: number | null;
  source: string;
  destination: string;
};
type MoveOutcome = {
  total: number;
  moved: number;
  failed: number;
  source: string;
  destination: string;
  errors: { publicId: string; message: string }[];
  finishedAt: string;
  aborted?: string;
};

function fmtEta(seconds: number | null): string {
  if (seconds == null) return "estimating…";
  if (seconds < 1) return "almost done";
  if (seconds < 60) return `~${Math.ceil(seconds)}s remaining`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `~${m}m ${s}s remaining`;
}

const POLL_MS = 1500;

export function MoveFiles() {
  const { confirm } = useDialog();
  const [source, setSource] = useState<Provider>("local");
  const [destination, setDestination] = useState<Provider>("s3");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<MoveProgress | null>(null);
  const [lastOutcome, setLastOutcome] = useState<MoveOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const wasRunning = useRef(false);

  const destOptions = PROVIDERS.filter(([id]) => id !== source);

  // if the current destination becomes the same as a newly-picked source, hop
  // it to the next available option rather than leaving an invalid selection
  useEffect(() => {
    if (destination === source) {
      const next = PROVIDERS.find(([id]) => id !== source)?.[0];
      if (next) setDestination(next);
    }
  }, [source, destination]);

  async function poll() {
    const res = await fetch("/api/settings/storage/move").catch(() => null);
    if (!res?.ok) return;
    const j = await res.json();
    setRunning(j.running);
    setProgress(j.progress);
    setLastOutcome(j.lastOutcome);
    if (!j.running && timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    // a completed move may have switched the active storage provider — the
    // Storage card above fetches its own config once on mount and has no way
    // to know that happened, so reload to pick up the fresh chip state
    if (wasRunning.current && !j.running) window.location.reload();
    wasRunning.current = j.running;
  }

  useEffect(() => {
    poll();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (running && !timer.current) timer.current = setInterval(poll, POLL_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  async function onMove() {
    setError(null);
    const ok = await confirm({
      title: "Move all documents?",
      message: `Every document currently on "${labelFor(source)}" will be copied to "${labelFor(
        destination,
      )}", verified, then removed from "${labelFor(source)}". Records are kept exactly as they are — this can take a while for a large library.`,
      confirmLabel: "Move",
    });
    if (!ok) return;

    setStarting(true);
    const res = await fetch("/api/settings/storage/move", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ source, destination }),
    }).catch(() => null);
    setStarting(false);

    if (!res?.ok) {
      const body = await res?.json().catch(() => null);
      setError(body?.error ?? "Could not start the move — check the connection.");
      return;
    }
    setLastOutcome(null);
    setRunning(true);
    poll();
    if (!timer.current) timer.current = setInterval(poll, POLL_MS);
  }

  const done = progress ? progress.moved + progress.failed : 0;
  const pct = progress && progress.total > 0 ? Math.round((done / progress.total) * 100) : progress ? 100 : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="settings-head mt-8">
        <h2>Move files</h2>
        <p>
          Relocate every document from one storage backend to another. Records are kept exactly
          as they are — only the stored file moves, and previews open from the new location once
          it&apos;s done.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="field" style={{ width: 200 }}>
          <label className="label" htmlFor="move-source">From</label>
          <select
            id="move-source"
            className="select"
            value={source}
            disabled={running}
            onChange={(e) => setSource(e.target.value as Provider)}
          >
            {PROVIDERS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ width: 200 }}>
          <label className="label" htmlFor="move-destination">To</label>
          <select
            id="move-destination"
            className="select"
            value={destination}
            disabled={running}
            onChange={(e) => setDestination(e.target.value as Provider)}
          >
            {destOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" className="btn btn--primary" disabled={running || starting} onClick={onMove}>
          {starting ? "Starting…" : running ? "Moving…" : "Move"}
        </button>
      </div>

      {error && (
        <div className="banner banner--error" role="alert">
          {error}
        </div>
      )}

      {running && progress && (
        <div className="flex flex-col gap-2">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm text-ink-secondary">
            <span>
              {done} / {progress.total} moved
            </span>
            {progress.failed > 0 && (
              <span style={{ color: "var(--color-danger-default)" }}>{progress.failed} failed</span>
            )}
            <span>{fmtEta(progress.etaSeconds)}</span>
            {progress.currentFile && <span className="font-mono text-ink-muted">{progress.currentFile}</span>}
          </div>
        </div>
      )}

      {!running && lastOutcome && (
        <div className="text-sm text-ink-secondary">
          {lastOutcome.aborted ? (
            <span style={{ color: "var(--color-danger-default)" }}>Move aborted: {lastOutcome.aborted}</span>
          ) : (
            <>
              Finished: {lastOutcome.moved}/{lastOutcome.total} moved from {labelFor(lastOutcome.source)} to{" "}
              {labelFor(lastOutcome.destination)}
              {lastOutcome.failed > 0 && (
                <span style={{ color: "var(--color-danger-default)" }}>
                  , {lastOutcome.failed} failed{lastOutcome.errors[0] ? ` (${lastOutcome.errors[0].message})` : ""}
                </span>
              )}{" "}
              · {lastOutcome.finishedAt}
            </>
          )}
        </div>
      )}
    </div>
  );
}
