"use client";

import { File, MagnifyingGlass } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SearchResult } from "@/lib/search";

export const OPEN_PALETTE_EVENT = "documax-open-palette";

function Snippet({ segments }: { segments: NonNullable<SearchResult["snippet"]> }) {
  return (
    <span className="snippet">
      {segments.map((s, i) => (s.mark ? <mark key={i}>{s.text}</mark> : <span key={i}>{s.text}</span>))}
    </span>
  );
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [semantic, setSemantic] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const close = useCallback(() => {
    setOpen(false);
    setQ("");
    setResults([]);
    setActive(0);
  }, []);

  // global shortcuts + the tabstrip trigger event
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
    };
  }, []);

  // fetch (debounced); empty query returns recents
  useEffect(() => {
    if (!open) return;
    const mySeq = ++seq.current;
    setLoading(true);
    const t = setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (seq.current !== mySeq) return;
      setResults(data?.results ?? []);
      setSemantic(Boolean(data?.semantic));
      setActive(0);
      setLoading(false);
    }, q ? 200 : 0);
    return () => clearTimeout(t);
  }, [q, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  if (!open) return null;

  const go = (r: SearchResult) => {
    close();
    router.push(`/documents/${r.publicId}`);
  };

  return (
    <div className="palette" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="palette-box" role="dialog" aria-modal="true" aria-label="Search documents">
        <div className="palette-input">
          <MagnifyingGlass size={18} />
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded={results.length > 0}
            aria-label="Search documents"
            placeholder="Search documents…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((a) => Math.min(a + 1, results.length - 1));
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((a) => Math.max(a - 1, 0));
              }
              if (e.key === "Enter" && results[active]) go(results[active]);
            }}
          />
        </div>
        <div className="palette-list">
          {!q && results.length > 0 && (
            <div className="eyebrow" style={{ padding: "6px 12px" }}>Recent documents</div>
          )}
          {results.map((r, i) => (
            <button
              key={r.publicId}
              className={`palette-item${i === active ? " is-active" : ""}`}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(r)}
            >
              <span className="doc-thumb">
                {r.thumbUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={r.thumbUrl} alt="" loading="lazy" />
                ) : r.ext ? (
                  <span className="ext">{r.ext}</span>
                ) : (
                  <File size={18} />
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="doc-title">{r.title}</span>
                {r.snippet && <Snippet segments={r.snippet} />}
              </span>
              {!r.reviewed && <span className="chip chip--new">inbox</span>}
            </button>
          ))}
          {!loading && results.length === 0 && (
            <div className="palette-empty">
              {q ? `Nothing matches “${q}”.` : "No documents yet."}
            </div>
          )}
        </div>
        <div className="palette-foot">
          <span><kbd>↑</kbd> <kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
          {semantic && <span className="ml-auto">semantic + keyword</span>}
        </div>
      </div>
    </div>
  );
}
