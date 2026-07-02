"use client";

import { useEffect, useState } from "react";
import { FormRow, jsonHeaders, SaveButton, Toggle, useSave } from "@/components/settings/ui";

type General = {
  instanceName: string;
  timezone: string;
  reminderIntervals: number[];
  archiveExpired: boolean;
  archiveReceiptsOlderThanYears: number;
};

function setPref(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

// device preferences: applied instantly, persisted in localStorage,
// restored pre-paint by the root layout script
function DevicePrefs() {
  const [theme, setTheme] = useState("light");
  const [font, setFont] = useState("noto");
  const [size, setSize] = useState(14);
  useEffect(() => {
    setTheme(document.documentElement.dataset.theme ?? "light");
    setFont(document.documentElement.dataset.font ?? "noto");
    setSize(Number(getComputedStyle(document.documentElement).getPropertyValue("--font-size-base").replace("px", "")) || 14);
  }, []);

  return (
    <>
      <FormRow label="Theme">
        <div className="flex gap-1 rounded-md border border-edge bg-subtle p-[3px]">
          {(["light", "dark"] as const).map((t) => (
            <button
              key={t}
              className={`btn btn--sm ${theme === t ? "btn--secondary" : "btn--ghost"}`}
              onClick={() => {
                document.documentElement.dataset.theme = t;
                setPref("documax-theme", t);
                setTheme(t);
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </FormRow>
      <FormRow label="Interface font">
        <div className="flex gap-1 rounded-md border border-edge bg-subtle p-[3px]">
          {(["noto", "inter"] as const).map((f) => (
            <button
              key={f}
              className={`btn btn--sm ${font === f ? "btn--secondary" : "btn--ghost"}`}
              onClick={() => {
                document.documentElement.dataset.font = f;
                setPref("documax-font", f);
                setFont(f);
              }}
            >
              {f === "noto" ? "Noto Sans" : "Inter"}
            </button>
          ))}
        </div>
      </FormRow>
      <FormRow label="Base text size" description={`${size}px — scales the whole interface.`}>
        <input
          type="range"
          min={10}
          max={20}
          value={size}
          aria-label="Base text size"
          onChange={(e) => {
            const px = Number(e.target.value);
            document.documentElement.style.setProperty("--font-size-base", `${px}px`);
            setPref("documax-font-size", String(px));
            setSize(px);
          }}
        />
      </FormRow>
    </>
  );
}

function InstancePrefs() {
  const [general, setGeneral] = useState<General | null>(null);
  const [intervalsText, setIntervalsText] = useState("");
  const { state, save } = useSave();

  useEffect(() => {
    fetch("/api/settings/general").then(async (r) => {
      if (r.ok) {
        const g = await r.json();
        setGeneral(g);
        setIntervalsText(g.reminderIntervals.join(", "));
      }
    }).catch(() => {});
  }, []);
  if (!general) return null;

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const reminderIntervals = intervalsText
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0);
        await save(() =>
          fetch("/api/settings/general", {
            method: "PUT", headers: jsonHeaders,
            body: JSON.stringify({ ...general, reminderIntervals }),
          }),
        );
      }}
    >
      <div className="settings-head mt-8">
        <h2>Instance</h2>
        <p>Shared settings for everyone on this DocuMax.</p>
      </div>
      <FormRow label="Instance name">
        <input className="input w-64" value={general.instanceName} onChange={(e) => setGeneral({ ...general, instanceName: e.target.value })} />
      </FormRow>
      <FormRow label="Timezone" description="Anchors reminders, lifecycle and dates.">
        <select className="select w-64" value={general.timezone} onChange={(e) => setGeneral({ ...general, timezone: e.target.value })}>
          {Intl.supportedValuesOf("timeZone").map((tz) => (
            <option key={tz} value={tz}>{tz}</option>
          ))}
        </select>
      </FormRow>
      <FormRow label="Reminder horizons (days)" description="Comma-separated; the tightest one covering the days remaining fires.">
        <input className="input input--mono w-64" value={intervalsText} onChange={(e) => setIntervalsText(e.target.value)} placeholder="7, 14, 30, 60, 90" />
      </FormRow>
      <FormRow label="Archive expired documents" description="A day after expiring, documents declutter to Archived.">
        <Toggle on={general.archiveExpired} label="Archive expired" onChange={(v) => setGeneral({ ...general, archiveExpired: v })} />
      </FormRow>
      <FormRow label="Archive receipts older than (years)">
        <input className="input input--mono w-28" type="number" min={1} value={general.archiveReceiptsOlderThanYears}
          onChange={(e) => setGeneral({ ...general, archiveReceiptsOlderThanYears: Number(e.target.value) })} />
      </FormRow>
      <div className="mt-4 flex justify-end"><SaveButton state={state} /></div>
    </form>
  );
}

export function Preferences({ isAdmin }: { isAdmin: boolean }) {
  return (
    <>
      <div className="settings-head">
        <h2>Preferences</h2>
        <p>Device-local appearance — stored in this browser.</p>
      </div>
      <DevicePrefs />
      {isAdmin && <InstancePrefs />}
    </>
  );
}
