import { ApisDoc } from "@/components/settings/apis-doc";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata = { title: "APIs — DocuMax" };

export default async function ApisPage() {
  await requireAdmin();
  return <ApisDoc />;
}
