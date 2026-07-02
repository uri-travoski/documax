"use client";

import { useCallback, useEffect, useState } from "react";
import { useDialog } from "@/components/dialog";
import { FormRow, jsonHeaders, SaveButton, useSave } from "@/components/settings/ui";

type User = { publicId: string; name: string; email: string; role: string };

export function UsersSettings({ selfPublicId }: { selfPublicId: string }) {
  const { confirm, promptText } = useDialog();
  const [users, setUsers] = useState<User[]>([]);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "user" });
  const [rowError, setRowError] = useState<string | null>(null);
  const addSave = useSave();

  const reload = useCallback(async () => {
    const res = await fetch("/api/users").catch(() => null);
    if (res?.ok) setUsers(await res.json());
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);

  const act = async (publicId: string, init: RequestInit) => {
    setRowError(null);
    const res = await fetch(`/api/users/${publicId}`, init).catch(() => null);
    if (!res?.ok) setRowError((await res?.json().catch(() => null))?.error ?? "Action failed.");
    reload();
  };

  return (
    <>
      <div className="settings-head">
        <h2>Users</h2>
        <p>People who can log in, review and approve documents. There is no self-service password reset — set new passwords here.</p>
      </div>
      {rowError && <div className="banner banner--error mb-3" role="alert">{rowError}</div>}
      {users.map((u) => (
        <FormRow key={u.publicId} label={`${u.name}${u.publicId === selfPublicId ? " (you)" : ""}`} description={u.email}>
          <select
            className="select w-28"
            value={u.role}
            aria-label={`Role for ${u.name}`}
            onChange={(e) => act(u.publicId, { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ role: e.target.value }) })}
          >
            <option value="user">user</option>
            <option value="admin">admin</option>
          </select>
          <button
            className="btn btn--secondary btn--sm"
            onClick={async () => {
              const pw = await promptText({ title: `New password for ${u.name}`, message: "At least 8 characters.", inputType: "password", placeholder: "New password", confirmLabel: "Set password" });
              if (pw) act(u.publicId, { method: "PATCH", headers: jsonHeaders, body: JSON.stringify({ password: pw }) });
            }}
          >
            Set password
          </button>
          <button
            className="btn btn--danger btn--sm"
            disabled={u.publicId === selfPublicId}
            onClick={async () => {
              const ok = await confirm({ title: `Delete ${u.name}?`, message: "Their login is removed; documents they approved stay.", confirmLabel: "Delete", danger: true });
              if (ok) act(u.publicId, { method: "DELETE" });
            }}
          >
            Delete
          </button>
        </FormRow>
      ))}

      <div className="settings-head mt-8"><h2>Add user</h2></div>
      <form
        className="grid max-w-md grid-cols-1 gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const ok = await addSave.save(() =>
            fetch("/api/users", { method: "POST", headers: jsonHeaders, body: JSON.stringify(form) }),
          );
          if (ok) {
            setForm({ name: "", email: "", password: "", role: "user" });
            reload();
          }
        }}
      >
        <div className="field"><label className="label">Name</label>
          <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></div>
        <div className="field"><label className="label">Email</label>
          <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></div>
        <div className="field"><label className="label">Password</label>
          <input className="input" type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
        <div className="field"><label className="label">Role</label>
          <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="user">user</option>
            <option value="admin">admin</option>
          </select></div>
        <div className="flex justify-end"><SaveButton state={addSave.state}>Add user</SaveButton></div>
      </form>
    </>
  );
}
