// Worker-shared module: relative imports only.
import { Queue } from "bullmq";
import IORedis from "ioredis";

export const PROCESS_QUEUE = "process-document";
export const REEMBED_QUEUE = "reembed";

let redis: IORedis | null = null;
export function connection(): IORedis {
  if (!redis) {
    redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null, // BullMQ requirement
    });
  }
  return redis;
}

let queue: Queue | null = null;
function processQueue(): Queue {
  if (!queue) queue = new Queue(PROCESS_QUEUE, { connection: connection() });
  return queue;
}

let reembedQueue: Queue | null = null;

// jobId "reembed" collapses concurrent triggers into one run
export async function enqueueReembed(): Promise<void> {
  if (!reembedQueue) reembedQueue = new Queue(REEMBED_QUEUE, { connection: connection() });
  await reembedQueue.add(REEMBED_QUEUE, {}, { jobId: "reembed", removeOnComplete: 10, removeOnFail: 10 });
}

export async function enqueueProcessDocument(documentId: number): Promise<void> {
  await processQueue().add(
    PROCESS_QUEUE,
    { documentId },
    {
      jobId: `doc-${documentId}`, // BullMQ v5 forbids ':' in custom ids
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: 1000,
      removeOnFail: 5000,
    },
  );
}
