import { redirect } from "next/navigation";
import { AiSettings } from "@/components/settings/ai-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "AI Setup — DocuMax" };

export default async function AiSettingsPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/taxonomy");
  return <AiSettings />;
}
