"use client";

import { Check, Envelope, File, PaperPlaneTilt, UploadSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DocRowDto } from "@/lib/documents/list";

function ChannelIcon({ channel }: { channel: string | null }) {
  if (channel === "email") return <Envelope size={13} />;
  if (channel === "telegram") return <PaperPlaneTilt size={13} />;
  if (channel === "web") return <UploadSimple size={13} />;
  return null;
}

function Thumb({ row }: { row: DocRowDto }) {
  return (
    <span className="doc-thumb">
      {row.thumbUrl ? (
        // signed URL, short TTL — plain img, not next/image
        // eslint-disable-next-line @next/next/no-img-element
        <img src={row.thumbUrl} alt="" loading="lazy" />
      ) : row.ext ? (
        <span className="ext">{row.ext}</span>
      ) : (
        <File size={18} />
      )}
    </span>
  );
}

function Row({
  row,
  selected,
  onToggle,
  approvable,
  onApprove,
  busy,
}: {
  row: DocRowDto;
  selected: boolean;
  onToggle: () => void;
  approvable: boolean;
  onApprove: () => void;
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
      <Thumb row={row} />
      <span className="doc-main">
        <Link className="doc-title hover:underline" href={`/documents/${row.publicId}`}>
          {row.title}
        </Link>
        <span className="doc-sub">
          {row.typeName && <span>{row.typeName}</span>}
          {row.typeName && (row.ownerName || row.channel) && <span>·</span>}
          {row.ownerName && (
            <span className="person">
              <span className="av">{row.ownerName[0]?.toUpperCase()}</span>
              {row.ownerName}
            </span>
          )}
          {row.ownerName && row.channel && <span>·</span>}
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
        <span className={`chip chip--${row.chip.kind}`}>
          {row.chip.kind === "processing" && <span className="dot" />}
          {row.chip.label}
        </span>
        {approvable && (
          <button className="btn btn--secondary btn--sm" onClick={onApprove} disabled={busy}>
            Approve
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
  countLabel,
}: {
  rows: DocRowDto[];
  grouped?: boolean;
  approvable?: boolean;
  countLabel: string;
}) {
  const router = useRouter();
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

  const groups = grouped
    ? [...new Set(rows.map((r) => r.group))].map((g) => ({ label: g, rows: rows.filter((r) => r.group === g) }))
    : [{ label: null as string | null, rows }];

  return (
    <>
      <div className="list-head">
        <span className="count">{countLabel}</span>
        {selected.size > 0 && (
          <div className="bulkbar">
            <span className="sel">{selected.size} selected</span>
            {approvable && (
              <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => approve([...selected])}>
                Approve selected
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
                busy={busy}
              />
            ))}
          </div>
        </div>
      ))}
    </>
  );
}
