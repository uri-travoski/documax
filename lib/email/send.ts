// Worker-shared module: nodemailer is CJS, static import is fine and it is a
// RUNTIME dependency (docs/gotchas.md).
import nodemailer from "nodemailer";
import { decryptSecret } from "../crypto";
import { getSection } from "../settings";

export type SmtpSettings = {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  passwordEnc?: string;
  from?: string;
};
type EmailSection = { smtp?: SmtpSettings };

export async function smtpConfigured(): Promise<boolean> {
  const { smtp } = await getSection<EmailSection>("email");
  return Boolean(smtp?.host);
}

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const { smtp } = await getSection<EmailSection>("email");
  if (!smtp?.host) throw new Error("SMTP is not configured (Settings → Mail)");
  const transport = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port ?? 587,
    secure: smtp.secure ?? false,
    ...(smtp.user
      ? { auth: { user: smtp.user, pass: smtp.passwordEnc ? decryptSecret(smtp.passwordEnc) : "" } }
      : {}),
  });
  await transport.sendMail({
    from: smtp.from ?? smtp.user ?? "documax@localhost",
    to,
    subject,
    text,
  });
}
