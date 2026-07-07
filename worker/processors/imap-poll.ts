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

// Bound what a single (unauthenticated) inbound message can pull into memory.
// A message over the cap is marked \Seen and skipped so it can't be re-downloaded
// every poll (which would be a sustained OOM/crash-loop).
const MAX_MESSAGE_BYTES = 60 * 1024 * 1024; // 60 MB
const MAX_ATTACHMENTS = 20;
const MAX_BODY_CHARS = 256 * 1024;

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
  // ImapFlow surfaces async socket faults (e.g. a TLS/socket timeout) as an
  // 'error' EVENT. Without a listener Node treats an EventEmitter 'error' as
  // fatal and kills the whole worker process — attach one so an IMAP timeout is
  // logged, not fatal. The in-flight operation still rejects and is handled by
  // the try/catch below (or the BullMQ job failure).
  client.on("error", (e) => {
    console.error(`[imap] client error (non-fatal): ${e instanceof Error ? e.message : e}`);
  });

  try {
    await client.connect();
  } catch (e) {
    return { ...result, errors: [`connect failed: ${e instanceof Error ? e.message : e}`] };
  }
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const unseen = await client.search({ seen: false }, { uid: true });
      for (const uid of unseen || []) {
        result.messages++;
        try {
          const download = await client.download(String(uid), undefined, { uid: true });
          const chunks: Buffer[] = [];
          let total = 0;
          let oversize = false;
          for await (const chunk of download.content) {
            total += (chunk as Buffer).length;
            if (total > MAX_MESSAGE_BYTES) {
              oversize = true;
              break;
            }
            chunks.push(chunk as Buffer);
          }
          if (oversize) {
            result.rejected++;
            // do NOT leave UNSEEN — an oversize message must not be re-downloaded forever
            await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
            console.warn(`[imap] uid ${uid} exceeds ${MAX_MESSAGE_BYTES} bytes — skipped`);
            continue;
          }
          const parsed = await simpleParser(Buffer.concat(chunks));
          const senderEmail = parsed.from?.value?.[0]?.address ?? undefined;
          const subject = parsed.subject ?? undefined;

          let usable = 0;
          for (const att of (parsed.attachments ?? []).slice(0, MAX_ATTACHMENTS)) {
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
              html: typeof parsed.html === "string" ? parsed.html.slice(0, MAX_BODY_CHARS) : null,
              text: parsed.text ? parsed.text.slice(0, MAX_BODY_CHARS) : null,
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
