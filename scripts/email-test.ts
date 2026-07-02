// Phase 11 email harness: GreenMail (--network host, plaintext IMAP :3143,
// SMTP :3025, auth disabled). Saves and restores the email settings row.
// Usage: DATABASE_URL=... REDIS_URL=... APP_ENCRYPTION_KEY=... \
//        APP_SESSION_SECRET=... STORAGE_LOCAL_PATH=... npx tsx scripts/email-test.ts
import { eq, like } from "drizzle-orm";
import nodemailer from "nodemailer";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { documents, settings } from "../lib/db/schema";
import { getSection, mergeSection } from "../lib/settings";
import { pollImapOnce, type EmailSettings } from "../worker/processors/imap-poll";

const MAILBOX = "ingest@documax.test";

async function main() {
  const prior = await getSection<EmailSettings>("email");
  await db.delete(documents).where(like(documents.originalFilename, "email-test-%"));

  try {
    await mergeSection<EmailSettings>("email", {
      imap: {
        host: "localhost",
        port: 3143,
        secure: false, // GreenMail IMAP :3143 is plaintext (docs/gotchas.md)
        user: MAILBOX,
        passwordEnc: encryptSecret(MAILBOX),
        pollSeconds: 60,
      },
    });

    const smtp = nodemailer.createTransport({ host: "localhost", port: 3025, secure: false });
    await smtp.sendMail({
      from: "sarah@example.com",
      to: MAILBOX,
      subject: "Dyson invoice attached",
      text: "Invoice attached.",
      attachments: [
        {
          filename: "email-test-invoice.txt",
          content: `INVOICE #4482 Dyson V15 total $949.00 AUD\n${"x".repeat(700)}`,
        },
      ],
    });
    await smtp.sendMail({
      from: "agent@realestate.example.com",
      to: MAILBOX,
      subject: "email-test-rent-receipt",
      html: "<h1>Rent receipt</h1><p>Rent for July 2026: <b>$2,300</b> received with thanks.</p><img src=\"cid:sig\"><script>bad()</script>",
    });

    const first = await pollImapOnce();
    console.log(`poll 1: ${JSON.stringify(first)}`);
    if (first.messages !== 2 || first.ingested !== 2 || first.errors.length) {
      throw new Error("expected 2 messages -> 2 ingests");
    }

    const attDocs = await db.select().from(documents).where(eq(documents.originalFilename, "email-test-invoice.txt"));
    if (attDocs.length !== 1) throw new Error("attachment document missing");
    const bodyDocs = await db.select().from(documents).where(eq(documents.originalFilename, "email-test-rent-receipt.pdf"));
    if (bodyDocs.length !== 1) throw new Error("body->PDF document missing");
    const [{ storageKey }] = bodyDocs;
    const { LocalDriver } = await import("../lib/storage/local");
    const pdfBytes = await new LocalDriver().get(storageKey);
    if (!pdfBytes.subarray(0, 5).toString("latin1").startsWith("%PDF-")) {
      throw new Error("body render did not produce a real PDF");
    }
    console.log(`attachment + body->PDF documents created (body PDF ${pdfBytes.length} bytes)`);

    const second = await pollImapOnce();
    console.log(`poll 2: ${JSON.stringify(second)}`);
    if (second.messages !== 0) throw new Error("\\Seen not honoured — messages re-ingested");
    console.log("re-poll ingested nothing (\\Seen flag honoured)");

    // provenance recorded
    const [att] = attDocs;
    const events = await db.execute(
      (await import("drizzle-orm")).sql`SELECT sender_email, subject FROM ingestion_events WHERE document_id=${att.id}`,
    );
    const ev = events.rows[0] as { sender_email: string; subject: string };
    if (ev.sender_email !== "sarah@example.com" || !ev.subject.includes("Dyson")) {
      throw new Error(`provenance wrong: ${JSON.stringify(ev)}`);
    }
    console.log("provenance (sender + subject) recorded");
    console.log("email harness passed");
  } finally {
    // restore the row exactly (a wholesale write is safe here: we saved it)
    await db.delete(settings).where(eq(settings.section, "email"));
    if (Object.keys(prior).length) await mergeSection("email", prior);
    await db.delete(documents).where(like(documents.originalFilename, "email-test-%"));
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
