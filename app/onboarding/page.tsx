import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/components/onboarding-wizard";
import { requireUser } from "@/lib/auth/guards";
import { getSection } from "@/lib/settings";

export const metadata = { title: "Set up — DocuMax" };

export default async function OnboardingPage() {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/inbox");
  const general = await getSection<{ onboardingComplete?: boolean; timezone?: string }>("general");
  if (general.onboardingComplete) redirect("/inbox");
  return <OnboardingWizard defaultTimezone={general.timezone ?? "UTC"} />;
}
