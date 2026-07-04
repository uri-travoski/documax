"use client";

import { WarningCircle } from "@phosphor-icons/react";
import Link from "next/link";

const LABELS: Record<string, string> = { s3: "S3 / R2 / B2", gdrive: "Google Drive" };

// Persistent banner shown to admins whenever a remote store has failed and
// ingestion fell back to local. Stays until they reconnect (test passes) or
// switch to local storage.
export function StorageWarning({ from }: { from: string }) {
  return (
    <div className="storage-warning" role="alert">
      <WarningCircle size={20} weight="fill" aria-hidden />
      <p>
        <strong>{LABELS[from] ?? from} storage isn&apos;t working.</strong> New documents are being
        saved on this server instead, so nothing is lost. Reconnect it in{" "}
        <Link href="/settings/storage">Settings → Storage</Link>, or switch to local storage to
        clear this.
      </p>
    </div>
  );
}
