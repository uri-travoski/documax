import { AuthBox, AuthFoot, AuthHead } from "@/components/auth-card";

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHead
        title="Forgot password"
        sub="Password resets are handled by your admin."
      />
      <AuthBox>
        <p className="text-ink-secondary">
          DocuMax instances are self-hosted, so there is no reset email. Ask the
          person who runs this instance to set you a new password under
          Settings&nbsp;→&nbsp;Users.
        </p>
        <a className="btn btn--secondary w-full" href="/login">
          Back to log in
        </a>
      </AuthBox>
      <AuthFoot>
        Admin locked out too? See the self-host README for the CLI reset.
      </AuthFoot>
    </>
  );
}
