import { redirect } from "next/navigation";
import { TelegramSettings } from "@/components/settings/telegram-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Telegram — DocuMax" };

export default async function TelegramSettingsPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/taxonomy");
  return <TelegramSettings />;
}
