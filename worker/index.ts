// Standalone worker process (CommonJS in production — keep grammY, jose and
// next/* out of everything this imports; docs/gotchas.md).
import { Queue, Worker } from "bullmq";
import { connection, PROCESS_QUEUE, REEMBED_QUEUE } from "../lib/queue";
import { getSection } from "../lib/settings";
import { pollImapOnce, type EmailSettings } from "./processors/imap-poll";
import { processDocument } from "./processors/process-document";
import { reembedAll } from "./processors/reembed";

const IMAP_QUEUE = "imap-poll";

const worker = new Worker(PROCESS_QUEUE, processDocument, {
  connection: connection(),
  concurrency: 3,
});

const reembedWorker = new Worker(REEMBED_QUEUE, () => reembedAll().then(() => undefined), {
  connection: connection(),
  concurrency: 1,
});
reembedWorker.on("failed", (_job, err) => console.error(`[reembed] job failed: ${err.message}`));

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

// IMAP config is read ONCE at boot — a settings change needs a worker
// restart (docs/gotchas.md). `every` schedulers fire after one interval,
// never immediately.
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
}
bootstrapSchedules().catch((e) => console.error(`[worker] schedule bootstrap failed: ${e.message}`));

console.log(`[worker] consuming ${PROCESS_QUEUE}, concurrency 3`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    console.log(`[worker] ${sig} — closing`);
    await Promise.all([worker.close(), reembedWorker.close(), imapWorker.close()]);
    process.exit(0);
  });
}
