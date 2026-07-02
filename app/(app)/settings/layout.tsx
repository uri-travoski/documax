import { SettingsNav } from "@/components/settings/settings-nav";
import { requireUser } from "@/lib/auth/guards";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="settings">
      <SettingsNav isAdmin={user.role === "admin"} />
      <div className="settings-panel">{children}</div>
    </div>
  );
}
