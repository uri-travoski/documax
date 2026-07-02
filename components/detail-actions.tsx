"use client";

import { ArrowClockwise, Trash } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ApproveButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn--primary"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch("/api/documents/approve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicIds: [publicId] }),
        });
        setBusy(false);
        router.refresh();
      }}
    >
      {busy ? "Approving…" : "Approve"}
    </button>
  );
}

export function RetryButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn--secondary btn--sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await fetch(`/api/documents/${publicId}/retry`, { method: "POST" });
        setBusy(false);
        router.refresh();
      }}
    >
      <ArrowClockwise size={14} />
      {busy ? "Requeuing…" : "Retry"}
    </button>
  );
}

export function DeleteButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!confirming) {
    return (
      <button className="btn btn--danger btn--sm" onClick={() => setConfirming(true)}>
        <Trash size={14} />
        Delete
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className="text-sm text-ink-secondary">Permanently delete this document and its file?</span>
      <button
        className="btn btn--danger btn--sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await fetch(`/api/documents/${publicId}`, { method: "DELETE" });
          if (res.ok) {
            router.push("/documents");
            router.refresh();
          } else setBusy(false);
        }}
      >
        {busy ? "Deleting…" : "Yes, delete"}
      </button>
      <button className="btn btn--ghost btn--sm" onClick={() => setConfirming(false)}>
        Cancel
      </button>
    </span>
  );
}
