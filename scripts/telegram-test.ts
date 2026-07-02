// Phase 11 Telegram harness. Requires: fake Bot API on :4600, the Next app on
// :3999 started with TELEGRAM_API_ROOT=http://127.0.0.1:4600.
// Usage: DATABASE_URL=... APP_ENCRYPTION_KEY=... npx tsx scripts/telegram-test.ts
import { eq, like } from "drizzle-orm";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { documents, telegramSenders } from "../lib/db/schema";
import { mergeSection } from "../lib/settings";

const APP = process.env.APP_URL ?? "http://localhost:3999";
const FAKE = "http://127.0.0.1:4600";
const SECRET = "testsecret";

const update = (fromId: number, username: string) => ({
  update_id: fromId,
  message: {
    message_id: fromId,
    date: 1751400000,
    chat: { id: fromId, type: "private" },
    from: { id: fromId, is_bot: false, first_name: username, username },
    photo: [
      { file_id: "small", file_unique_id: "u0", width: 90, height: 120, file_size: 1200 },
      { file_id: "big", file_unique_id: "u1", width: 240, height: 320, file_size: 9000 },
    ],
  },
});

async function post(body: object, secret: string) {
  return fetch(`${APP}/api/webhooks/telegram`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret },
    body: JSON.stringify(body),
  });
}

async function main() {
  await db.delete(documents).where(like(documents.originalFilename, "photo-u1%"));
  await mergeSection("telegram", { tokenEnc: encryptSecret("faketoken"), webhookSecret: SECRET });
  await db.insert(telegramSenders).values({ telegramId: "111", username: "maya" }).onConflictDoNothing();
  await db.delete(telegramSenders).where(eq(telegramSenders.telegramId, "222"));

  // 1. whitelisted photo -> document
  const ok = await post(update(111, "maya"), SECRET);
  if (ok.status !== 200) throw new Error(`whitelisted update HTTP ${ok.status}`);
  const created = await db.select().from(documents).where(like(documents.originalFilename, "photo-u1%"));
  if (created.length !== 1) throw new Error(`expected 1 telegram document, got ${created.length}`);
  console.log(`whitelisted photo ingested: ${created[0].originalFilename} (${created[0].sizeBytes} bytes)`);

  // 2. non-whitelisted -> 200, no document, polite reply
  const before = created.length;
  const drop = await post(update(222, "stranger"), SECRET);
  if (drop.status !== 200) throw new Error(`non-whitelisted must be ACKed 200, got ${drop.status}`);
  const after = await db.select().from(documents).where(like(documents.originalFilename, "photo-%"));
  if (after.length !== before) throw new Error("non-whitelisted sender created a document");
  const stats = (await (await fetch(`${FAKE}/stats`)).json()) as { sent: { chat_id: number; text: string }[] };
  const polite = stats.sent.find((m) => m.chat_id === 222 && /isn't on the allowed list/.test(m.text));
  if (!polite) throw new Error(`polite reply missing: ${JSON.stringify(stats.sent)}`);
  console.log("non-whitelisted sender: ACKed 200, no document, polite reply sent");

  // 3. wrong secret -> 401
  const bad = await post(update(111, "maya"), "wrong-secret");
  if (bad.status !== 401) throw new Error(`wrong secret must 401, got ${bad.status}`);
  console.log("wrong webhook secret rejected with 401");

  // provenance
  const events = await db.execute(
    (await import("drizzle-orm")).sql`SELECT channel, sender_telegram_id, sender_telegram_username FROM ingestion_events WHERE document_id=${created[0].id}`,
  );
  const ev = events.rows[0] as { channel: string; sender_telegram_id: string; sender_telegram_username: string };
  if (ev.channel !== "telegram" || ev.sender_telegram_id !== "111" || ev.sender_telegram_username !== "maya") {
    throw new Error(`provenance wrong: ${JSON.stringify(ev)}`);
  }
  console.log("provenance (telegram sender) recorded");

  await db.delete(documents).where(like(documents.originalFilename, "photo-u1%"));
  console.log("telegram harness passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
