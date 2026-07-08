// Worker-shared module: relative imports only.
import { Queue } from "bullmq";
import IORedis from "ioredis";

export const PROCESS_QUEUE = "process-document";
export const REEMBED_QUEUE = "reembed";
export const MOVE_STORAGE_QUEUE = "move-storage";
const MOVE_STORAGE_JOB_ID = "move-storage";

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

export type MoveStorageData = { source: string; destination: string };

let moveStorageQueue: Queue | null = null;
function getMoveStorageQueue(): Queue {
  if (!moveStorageQueue) moveStorageQueue = new Queue(MOVE_STORAGE_QUEUE, { connection: connection() });
  return moveStorageQueue;
}

// fixed jobId so only one move can ever be enqueued/active at a time — the
// caller must check getMoveStorageJob() state before calling this (see
// app/api/settings/storage/move/route.ts) to reject a genuinely concurrent
// request. A completed/failed job from a PRIOR run can still be sitting under
// this same id (removeOnComplete/removeOnFail don't prune synchronously), and
// BullMQ silently reuses that stale job instead of starting fresh work if we
// just add() over it — same gotcha as requeueProcessDocument below — so
// remove it first.
export async function enqueueMoveStorage(data: MoveStorageData): Promise<void> {
  const existing = await getMoveStorageQueue().getJob(MOVE_STORAGE_JOB_ID);
  if (existing) await existing.remove().catch(() => {});
  await getMoveStorageQueue().add(MOVE_STORAGE_QUEUE, data, {
    jobId: MOVE_STORAGE_JOB_ID,
    removeOnComplete: 5,
    removeOnFail: 5,
  });
}

export async function getMoveStorageJob() {
  return getMoveStorageQueue().getJob(MOVE_STORAGE_JOB_ID);
}

// retry after failure: the old job (in the failed set) blocks re-adding the
// same jobId, so remove it first
export async function requeueProcessDocument(documentId: number): Promise<void> {
  const existing = await processQueue().getJob(`doc-${documentId}`);
  if (existing) await existing.remove().catch(() => {});
  await enqueueProcessDocument(documentId);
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
