"use client";

import { X } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

export const TOGGLE_FILTER_EVENT = "documax-toggle-filter";

const csv = (v: string | null) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

type Options = { types: string[]; categories: string[]; users: string[] };

function ChipGroup({
  label,
  options,
  selected,
  onToggle,
}: {
  label: string;
  options: string[];
  selected: Set<string>;
  onToggle: (v: string) => void;
}) {
  return (
    <div className="filter-field">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.length === 0 && <span className="text-sm text-ink-muted">None yet</span>}
        {options.map((o) => (
          <button
            key={o}
            type="button"
            className={`filter-chip${selected.has(o) ? " is-on" : ""}`}
            aria-pressed={selected.has(o)}
            onClick={() => onToggle(o)}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

export function FilterPanel() {
  const router = useRouter();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [opts, setOpts] = useState<Options>({ types: [], categories: [], users: [] });

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [amountMin, setAmountMin] = useState("");
  const [amountMax, setAmountMax] = useState("");
  const [vendor, setVendor] = useState("");
  const [vendorSug, setVendorSug] = useState<string[]>([]);
  const [types, setTypes] = useState<Set<string>>(new Set());
  const [categories, setCategories] = useState<Set<string>>(new Set());
  const [users, setUsers] = useState<Set<string>>(new Set());

  // seed state from the current URL each time the panel opens
  const seed = useCallback(() => {
    setDateFrom(sp.get("dateFrom") ?? "");
    setDateTo(sp.get("dateTo") ?? "");
    setAmountMin(sp.get("amountMin") ?? "");
    setAmountMax(sp.get("amountMax") ?? "");
    setVendor(sp.get("vendor") ?? "");
    setTypes(new Set(csv(sp.get("types"))));
    setCategories(new Set(csv(sp.get("categories"))));
    setUsers(new Set(csv(sp.get("users"))));
  }, [sp]);

  useEffect(() => {
    const onToggle = () => setOpen((v) => !v);
    window.addEventListener(TOGGLE_FILTER_EVENT, onToggle);
    return () => window.removeEventListener(TOGGLE_FILTER_EVENT, onToggle);
  }, []);

  useEffect(() => {
    if (!open) return;
    seed();
    if (loaded) return;
    (async () => {
      const [t, c, u] = await Promise.all(
        ["types", "categories", "users"].map((k) =>
          fetch(`/api/taxonomy/${k}`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        ),
      );
      type Row = { name: string };
      setOpts({
        types: (t as Row[]).map((x) => x.name),
        categories: (c as Row[]).map((x) => x.name),
        users: (u as Row[]).map((x) => x.name),
      });
      setLoaded(true);
    })();
  }, [open, loaded, seed]);

  // vendor autocomplete (debounced)
  const seq = useRef(0);
  useEffect(() => {
    if (!open) return;
    const mine = ++seq.current;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/vendors?q=${encodeURIComponent(vendor)}`).catch(() => null);
      const data = await res?.json().catch(() => []);
      if (seq.current === mine) setVendorSug(Array.isArray(data) ? data : []);
    }, 150);
    return () => clearTimeout(t);
  }, [vendor, open]);

  if (!open) return null;

  const toggleIn = (setter: React.Dispatch<React.SetStateAction<Set<string>>>) => (v: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });

  const apply = () => {
    const q = new URLSearchParams();
    if (dateFrom) q.set("dateFrom", dateFrom);
    if (dateTo) q.set("dateTo", dateTo);
    if (amountMin) q.set("amountMin", amountMin);
    if (amountMax) q.set("amountMax", amountMax);
    if (vendor.trim()) q.set("vendor", vendor.trim());
    if (types.size) q.set("types", [...types].join(","));
    if (categories.size) q.set("categories", [...categories].join(","));
    if (users.size) q.set("users", [...users].join(","));
    router.push(`/documents${q.toString() ? `?${q}` : ""}`);
    setOpen(false);
  };
  const clear = () => {
    router.push("/documents");
    setOpen(false);
  };

  return (
    <div className="filterpanel-wrap">
      <div className="filterpanel">
        <div className="filter-grid">
          <div className="filter-field">
            <span className="label">Document date</span>
            <div className="filter-daterange flex items-center gap-2">
              <input className="input" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} aria-label="From date" />
              <span className="text-ink-muted">→</span>
              <input className="input" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} aria-label="To date" />
            </div>
          </div>
          <div className="filter-field">
            <span className="label">Amount</span>
            <div className="filter-amountrange flex items-center gap-2">
              <input className="input input--mono" type="number" inputMode="decimal" placeholder="min" value={amountMin} onChange={(e) => setAmountMin(e.target.value)} aria-label="Minimum amount" />
              <span className="text-ink-muted">→</span>
              <input className="input input--mono" type="number" inputMode="decimal" placeholder="max" value={amountMax} onChange={(e) => setAmountMax(e.target.value)} aria-label="Maximum amount" />
            </div>
          </div>
          <div className="filter-field">
            <span className="label">Vendor</span>
            <input className="input" list="vendor-suggestions" placeholder="type to search vendors" value={vendor} onChange={(e) => setVendor(e.target.value)} />
            <datalist id="vendor-suggestions">
              {vendorSug.map((v) => <option key={v} value={v} />)}
            </datalist>
          </div>
          <ChipGroup label="Document users" options={opts.users} selected={users} onToggle={toggleIn(setUsers)} />
          <ChipGroup label="Document types" options={opts.types} selected={types} onToggle={toggleIn(setTypes)} />
          <ChipGroup label="Categories" options={opts.categories} selected={categories} onToggle={toggleIn(setCategories)} />
        </div>
        <div className="filter-actions">
          <button className="btn btn--primary btn--sm" onClick={apply}>Apply filters</button>
          <button className="btn btn--ghost btn--sm" onClick={clear}>Clear all</button>
          <span className="spacer" />
          <button className="btn btn--ghost btn--sm" onClick={() => setOpen(false)} aria-label="Close filters">
            <X size={15} /> Close
          </button>
        </div>
      </div>
    </div>
  );
}
