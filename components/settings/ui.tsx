"use client";

import { useState } from "react";

export function FormRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="form-row">
      <div>
        <div className="rk">{label}</div>
        {description && <div className="rd">{description}</div>}
      </div>
      <div className="rc">{children}</div>
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      className={`toggle${on ? " is-on" : ""}`}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
    />
  );
}

export type SaveState = { kind: "idle" | "saving" | "saved" | "error"; message?: string };

export function SaveButton({ state, children = "Save" }: { state: SaveState; children?: React.ReactNode }) {
  return (
    <span className="flex items-center gap-3">
      {state.kind === "saved" && <span className="chip chip--valid">saved</span>}
      {state.kind === "error" && (
        <span className="text-sm" style={{ color: "var(--color-danger-default)" }} role="alert">
          {state.message}
        </span>
      )}
      <button className="btn btn--primary" type="submit" disabled={state.kind === "saving"}>
        {state.kind === "saving" ? "Saving…" : children}
      </button>
    </span>
  );
}

// shared save-state machine for settings forms
export function useSave() {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  async function save(fn: () => Promise<Response | null>): Promise<boolean> {
    setState({ kind: "saving" });
    const res = await fn().catch(() => null);
    if (res?.ok) {
      setState({ kind: "saved" });
      setTimeout(() => setState({ kind: "idle" }), 2500);
      return true;
    }
    const body = await res?.json().catch(() => null);
    setState({ kind: "error", message: body?.error ?? "Save failed — check the connection." });
    return false;
  }
  return { state, save };
}

export const jsonHeaders = { "Content-Type": "application/json" };
