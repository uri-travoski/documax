// Daily expiry reminders. Due horizon = tightest configured interval still
// covering the days remaining — min{H : H >= daysUntilExpiry} — so a document
// entering between intervals, or a day lost to an outage, still fires the
// most urgent reminder. A sent_reminders row is written ONLY after the
// channel's sends succeed; UNIQUE(document_id, horizon_days, channel) makes
// delivery exactly-once. "Today" is the configured timezone, never SQL
// CURRENT_DATE (docs/gotchas.md).
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "../../lib/db";
import { documentOwners, documents, owners, sentReminders } from "../../lib/db/schema";
import { sendEmail, smtpConfigured } from "../../lib/email/send";
import { getSection } from "../../lib/settings";
import { sendTelegramMessage, telegramConfigured } from "../../lib/telegram/send";

type GeneralSettings = { timezone?: string; reminderIntervals?: number[] };

export type RemindersResult = {
  checked: number;
  sent: { documentId: number; horizon: number; channel: "email" | "telegram"; recipients: number }[];
  errors: string[];
};

const DEFAULT_INTERVALS = [7, 14, 30, 60, 90];

export function dueHorizon(daysUntil: number, intervals: number[]): number | null {
  const sorted = [...intervals].sort((a, b) => a - b);
  return sorted.find((h) => h >= daysUntil) ?? null;
}

const dayDiff = (fromYmd: string, toYmd: string) =>
  Math.round(
    (new Date(`${toYmd}T00:00:00Z`).getTime() - new Date(`${fromYmd}T00:00:00Z`).getTime()) / 86_400_000,
  );

export async function runRemindersOnce(): Promise<RemindersResult> {
  const general = await getSection<GeneralSettings>("general");
  const tz = general.timezone ?? "UTC";
  const intervals = general.reminderIntervals ?? DEFAULT_INTERVALS;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const result: RemindersResult = { checked: 0, sent: [], errors: [] };

  const rows = await db
    .select({
      id: documents.id,
      name: documents.name,
      filename: documents.originalFilename,
      expiry: documents.expiryDate,
      reminderIntervals: documents.reminderIntervals,
      ownerName: owners.name,
      ownerEmail: owners.email,
      ownerTelegramId: owners.telegramId,
    })
    .from(documents)
    .innerJoin(documentOwners, eq(documentOwners.documentId, documents.id))
    .innerJoin(owners, eq(owners.id, documentOwners.ownerId))
    .where(
      and(
        isNotNull(documents.reviewedAt),
        eq(documents.lifecycleStatus, "current"),
        isNotNull(documents.expiryDate),
      ),
    );

  const byDoc = new Map<number, { name: string; expiry: string; intervals: number[]; owners: typeof rows }>();
  for (const row of rows) {
    const entry =
      byDoc.get(row.id) ??
      { name: row.name ?? row.filename, expiry: row.expiry!, intervals: row.reminderIntervals ?? intervals, owners: [] };
    entry.owners.push(row);
    byDoc.set(row.id, entry);
  }

  const emailOk = await smtpConfigured();
  const telegramOk = await telegramConfigured();

  for (const [documentId, doc] of byDoc) {
    result.checked++;
    const daysUntil = dayDiff(today, doc.expiry);
    // per-document schedule wins; otherwise the global Preferences intervals
    const horizon = dueHorizon(daysUntil, doc.intervals);
    if (horizon === null) continue;

    const message =
      daysUntil >= 0
        ? `Reminder: "${doc.name}" expires on ${doc.expiry} (${daysUntil} day${daysUntil === 1 ? "" : "s"} left).`
        : `Reminder: "${doc.name}" expired on ${doc.expiry}.`;

    const channels: { channel: "email" | "telegram"; enabled: boolean; targets: string[]; send: (t: string) => Promise<void> }[] = [
      {
        channel: "email",
        enabled: emailOk,
        targets: [...new Set(doc.owners.map((o) => o.ownerEmail).filter((e): e is string => Boolean(e)))],
        send: (to) => sendEmail(to, `DocuMax reminder: ${doc.name}`, message),
      },
      {
        channel: "telegram",
        enabled: telegramOk,
        targets: [...new Set(doc.owners.map((o) => o.ownerTelegramId).filter((t): t is string => Boolean(t)))],
        send: (chat) => sendTelegramMessage(chat, message),
      },
    ];

    for (const { channel, enabled, targets, send } of channels) {
      if (!enabled || targets.length === 0) continue;
      const already = await db
        .select({ id: sentReminders.id })
        .from(sentReminders)
        .where(
          and(
            eq(sentReminders.documentId, documentId),
            eq(sentReminders.horizonDays, horizon),
            eq(sentReminders.channel, channel),
          ),
        )
        .limit(1);
      if (already.length > 0) continue;

      try {
        for (const target of targets) await send(target);
        // recorded only after every recipient succeeded — a failure retries
        // whole-channel on the next run
        await db
          .insert(sentReminders)
          .values({ documentId, horizonDays: horizon, channel })
          .onConflictDoNothing();
        result.sent.push({ documentId, horizon, channel, recipients: targets.length });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        result.errors.push(`doc ${documentId} ${channel}: ${msg}`);
        console.error(`[reminders] doc ${documentId} ${channel} failed (will retry next run): ${msg}`);
      }
    }
  }
  console.log(
    `[reminders] checked ${result.checked}, sent ${result.sent.length} reminder(s), ${result.errors.length} error(s)`,
  );
  return result;
}
