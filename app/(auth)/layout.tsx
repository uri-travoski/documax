export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas p-6">
      <div className="flex w-full max-w-[400px] flex-col gap-5">{children}</div>
    </div>
  );
}
