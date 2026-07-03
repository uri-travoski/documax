import { redirect } from "next/navigation";
import { SettingsNav } from "@/components/settings/settings-nav";
import { requireUser } from "@/lib/auth/guards";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Settings is admin-only. Normal users have no settings at all (the admin
  // sets everything up); this is the single gate for the whole section.
  if (user.role !== "admin") redirect("/");
  return (
    <div className="settings">
      <SettingsNav isAdmin={user.role === "admin"} />
      <div className="settings-panel">{children}</div>
    </div>
  );
}
