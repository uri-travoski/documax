// Next.js runs register() once at server startup — validate required secrets
// here so a misconfigured instance fails fast instead of at first use.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertRequiredEnv } = await import("@/lib/env-check");
    assertRequiredEnv();
  }
}
