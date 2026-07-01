"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthBox } from "@/components/auth-card";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: data.get("email"), password: data.get("password") }),
    }).catch(() => null);
    if (res?.ok) {
      router.push("/");
      router.refresh();
      return;
    }
    const body = await res?.json().catch(() => null);
    setError(body?.error ?? "Could not reach the server. Try again.");
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <AuthBox>
        {error && (
          <div className="banner banner--error" role="alert">
            {error}
          </div>
        )}
        <div className="field">
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" placeholder="you@email.com" required />
        </div>
        <div className="field">
          <div className="flex items-center justify-between">
            <label className="label" htmlFor="password">Password</label>
            <a href="/forgot-password" className="text-sm text-accent">Forgot?</a>
          </div>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <button className="btn btn--primary w-full" type="submit" disabled={busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </AuthBox>
    </form>
  );
}
