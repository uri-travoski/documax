import { redirect } from "next/navigation";
import { MailSettings } from "@/components/settings/mail-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Mail — DocuMax" };

export default async function MailSettingsPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/taxonomy");
  return <MailSettings />;
}
