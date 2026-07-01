// Standalone worker process (CommonJS in production — keep grammY, jose and
// next/* out of everything this imports; docs/gotchas.md).
import { Worker } from "bullmq";
import { connection, PROCESS_QUEUE } from "../lib/queue";
import { processDocument } from "./processors/process-document";

const worker = new Worker(PROCESS_QUEUE, processDocument, {
  connection: connection(),
  concurrency: 3,
});

worker.on("completed", (job) => console.log(`[worker] ${job.id} completed`));
worker.on("failed", (job, err) =>
  console.error(`[worker] ${job?.id} failed (attempt ${job?.attemptsMade}): ${err.message}`),
);
worker.on("error", (err) => console.error(`[worker] error: ${err.message}`));

console.log(`[worker] consuming ${PROCESS_QUEUE}, concurrency 3`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    console.log(`[worker] ${sig} — closing`);
    await worker.close();
    process.exit(0);
  });
}
