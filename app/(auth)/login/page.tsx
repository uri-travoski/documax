import { redirect } from "next/navigation";
import { AuthFoot, AuthHead } from "@/components/auth-card";
import { getSessionUser } from "@/lib/auth/session";
import { getSection } from "@/lib/settings";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/");
  const general = await getSection<{ registrationClosed?: boolean }>("general");
  const firstRun = !general.registrationClosed;
  if (firstRun) redirect("/signup");

  return (
    <>
      <AuthHead title="Log in" sub="Welcome back. Your documents are ready." />
      <LoginForm />
      <AuthFoot>
        Forgot your password? <a href="/forgot-password" className="text-accent">Get help</a>
      </AuthFoot>
    </>
  );
}
