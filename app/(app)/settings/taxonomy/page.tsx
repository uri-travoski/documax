import { TaxonomySettings } from "@/components/settings/taxonomy-settings";
import { requireUser } from "@/lib/auth/guards";

export const metadata = { title: "Taxonomy — DocuMax" };

export default async function TaxonomyPage() {
  await requireUser();
  return <TaxonomySettings />;
}
