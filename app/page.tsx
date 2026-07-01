import { requireUser } from "@/lib/auth/guards";
import { LogoutButton } from "@/components/logout-button";

export default async function Home() {
  const user = await requireUser();
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm rounded-lg border border-edge bg-surface p-8 shadow-sm">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
          DocuMax
        </h1>
        <p className="mt-2 text-ink-secondary">
          Logged in as <span className="font-medium text-ink">{user.name}</span>{" "}
          ({user.role}). The Inbox arrives in Phase 8; progress lives in{" "}
          <span className="font-mono text-sm">docs/BUILD_PLAN.md</span>.
        </p>
        <div className="mt-6 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-subtle px-2.5 py-0.5 text-sm font-medium text-accent">
            phase 2: auth
          </span>
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
