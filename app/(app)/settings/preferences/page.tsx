import { Preferences } from "@/components/settings/preferences";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Preferences — DocuMax" };

export default async function PreferencesPage() {
  const user = await requireUser();
  return <Preferences isAdmin={user.role === "admin"} />;
}
