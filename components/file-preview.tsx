"use client";

import { DownloadSimple, Eye, X } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { FileTypeIcon } from "@/components/file-type-icon";

// "File" row with Preview (opens a mobile-friendly modal) + Download (saves
// the file). Replaces the old always-on inline preview pane.
export function FilePreview({
  fileUrl,
  title,
  filename,
  sizeLabel,
  previewKind,
  ext,
}: {
  fileUrl: string | null;
  title: string;
  filename: string;
  sizeLabel: string;
  previewKind: "image" | "pdf" | "none";
  ext: string | null;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="card card--pad file-row">
      <span className="field-key">File</span>
      <span className="flex flex-wrap items-center gap-2">
        <button className="btn btn--secondary btn--sm" onClick={() => setOpen(true)} disabled={!fileUrl}>
          <Eye size={14} /> Preview
        </button>
        {fileUrl && (
          <a className="btn btn--secondary btn--sm" href={fileUrl} download={filename}>
            <DownloadSimple size={14} /> Download
          </a>
        )}
        <span className="min-w-0 truncate text-sm text-ink-muted only-desktop">
          {filename} · {sizeLabel}
        </span>
      </span>

      {open && (
        <div className="overlay" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <div className="modal modal--preview" role="dialog" aria-modal="true" aria-label={`Preview of ${title}`}>
            <div className="modal-head">
              <span className="min-w-0 truncate font-display font-semibold">{title}</span>
              <span className="flex flex-shrink-0 items-center gap-2">
                {fileUrl && (
                  <a className="btn btn--ghost btn--sm" href={fileUrl} download={filename}>
                    <DownloadSimple size={14} />
                    <span className="only-desktop">Download</span>
                  </a>
                )}
                <button className="btn btn--ghost btn--sm btn--icononly" onClick={() => setOpen(false)} aria-label="Close preview">
                  <X size={16} />
                </button>
              </span>
            </div>
            <div className="preview-modal-body">
              {previewKind === "image" && fileUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl} alt={title} />
              ) : previewKind === "pdf" && fileUrl ? (
                <iframe src={fileUrl} title={`Preview of ${title}`} />
              ) : (
                <div className="preview-empty">
                  <FileTypeIcon ext={ext} className="h-20 w-auto" />
                  <span className="text-sm text-ink-secondary">No inline preview for this file type — download to view it.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
