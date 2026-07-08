// Standalone worker process (CommonJS in production — keep grammY, jose and
// next/* out of everything this imports; docs/gotchas.md).
import { Queue, Worker } from "bullmq";
import { assertRequiredEnv } from "../lib/env-check";
import { connection, MOVE_STORAGE_QUEUE, PROCESS_QUEUE, REEMBED_QUEUE } from "../lib/queue";

// fail fast on a missing/weak encryption key or session secret
assertRequiredEnv();
import { getSection } from "../lib/settings";
import { reconcileTelegramPoller, stopTelegramPoller } from "../lib/telegram/poller";
import { pollImapOnce, type EmailSettings } from "./processors/imap-poll";
import { runLifecycleOnce } from "./processors/lifecycle";
import { moveStorage } from "./processors/move-storage";
import { processDocument } from "./processors/process-document";
import { reembedAll } from "./processors/reembed";
import { runRemindersOnce } from "./processors/reminders";
import { runTagCleanupOnce } from "./processors/tag-cleanup";

const IMAP_QUEUE = "imap-poll";
const REMINDERS_QUEUE = "reminders";
const LIFECYCLE_QUEUE = "lifecycle";
const TAG_CLEANUP_QUEUE = "tag-cleanup";

const worker = new Worker(PROCESS_QUEUE, processDocument, {
  connection: connection(),
  concurrency: 3,
});

const reembedWorker = new Worker(REEMBED_QUEUE, () => reembedAll().then(() => undefined), {
  connection: connection(),
  concurrency: 1,
});
reembedWorker.on("failed", (_job, err) => console.error(`[reembed] job failed: ${err.message}`));

const moveStorageWorker = new Worker(MOVE_STORAGE_QUEUE, moveStorage, {
  connection: connection(),
  concurrency: 1,
});
moveStorageWorker.on("failed", (_job, err) => console.error(`[move-storage] job failed: ${err.message}`));

worker.on("completed", (job) => console.log(`[worker] ${job.id} completed`));
worker.on("failed", (job, err) =>
  console.error(`[worker] ${job?.id} failed (attempt ${job?.attemptsMade}): ${err.message}`),
);
worker.on("error", (err) => console.error(`[worker] error: ${err.message}`));

const imapWorker = new Worker(IMAP_QUEUE, () => pollImapOnce().then(() => undefined), {
  connection: connection(),
  concurrency: 1,
});
imapWorker.on("failed", (_job, err) => console.error(`[imap] poll failed: ${err.message}`));

const cronWorkers = [
  new Worker(REMINDERS_QUEUE, () => runRemindersOnce().then(() => undefined), { connection: connection() }),
  new Worker(LIFECYCLE_QUEUE, () => runLifecycleOnce().then(() => undefined), { connection: connection() }),
  new Worker(TAG_CLEANUP_QUEUE, () => runTagCleanupOnce().then(() => undefined), { connection: connection() }),
];
for (const w of cronWorkers) {
  w.on("failed", (_job, err) => console.error(`[${w.name}] failed: ${err.message}`));
}

// IMAP config is read ONCE at boot — a settings change needs a worker
// restart (docs/gotchas.md). `every` schedulers fire after one interval,
// never immediately. Daily/weekly jobs use wall-clock cron patterns + tz so
// a worker restart can't reset an interval countdown and starve them; their
// processors re-read settings each run.
async function bootstrapSchedules(): Promise<void> {
  const { imap } = await getSection<EmailSettings>("email");
  if (imap?.host && imap.user && imap.passwordEnc) {
    const every = (imap.pollSeconds ?? 120) * 1000;
    const queue = new Queue(IMAP_QUEUE, { connection: connection() });
    await queue.upsertJobScheduler("imap-poll", { every }, { name: IMAP_QUEUE });
    console.log(`[worker] imap-poll scheduled every ${every / 1000}s`);
  } else {
    console.log("[worker] imap not configured — poller idle");
  }

  const general = await getSection<{ timezone?: string }>("general");
  const tz = general.timezone ?? "UTC";
  const crons: [string, string][] = [
    [REMINDERS_QUEUE, "0 8 * * *"],
    [LIFECYCLE_QUEUE, "0 1 * * *"],
    [TAG_CLEANUP_QUEUE, "0 3 * * 0"],
  ];
  for (const [name, pattern] of crons) {
    const queue = new Queue(name, { connection: connection() });
    await queue.upsertJobScheduler(name, { pattern, tz }, { name });
  }
  console.log(`[worker] daily/weekly crons scheduled (tz ${tz})`);
}
bootstrapSchedules().catch((e) => console.error(`[worker] schedule bootstrap failed: ${e.message}`));

// Telegram long-poller (only runs when Settings → Telegram mode is "polling").
// Reconciled on boot and every 20s so mode/token changes apply without a
// restart. Unlike webhooks this needs no public URL — good for Tailscale/NAT.
const reconcileTelegram = () =>
  reconcileTelegramPoller().catch((e) => console.error(`[telegram] reconcile failed: ${e instanceof Error ? e.message : e}`));
reconcileTelegram();
const telegramTimer = setInterval(reconcileTelegram, 20_000);

console.log(`[worker] consuming ${PROCESS_QUEUE}, concurrency 3`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    console.log(`[worker] ${sig} — closing`);
    clearInterval(telegramTimer);
    stopTelegramPoller();
    await Promise.all([
      worker.close(),
      reembedWorker.close(),
      moveStorageWorker.close(),
      imapWorker.close(),
      ...cronWorkers.map((w) => w.close()),
    ]);
    process.exit(0);
  });
}
