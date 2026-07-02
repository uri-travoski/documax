// IMAP ingestion poller. imapflow/mailparser are CJS — static imports are
// fine in the worker (docs/gotchas.md). \\Seen (double backslash!) is added
// only after ALL of a message's ingests succeed, so failures retry next poll
// (ingestFile dedups by hash, replay only appends an ingestion_event).
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { decryptSecret } from "../../lib/crypto";
import { renderEmailBodyToPdf } from "../../lib/email/render";
import { ingestFile } from "../../lib/ingest";
import { getSection } from "../../lib/settings";

export type ImapSettings = {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  passwordEnc?: string;
  pollSeconds?: number;
  alwaysCaptureBody?: boolean;
};
export type EmailSettings = { imap?: ImapSettings; smtp?: Record<string, unknown> };

export type PollResult = { messages: number; ingested: number; rejected: number; errors: string[] };

export async function pollImapOnce(): Promise<PollResult> {
  const { imap } = await getSection<EmailSettings>("email");
  if (!imap?.host || !imap.user || !imap.passwordEnc) {
    return { messages: 0, ingested: 0, rejected: 0, errors: ["IMAP is not configured"] };
  }

  const result: PollResult = { messages: 0, ingested: 0, rejected: 0, errors: [] };
  const client = new ImapFlow({
    host: imap.host,
    port: imap.port ?? 993,
    secure: imap.secure ?? true,
    auth: { user: imap.user, pass: decryptSecret(imap.passwordEnc) },
    logger: false,
  });

  await client.connect();
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const unseen = await client.search({ seen: false }, { uid: true });
      for (const uid of unseen || []) {
        result.messages++;
        try {
          const download = await client.download(String(uid), undefined, { uid: true });
          const chunks: Buffer[] = [];
          for await (const chunk of download.content) chunks.push(chunk as Buffer);
          const parsed = await simpleParser(Buffer.concat(chunks));
          const senderEmail = parsed.from?.value?.[0]?.address ?? undefined;
          const subject = parsed.subject ?? undefined;

          let usable = 0;
          for (const att of parsed.attachments ?? []) {
            const outcome = await ingestFile({
              bytes: att.content,
              filename: att.filename ?? "attachment",
              mimeType: att.contentType,
              channel: "email",
              provenance: { senderEmail, subject },
            });
            if (outcome.kind === "rejected") result.rejected++;
            else {
              usable++;
              result.ingested++;
            }
          }

          // no usable attachment -> the body itself becomes the document
          if (usable === 0 || imap.alwaysCaptureBody) {
            const pdf = await renderEmailBodyToPdf({
              html: typeof parsed.html === "string" ? parsed.html : null,
              text: parsed.text ?? null,
              subject,
            });
            const outcome = await ingestFile({
              bytes: pdf,
              filename: `${(subject ?? "email").replace(/[/\\]/g, "-").slice(0, 80)}.pdf`,
              mimeType: "application/pdf",
              channel: "email",
              provenance: { senderEmail, subject },
            });
            if (outcome.kind !== "rejected") result.ingested++;
          }

          await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          result.errors.push(`uid ${uid}: ${msg}`);
          console.error(`[imap] uid ${uid} failed (left UNSEEN for retry): ${msg}`);
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => {});
  }
  if (result.messages > 0) {
    console.log(`[imap] ${result.messages} message(s): ${result.ingested} ingested, ${result.rejected} junk-rejected`);
  }
  return result;
}
