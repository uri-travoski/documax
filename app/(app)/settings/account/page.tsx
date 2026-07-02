import { AccountSettings } from "@/components/settings/account-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Account — DocuMax" };

export default async function AccountPage() {
  const user = await requireUser();
  return <AccountSettings name={user.name} email={user.email} role={user.role} />;
}
