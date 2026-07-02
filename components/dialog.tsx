"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

type ConfirmOpts = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};
type PromptOpts = ConfirmOpts & { placeholder?: string; defaultValue?: string; inputType?: string };

type Pending =
  | { kind: "confirm"; opts: ConfirmOpts; resolve: (v: boolean) => void }
  | { kind: "prompt"; opts: PromptOpts; resolve: (v: string | null) => void };

const DialogContext = createContext<{
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
  promptText: (opts: PromptOpts) => Promise<string | null>;
} | null>(null);

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error("useDialog must be used inside DialogProvider");
  return ctx;
}

// App-themed confirm/prompt to replace browser window.confirm/prompt.
export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [value, setValue] = useState("");

  const confirm = useCallback(
    (opts: ConfirmOpts) => new Promise<boolean>((resolve) => setPending({ kind: "confirm", opts, resolve })),
    [],
  );
  const promptText = useCallback(
    (opts: PromptOpts) =>
      new Promise<string | null>((resolve) => {
        setValue(opts.defaultValue ?? "");
        setPending({ kind: "prompt", opts, resolve });
      }),
    [],
  );

  const cancelValue = pending?.kind === "prompt" ? null : false;
  const close = useCallback(
    (result: boolean | string | null) => {
      setPending((p) => {
        if (p) (p.resolve as (v: boolean | string | null) => void)(result);
        return null;
      });
    },
    [],
  );

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(cancelValue);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, cancelValue, close]);

  const accept = () => close(pending?.kind === "prompt" ? value : true);

  return (
    <DialogContext.Provider value={{ confirm, promptText }}>
      {children}
      {pending && (
        <div
          className="overlay"
          onClick={(e) => e.target === e.currentTarget && close(cancelValue)}
        >
          <div className="modal" style={{ maxWidth: 440 }} role="alertdialog" aria-modal="true" aria-label={pending.opts.title}>
            <div className="modal-head">
              <span className="font-display font-semibold">{pending.opts.title}</span>
            </div>
            <div className="modal-body flex flex-col gap-3">
              {pending.opts.message && <p className="text-ink-secondary">{pending.opts.message}</p>}
              {pending.kind === "prompt" && (
                <input
                  className="input"
                  autoFocus
                  type={pending.opts.inputType ?? "text"}
                  placeholder={pending.opts.placeholder}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && accept()}
                />
              )}
            </div>
            <div className="modal-foot">
              <button className="btn btn--ghost" onClick={() => close(cancelValue)}>
                {pending.opts.cancelLabel ?? "Cancel"}
              </button>
              <button
                className={`btn ${pending.opts.danger ? "btn--danger" : "btn--primary"}`}
                autoFocus={pending.kind === "confirm"}
                onClick={accept}
              >
                {pending.opts.confirmLabel ?? (pending.kind === "prompt" ? "Save" : "Confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}
