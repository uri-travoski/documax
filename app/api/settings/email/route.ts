import { requireAdminRequest } from "@/lib/api/admin";
import { encryptSecret } from "@/lib/crypto";
import type { SmtpSettings } from "@/lib/email/send";
import { assertPublicHost } from "@/lib/net/ssrf-guard";
import { getSection, mergeSection } from "@/lib/settings";
import type { EmailSettings as ImapSection } from "@/worker/processors/imap-poll";

type EmailSection = ImapSection & { smtp?: SmtpSettings };

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { imap, smtp } = await getSection<EmailSection>("email");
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
    smtp: {
      host: smtp?.host ?? "",
      port: smtp?.port ?? 587,
      secure: smtp?.secure ?? false,
      user: smtp?.user ?? "",
      password_set: Boolean(smtp?.passwordEnc),
      from: smtp?.from ?? "",
    },
  });
}

// the email section holds BOTH imap and smtp — merge, never replace
// (docs/gotchas.md); IMAP changes take effect on worker restart
export async function PUT(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  if ((!b?.imap || typeof b.imap !== "object") && (!b?.smtp || typeof b.smtp !== "object")) {
    return Response.json({ error: "imap and/or smtp object is required." }, { status: 400 });
  }
  for (const host of [b.imap?.host, b.smtp?.host]) {
    if (typeof host === "string" && host.trim()) {
      try {
        await assertPublicHost(host.trim());
      } catch (e) {
        return Response.json(
          { error: `Mail host rejected: ${e instanceof Error ? e.message : "invalid host"}` },
          { status: 400 },
        );
      }
    }
  }
  const current = await getSection<EmailSection>("email");
  const patch: Partial<EmailSection> = {};

  if (b.imap && typeof b.imap === "object") {
    const i = b.imap;
    patch.imap = {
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
  }
  if (b.smtp && typeof b.smtp === "object") {
    const s = b.smtp;
    patch.smtp = {
      ...current.smtp,
      ...(typeof s.host === "string" ? { host: s.host.trim() } : {}),
      ...(Number.isInteger(s.port) ? { port: s.port } : {}),
      ...(typeof s.secure === "boolean" ? { secure: s.secure } : {}),
      ...(typeof s.user === "string" ? { user: s.user.trim() } : {}),
      ...(typeof s.from === "string" ? { from: s.from.trim() } : {}),
      ...(typeof s.password === "string" && s.password.length > 0
        ? { passwordEnc: encryptSecret(s.password) }
        : {}),
    };
  }
  await mergeSection<EmailSection>("email", patch);
  return Response.json({ ok: true, note: "IMAP changes take effect after a worker restart." });
}
