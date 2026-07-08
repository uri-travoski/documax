import { count, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { enqueueMoveStorage, getMoveStorageJob } from "@/lib/queue";
import { getSection } from "@/lib/settings";
import { getDriverForProvider } from "@/lib/storage";
import type { StorageProvider } from "@/lib/storage/types";
import type { MoveOutcome, MoveProgress } from "@/worker/processors/move-storage";

const PROVIDERS: StorageProvider[] = ["local", "s3", "gdrive"];

// moveStorage() publishes a progress heartbeat after every file — if a worker
// dies mid-move (crash, restart), BullMQ's own stalled-job recovery isn't
// reliably fast/consistent enough to depend on for a single-admin self-hosted
// app, so an "active" job with no heartbeat in this long is treated as dead
// rather than a permanent lock (matches the resumable-by-design query: the
// next real move only ever picks up documents still on `source`).
const STALE_ACTIVE_MS = 60_000;

async function isBlocking(job: Awaited<ReturnType<typeof getMoveStorageJob>>): Promise<boolean> {
  if (!job) return false;
  const state = await job.getState();
  if (state === "waiting" || state === "delayed") return true;
  if (state !== "active") return false;
  const progress = job.progress as MoveProgress | undefined;
  if (!progress?.updatedAt) return true; // just started, no heartbeat yet — still genuinely active
  return Date.now() - new Date(progress.updatedAt).getTime() < STALE_ACTIVE_MS;
}

// Kicks off a bulk relocation of every document on `source` to `destination`.
// Runs as a worker job (see worker/processors/move-storage.ts) since it can
// take a while for a large library — this route only validates, runs a fast
// connectivity preflight against the destination, and enqueues.
export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;

  const body = await request.json().catch(() => null);
  const source = body?.source;
  const destination = body?.destination;
  if (!PROVIDERS.includes(source) || !PROVIDERS.includes(destination)) {
    return Response.json({ error: "Invalid source or destination." }, { status: 400 });
  }
  if (source === destination) {
    return Response.json({ error: "Source and destination must differ." }, { status: 400 });
  }

  const existing = await getMoveStorageJob();
  if (await isBlocking(existing)) {
    return Response.json({ error: "A move is already in progress." }, { status: 409 });
  }

  // fail fast with one clear error instead of discovering a bad destination
  // config N documents in (same write/read/delete check as the Storage
  // settings "Save & test connection" button).
  try {
    const driver = await getDriverForProvider(destination);
    const key = `_documax-test/${randomUUID()}.txt`;
    const marker = "documax move preflight";
    await driver.put(key, Buffer.from(marker), "text/plain");
    const back = await driver.get(key);
    await driver.delete(key);
    if (back.toString("utf8") !== marker) throw new Error("read-back mismatch");
  } catch (e) {
    return Response.json(
      { error: `Destination not reachable: ${e instanceof Error ? e.message : "connection failed"}` },
      { status: 400 },
    );
  }

  const [{ total }] = await db
    .select({ total: count() })
    .from(documents)
    .where(eq(documents.storageProvider, source));

  await enqueueMoveStorage({ source, destination });
  return Response.json({ ok: true, total });
}

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;

  const job = await getMoveStorageJob();
  const running = await isBlocking(job);
  const progress = running ? ((job?.progress as MoveProgress) ?? null) : null;
  const lastOutcome = await getSection<MoveOutcome>("moveStorage");
  return Response.json({
    running,
    progress,
    lastOutcome: Object.keys(lastOutcome).length ? lastOutcome : null,
  });
}
