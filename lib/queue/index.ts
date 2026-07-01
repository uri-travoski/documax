// Worker-shared module: relative imports only.
import { Queue } from "bullmq";
import IORedis from "ioredis";

export const PROCESS_QUEUE = "process-document";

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
