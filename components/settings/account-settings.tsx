"use client";

import { useState } from "react";
import { FormRow, jsonHeaders, SaveButton, useSave } from "@/components/settings/ui";

export function AccountSettings({ name, email, role }: { name: string; email: string; role: string }) {
  const [newName, setNewName] = useState(name);
  const [pw, setPw] = useState({ current: "", next: "" });
  const nameSave = useSave();
  const pwSave = useSave();

  return (
    <>
      <div className="settings-head">
        <h2>Account</h2>
        <p>{email} · {role}</p>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await nameSave.save(() =>
            fetch("/api/account", { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ name: newName }) }),
          );
        }}
      >
        <FormRow label="Display name">
          <input className="input w-64" value={newName} onChange={(e) => setNewName(e.target.value)} required />
        </FormRow>
        <div className="mt-3 flex justify-end"><SaveButton state={nameSave.state} /></div>
      </form>

      <div className="settings-head mt-8"><h2>Change password</h2></div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await pwSave.save(() =>
            fetch("/api/account", {
              method: "PATCH", headers: jsonHeaders,
              body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }),
            }),
          );
          if (ok) setPw({ current: "", next: "" });
        }}
      >
        <FormRow label="Current password">
          <input className="input w-64" type="password" autoComplete="current-password" value={pw.current}
            onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
        </FormRow>
        <FormRow label="New password" description="At least 8 characters.">
          <input className="input w-64" type="password" autoComplete="new-password" minLength={8} value={pw.next}
            onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
        </FormRow>
        <div className="mt-3 flex justify-end"><SaveButton state={pwSave.state}>Change password</SaveButton></div>
      </form>
    </>
  );
}
