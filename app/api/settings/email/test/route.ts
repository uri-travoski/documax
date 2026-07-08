import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { requireAdminRequest } from "@/lib/api/admin";
import { decryptSecret } from "@/lib/crypto";
import type { SmtpSettings } from "@/lib/email/send";
import { getSection } from "@/lib/settings";
import type { ImapSettings } from "@/worker/processors/imap-poll";

type EmailSection = { imap?: ImapSettings; smtp?: SmtpSettings };

// Verifies the SAVED IMAP/SMTP config — connects (and for SMTP, authenticates)
// without sending any mail or touching the mailbox. Save first, then test,
// same as Settings → Storage.
export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const kind = body?.kind;
  if (kind !== "imap" && kind !== "smtp") {
    return Response.json({ ok: false, error: "kind must be \"imap\" or \"smtp\"." }, { status: 400 });
  }

  const { imap, smtp } = await getSection<EmailSection>("email");
  const start = Date.now();

  if (kind === "imap") {
    if (!imap?.host || !imap.user || !imap.passwordEnc) {
      return Response.json({ ok: false, error: "IMAP is not fully configured — host, user and password are required." });
    }
    const client = new ImapFlow({
      host: imap.host,
      port: imap.port ?? 993,
      secure: imap.secure ?? true,
      auth: { user: imap.user, pass: decryptSecret(imap.passwordEnc) },
      logger: false,
    });
    // ImapFlow surfaces async socket faults as an 'error' event — an
    // unhandled one crashes the process (docs/gotchas.md), so attach a no-op
    // listener; the connect() call below still rejects and is what we catch.
    client.on("error", () => {});
    try {
      await client.connect();
      await client.logout().catch(() => {});
      return Response.json({ ok: true, latencyMs: Date.now() - start });
    } catch (e) {
      return Response.json({ ok: false, error: e instanceof Error ? e.message : "Connection failed." });
    }
  }

  if (!smtp?.host) {
    return Response.json({ ok: false, error: "SMTP is not configured — a host is required." });
  }
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port ?? 587,
    secure: smtp.secure ?? false,
    ...(smtp.user
      ? { auth: { user: smtp.user, pass: smtp.passwordEnc ? decryptSecret(smtp.passwordEnc) : "" } }
      : {}),
  });
  try {
    await transport.verify();
    return Response.json({ ok: true, latencyMs: Date.now() - start });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "Connection failed." });
  }
}
