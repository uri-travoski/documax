"use client";

import { ArrowClockwise, Check, DownloadSimple, Trash, User } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDialog } from "@/components/dialog";
import { DocThumb } from "@/components/doc-thumb";
import { EmailIcon, TelegramIcon, UploadIcon } from "@/components/icons";
import type { DocRowDto } from "@/lib/documents/list";

function ChannelIcon({ channel }: { channel: string | null }) {
  if (channel === "email") return <EmailIcon size={14} />;
  if (channel === "telegram") return <TelegramIcon size={13} />;
  if (channel === "web") return <UploadIcon size={14} />;
  return null;
}

function Row({
  row,
  selected,
  onToggle,
  approvable,
  onApprove,
  canDelete,
  onDelete,
  showConfidence,
  busy,
}: {
  row: DocRowDto;
  selected: boolean;
  onToggle: () => void;
  approvable: boolean;
  onApprove: () => void;
  canDelete: boolean;
  onDelete: () => void;
  showConfidence: boolean;
  busy: boolean;
}) {
  return (
    <div className={`doc-row${selected ? " is-selected" : ""}`}>
      <button
        className={`check${selected ? " is-on" : ""}`}
        aria-label={selected ? "Deselect" : "Select"}
        aria-pressed={selected}
        onClick={onToggle}
      >
        <Check size={13} weight="bold" />
      </button>
      <DocThumb ext={row.ext} />
      <span className="doc-main">
        <Link className="doc-title hover:underline" href={`/documents/${row.publicId}`}>
          {row.title}
          {row.amountLabel && <span className="doc-amount"> ({row.amountLabel})</span>}
        </Link>
        <span className="doc-sub">
          {row.typeNames.map((t) => (
            <span className="taxchip" key={t}>
              {t}
            </span>
          ))}
          {row.categoryNames.slice(0, 2).map((c) => (
            <span className="taxchip" key={c}>
              {c}
            </span>
          ))}
          {row.categoryNames.length > 2 && (
            <span className="taxchip" title={row.categoryNames.slice(2).join(", ")}>
              {row.categoryNames.length - 2}+
            </span>
          )}
          {row.userName && (
            <span className="taxchip" style={{ gap: 4 }} title={`Document user: ${row.userName}`}>
              <User size={11} weight="fill" style={{ opacity: 0.6 }} />
              {row.userName}
            </span>
          )}
          {(row.typeNames.length > 0 || row.categoryNames.length > 0 || row.userName) && row.channel && (
            <span className="vsep" aria-hidden />
          )}
          {row.channel && (
            <span className="src">
              <ChannelIcon channel={row.channel} />
              {row.channel === "web" ? "Upload" : row.channel[0].toUpperCase() + row.channel.slice(1)}
            </span>
          )}
        </span>
      </span>
      <span className="doc-right">
        <span className="datastrip only-desktop">
          {row.data.map((col) => (
            <span className="col" key={col.k}>
              <span className="k">{col.k}</span>
              <span className={`v${col.accent ? " v--accent" : ""}`}>{col.v}</span>
            </span>
          ))}
        </span>
        <span className="doc-statuscol">
          <span className={`doc-status doc-status--${row.status.tone}`}>{row.status.label}</span>
          {showConfidence && row.confidence != null && (
            <span
              className={`chip confchip ${row.confidence >= 70 ? "chip--valid" : "chip--expiring"}`}
              title="AI's confidence in processing this document"
            >
              {row.confidence}%
            </span>
          )}
        </span>
        {approvable && (
          <button className="btn btn--secondary btn--approve btn--sm" onClick={onApprove} disabled={busy}>
            Approve
          </button>
        )}
        {canDelete && (
          <button
            className="btn btn--delete btn--sm btn--icononly"
            onClick={onDelete}
            disabled={busy}
            aria-label={`Delete ${row.title}`}
            title="Delete"
          >
            <Trash size={18} />
          </button>
        )}
      </span>
    </div>
  );
}

