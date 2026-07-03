import { Brand } from "@/components/brand";

export function AuthHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Brand large />
      <div>
        <h1 className="font-display text-[1.714rem] font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {sub && <p className="mt-2 text-ink-muted">{sub}</p>}
      </div>
    </div>
  );
}

export function AuthBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-edge bg-surface p-6 shadow-sm">
      {children}
    </div>
  );
}

export function AuthFoot({ children }: { children: React.ReactNode }) {
  return <div className="text-center text-sm text-ink-muted">{children}</div>;
}
