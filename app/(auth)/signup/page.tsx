import { redirect } from "next/navigation";
import { AuthFoot, AuthHead } from "@/components/auth-card";
import { getSessionUser } from "@/lib/auth/session";
import { getSection } from "@/lib/settings";
import { SignupForm } from "./signup-form";

export default async function SignupPage() {
  if (await getSessionUser()) redirect("/");
  const general = await getSection<{ registrationClosed?: boolean }>("general");
  if (general.registrationClosed) redirect("/login");

  return (
    <>
      <AuthHead
        title="Set up DocuMax"
        sub="Create the admin account for this instance."
      />
      <SignupForm requiresSetupToken={Boolean(process.env.SETUP_TOKEN)} />
      <AuthFoot>This first account gets the admin role; registration closes after it.</AuthFoot>
    </>
  );
}
