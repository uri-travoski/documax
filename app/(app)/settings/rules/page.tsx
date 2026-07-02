import { redirect } from "next/navigation";
import { RulesSettings } from "@/components/settings/rules-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Rules — DocuMax" };

export default async function RulesPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/settings/taxonomy");
  return <RulesSettings />;
}
