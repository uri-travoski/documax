export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="w-full max-w-sm rounded-lg border border-edge bg-surface p-8 shadow-sm">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">
          DocuMax
        </h1>
        <p className="mt-2 text-ink-secondary">
          Phase 0 scaffold. Tokens, fonts, and chrome metrics are live; the app
          arrives phase by phase per <span className="font-mono text-sm">docs/BUILD_PLAN.md</span>.
        </p>
        <div className="mt-6 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-subtle px-2.5 py-0.5 text-sm font-medium text-accent">
            scaffold
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-success-subtle px-2.5 py-0.5 text-sm font-medium text-success">
            tokens ok
          </span>
        </div>
      </div>
    </main>
  );
}
