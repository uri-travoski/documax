// Phase 12 reminders harness: GreenMail SMTP (:3025) + fake Bot API (:4600
// via TELEGRAM_API_ROOT). Saves and restores email + telegram settings rows.
// Usage: DATABASE_URL=... REDIS_URL=... APP_ENCRYPTION_KEY=... \
//        TELEGRAM_API_ROOT=http://127.0.0.1:4600 npx tsx scripts/reminders-test.ts
import { eq, like } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { documentOwners, documents, owners, sentReminders, settings } from "../lib/db/schema";
import { getSection, mergeSection } from "../lib/settings";
import { dueHorizon, runRemindersOnce } from "../worker/processors/reminders";

const OWNER_EMAIL = "maya@documax.test";

async function inboxCount(): Promise<number> {
  const client = new ImapFlow({
    host: "localhost", port: 3143, secure: false,
    auth: { user: OWNER_EMAIL, pass: OWNER_EMAIL }, logger: false,
  });
  await client.connect();
  const status = await client.status("INBOX", { messages: true });
  await client.logout().catch(() => {});
  return status.messages ?? 0;
}

async function fakeTgSentCount(): Promise<number> {
  const stats = (await (await fetch("http://127.0.0.1:4600/stats")).json()) as { sent: unknown[] };
  return stats.sent.length;
}

async function main() {
  // horizon math
  const intervals = [7, 14, 30, 60, 90];
  if (dueHorizon(5, intervals) !== 7) throw new Error("horizon(5) should be 7");
  if (dueHorizon(7, intervals) !== 7) throw new Error("horizon(7) should be 7");
  if (dueHorizon(45, intervals) !== 60) throw new Error("horizon(45) should be 60");
  if (dueHorizon(-2, intervals) !== 7) throw new Error("horizon(-2) should be 7 (overdue)");
  if (dueHorizon(200, intervals) !== null) throw new Error("horizon(200) should be null");
  console.log("horizon math ok (tightest interval >= days remaining)");

  const priorEmail = await getSection("email");
  const priorTelegram = await getSection("telegram");
  await db.delete(documents).where(like(documents.fileHash, "reminders-test%"));
  await db.delete(owners).where(eq(owners.email, OWNER_EMAIL));

  try {
    await mergeSection("email", {
      smtp: { host: "localhost", port: 3025, secure: false, from: "documax@documax.test" },
    });
    await mergeSection("telegram", { tokenEnc: encryptSecret("faketoken") });

    const [owner] = await db
      .insert(owners)
      .values({ name: "Maya", email: OWNER_EMAIL, telegramId: "111" })
      .returning();
    const expiry = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const farExpiry = new Date(Date.now() + 200 * 86_400_000).toISOString().slice(0, 10);
    const [doc] = await db.insert(documents).values({
      fileHash: "reminders-test-1", originalFilename: "passport.pdf", name: "Passport — Maya",
      sizeBytes: 10, storageProvider: "local", storageKey: "x/reminders-1",
      reviewedAt: new Date(), expiryDate: expiry, processingStatus: "ai_processed",
    }).returning();
    const [farDoc] = await db.insert(documents).values({
      fileHash: "reminders-test-2", originalFilename: "warranty.pdf",
      sizeBytes: 10, storageProvider: "local", storageKey: "x/reminders-2",
      reviewedAt: new Date(), expiryDate: farExpiry, processingStatus: "ai_processed",
    }).returning();
    await db.insert(documentOwners).values([
      { documentId: doc.id, ownerId: owner.id },
      { documentId: farDoc.id, ownerId: owner.id },
    ]);

    const mailBefore = await inboxCount();
    const tgBefore = await fakeTgSentCount();

    const first = await runRemindersOnce();
    if (first.errors.length) throw new Error(`errors: ${first.errors.join(" | ")}`);
    const sentKeys = first.sent.map((s) => `${s.documentId}:${s.horizon}:${s.channel}`).sort();
    const expected = [`${doc.id}:7:email`, `${doc.id}:7:telegram`].sort();
    if (JSON.stringify(sentKeys) !== JSON.stringify(expected)) {
      throw new Error(`sent mismatch: ${JSON.stringify(first.sent)} (far-expiry doc must NOT fire)`);
    }
    const mailAfter = await inboxCount();
    const tgAfter = await fakeTgSentCount();
    if (mailAfter !== mailBefore + 1) throw new Error(`expected 1 new mail, got ${mailAfter - mailBefore}`);
    if (tgAfter !== tgBefore + 1) throw new Error(`expected 1 new telegram msg, got ${tgAfter - tgBefore}`);
    console.log(`reminder fired once per channel (email + telegram), horizon 7; 200-day doc skipped`);

    const second = await runRemindersOnce();
    if (second.sent.length !== 0) throw new Error("second run re-sent — exactly-once violated");
    if ((await inboxCount()) !== mailAfter || (await fakeTgSentCount()) !== tgAfter) {
      throw new Error("second run delivered messages — exactly-once violated");
    }
    console.log("second run sent nothing (UNIQUE(document,horizon,channel) exactly-once)");

    const rows = await db.select().from(sentReminders).where(eq(sentReminders.documentId, doc.id));
    if (rows.length !== 2) throw new Error(`sent_reminders rows: ${rows.length}`);
    console.log("sent_reminders recorded after successful sends only");
    console.log("reminders harness passed");
  } finally {
    await db.delete(documents).where(like(documents.fileHash, "reminders-test%"));
    await db.delete(owners).where(eq(owners.email, OWNER_EMAIL));
    await db.delete(settings).where(eq(settings.section, "email"));
    if (Object.keys(priorEmail).length) await mergeSection("email", priorEmail);
    await db.delete(settings).where(eq(settings.section, "telegram"));
    if (Object.keys(priorTelegram).length) await mergeSection("telegram", priorTelegram);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
