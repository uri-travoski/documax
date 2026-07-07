// Worker-shared module: no imports (Buffer/process are globals) so both the app
// (instrumentation.ts) and the CJS worker can call it. Fail fast at boot on a
// missing/weak encryption key or session secret rather than at first use.
export function assertRequiredEnv(): void {
  const key = process.env.APP_ENCRYPTION_KEY ?? "";
  if (Buffer.from(key, "base64").length !== 32) {
    throw new Error(
      "APP_ENCRYPTION_KEY must be a 32-byte base64 value — generate: openssl rand -base64 32",
    );
  }
  const secret = process.env.APP_SESSION_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error(
      "APP_SESSION_SECRET must be at least 32 characters — generate: openssl rand -hex 32",
    );
  }
}
