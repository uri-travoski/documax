import { requireAdminRequest } from "@/lib/api/admin";
import { encryptSecret } from "@/lib/crypto";
import { getSection, mergeSection } from "@/lib/settings";
import type { EmailSettings } from "@/worker/processors/imap-poll";

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { imap } = await getSection<EmailSettings>("email");
  return Response.json({
    imap: {
      host: imap?.host ?? "",
      port: imap?.port ?? 993,
      secure: imap?.secure ?? true,
      user: imap?.user ?? "",
      password_set: Boolean(imap?.passwordEnc),
      pollSeconds: imap?.pollSeconds ?? 120,
      alwaysCaptureBody: imap?.alwaysCaptureBody ?? false,
    },
  });
}

// the email section holds BOTH imap and smtp — merge, never replace
// (docs/gotchas.md); IMAP changes take effect on worker restart
export async function PUT(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const i = b?.imap;
  if (!i || typeof i !== "object") {
    return Response.json({ error: "imap object is required." }, { status: 400 });
  }
  const current = await getSection<EmailSettings>("email");
  const imap = {
    ...current.imap,
    ...(typeof i.host === "string" ? { host: i.host.trim() } : {}),
    ...(Number.isInteger(i.port) ? { port: i.port } : {}),
    ...(typeof i.secure === "boolean" ? { secure: i.secure } : {}),
    ...(typeof i.user === "string" ? { user: i.user.trim() } : {}),
    ...(Number.isInteger(i.pollSeconds) && i.pollSeconds >= 15 ? { pollSeconds: i.pollSeconds } : {}),
    ...(typeof i.alwaysCaptureBody === "boolean" ? { alwaysCaptureBody: i.alwaysCaptureBody } : {}),
    // blank password keeps the stored ciphertext
    ...(typeof i.password === "string" && i.password.length > 0
      ? { passwordEnc: encryptSecret(i.password) }
      : {}),
  };
  await mergeSection<EmailSettings>("email", { imap });
  return Response.json({ ok: true, note: "IMAP changes take effect after a worker restart." });
}
