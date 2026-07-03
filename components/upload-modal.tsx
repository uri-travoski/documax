"use client";

import { CheckCircle, Copy, WarningCircle, X } from "@phosphor-icons/react";
import { UploadIcon } from "@/components/icons";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

type ItemState = { name: string; status: "uploading" | "done" | "duplicate" | "error"; detail?: string };

export function UploadModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<ItemState[]>([]);
  const [over, setOver] = useState(false);

  async function upload(files: FileList | File[]) {
    const list = [...files];
    if (!list.length) return;
    setItems((prev) => [...prev, ...list.map((f) => ({ name: f.name, status: "uploading" as const }))]);
    for (const file of list) {
      const form = new FormData();
      form.append("files", file);
      const res = await fetch("/api/documents", { method: "POST", body: form }).catch(() => null);
      const body = await res?.json().catch(() => null);
      const result = body?.results?.[0];
      setItems((prev) =>
        prev.map((it) =>
          it.name === file.name && it.status === "uploading"
            ? result?.kind === "created"
              ? { name: it.name, status: "done" }
              : result?.kind === "duplicate"
                ? { name: it.name, status: "duplicate", detail: "Already in your library" }
                : { name: it.name, status: "error", detail: result?.reason ?? body?.error ?? "Upload failed" }
            : it,
        ),
      );
    }
    router.refresh();
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Upload documents">
      <div className="modal">
        <div className="modal-head">
          <span className="font-display font-semibold">Upload documents</span>
          <button className="btn btn--ghost btn--sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div
            className={`dropzone${over ? " is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              upload(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
          >
            <span style={{ color: "var(--color-accent-default)" }}>
              <UploadIcon size={32} />
            </span>
            <p className="mt-2">Drag files here, or click to choose</p>
            <p className="help mt-1">Any format — PDF, Word, Excel, PowerPoint, photos, unknown files</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            hidden
            onChange={(e) => e.target.files && upload(e.target.files)}
          />
          {items.length > 0 && (
            <div className="mt-3">
              {items.map((it, i) => (
                <div className="upload-item" key={`${it.name}-${i}`}>
                  {it.status === "uploading" && <span className="skeleton h-4 w-4 rounded-full" />}
                  {it.status === "done" && <CheckCircle size={18} style={{ color: "var(--color-success-default)" }} />}
                  {it.status === "duplicate" && <Copy size={18} weight="bold" style={{ color: "var(--color-warning-default)" }} />}
                  {it.status === "error" && <WarningCircle size={18} weight="fill" style={{ color: "var(--color-danger-default)" }} />}
                  <span className="upload-name min-w-0 flex-1 truncate">{it.name}</span>
                  {it.detail && (
                    <span
                      className={
                        it.status === "duplicate"
                          ? "upload-badge upload-badge--dup"
                          : it.status === "error"
                            ? "upload-badge upload-badge--err"
                            : "text-ink-muted"
                      }
                    >
                      {it.detail}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="modal-foot">
          <button className="btn btn--secondary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