export function DocList({
  rows,
  grouped = false,
  approvable = false,
  canDelete = false,
  showConfidence = false,
  countLabel,
  exportHref,
}: {
  rows: DocRowDto[];
  grouped?: boolean;
  approvable?: boolean;
  canDelete?: boolean;
  showConfidence?: boolean;
  countLabel: string;
  exportHref?: string;
}) {
  const router = useRouter();
  const { confirm } = useDialog();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function approve(ids: string[]) {
    const many = ids.length > 1;
    const ok = await confirm({
      title: many ? `Approve ${ids.length} documents?` : "Approve this document?",
      message: `${many ? "They" : "It"} will move from the Inbox into your library.`,
      confirmLabel: "Approve",
    });
    if (!ok) return;
    setBusy(true);
    await fetch("/api/documents/approve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicIds: ids }),
    });
    setSelected(new Set());
    setBusy(false);
    router.refresh();
  }

  async function remove(ids: string[]) {
    const many = ids.length > 1;
    const ok = await confirm({
      title: many ? `Delete ${ids.length} documents?` : "Delete this document?",
      message: `This permanently deletes ${many ? "them and their files" : "it and its file"}. This action is irreversible.`,
      confirmLabel: "Delete",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    await fetch("/api/documents/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicIds: ids }),
    });
    setSelected(new Set());
    setBusy(false);
    router.refresh();
  }

  async function reprocess(ids: string[]) {
    const ok = await confirm({
      title: `Reprocess ${ids.length} document${ids.length > 1 ? "s" : ""}?`,
      message: "This re-runs extraction, AI classification and rules.",
      confirmLabel: "Reprocess",
    });
    if (!ok) return;
    setBusy(true);
    await fetch("/api/documents/reprocess", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicIds: ids }),
    });
    setSelected(new Set());
    setBusy(false);
    router.refresh();
  }

  const groups = grouped
    ? [...new Set(rows.map((r) => r.group))].map((g) => ({ label: g, rows: rows.filter((r) => r.group === g) }))
    : [{ label: null as string | null, rows }];

  const canBulkSelect = approvable || canDelete;
  const failedIds = rows.filter((r) => r.status.tone === "failed").map((r) => r.publicId);

  return (
    <>
      <div className="list-head">
        <div className="flex items-center gap-3">
          <span className="count">{countLabel}</span>
          {canBulkSelect && rows.length > 0 && (
            <>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setSelected(new Set(rows.map((r) => r.publicId)))}
              >
                Select all
              </button>
              {failedIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => setSelected(new Set(failedIds))}
                >
                  Select failed ({failedIds.length})
                </button>
              )}
            </>
          )}
          {exportHref && (
            <a className="btn btn--primary btn--sm" href={exportHref} aria-label="Export filtered documents as CSV">
              <DownloadSimple size={15} />
              Export CSV
            </a>
          )}
        </div>
        {selected.size > 0 && (
          <div className="bulkbar">
            <span className="sel">{selected.size} selected</span>
            {approvable && (
              <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => approve([...selected])}>
                Approve selected
              </button>
            )}
            {approvable && (
              <button className="btn btn--secondary btn--sm" disabled={busy} onClick={() => reprocess([...selected])}>
                <ArrowClockwise size={15} />
                Reprocess
              </button>
            )}
            {canDelete && (
              <button className="btn btn--delete btn--sm" disabled={busy} onClick={() => remove([...selected])}>
                <Trash size={18} />
                Delete selected
              </button>
            )}
            <button className="btn btn--ghost btn--sm" onClick={() => setSelected(new Set())}>
              Clear
            </button>
          </div>
        )}
      </div>
      {groups.map((group) => (
        <div key={group.label ?? "all"}>
          {group.label && <div className="group-label">{group.label}</div>}
          <div className="doc-list">
            {group.rows.map((row) => (
              <Row
                key={row.publicId}
                row={row}
                selected={selected.has(row.publicId)}
                onToggle={() => toggle(row.publicId)}
                approvable={approvable}
                onApprove={() => approve([row.publicId])}
                canDelete={canDelete}
                onDelete={() => remove([row.publicId])}
                showConfidence={showConfidence}
                busy={busy}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
