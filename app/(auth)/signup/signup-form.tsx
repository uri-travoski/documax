"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthBox } from "@/components/auth-card";

export function SignupForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);
    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: data.get("name"),
        email: data.get("email"),
        password: data.get("password"),
      }),
    }).catch(() => null);
    if (res?.ok) {
      router.push("/onboarding");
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
          <label className="label" htmlFor="name">Your name</label>
          <input className="input" id="name" name="name" autoComplete="name" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" placeholder="you@email.com" required />
        </div>
        <div className="field">
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <p className="help">At least 8 characters.</p>
        </div>
        <button className="btn btn--primary w-full" type="submit" disabled={busy}>
          {busy ? "Creating account…" : "Create admin account"}
        </button>
      </AuthBox>
    </form>
  );
}
