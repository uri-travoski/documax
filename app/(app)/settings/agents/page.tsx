import { AgentsSettings } from "@/components/settings/agents-settings";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata = { title: "AI Agents — DocuMax" };

export default async function AgentsPage() {
  await requireAdmin();
  return <AgentsSettings />;
}
