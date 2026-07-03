"use client";

import { ArrowClockwise, Trash } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDialog } from "@/components/dialog";

export function ApproveButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const { confirm } = useDialog();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn--primary"
      disabled={busy}
      onClick={async () => {
        const ok = await confirm({
          title: "Approve this document?",
          message: "It will move from the Inbox into your library.",
          confirmLabel: "Approve",
        });
        if (!ok) return;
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

export function ReprocessButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn--secondary btn--sm"
      disabled={busy}
      title="Re-run extraction + AI on this document"
      onClick={async () => {
        setBusy(true);
        await fetch("/api/documents/reprocess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ publicIds: [publicId] }),
        });
        setBusy(false);
        router.refresh();
      }}
    >
      <ArrowClockwise size={14} />
      {busy ? "Reprocessing…" : "Reprocess"}
    </button>
  );
}

export function DeleteButton({ publicId }: { publicId: string }) {
  const router = useRouter();
  const { confirm } = useDialog();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn--delete btn--sm"
      disabled={busy}
      onClick={async () => {
        const ok = await confirm({
          title: "Delete this document?",
          message: "This permanently deletes it and its file. This action is irreversible.",
          confirmLabel: "Delete",
          danger: true,
        });
        if (!ok) return;
        setBusy(true);
        const res = await fetch(`/api/documents/${publicId}`, { method: "DELETE" });
        if (res.ok) {
          router.push("/documents");
          router.refresh();
        } else setBusy(false);
      }}
    >
      <Trash size={18} />
      {busy ? "Deleting…" : "Delete"}
    </button>
  );
}
