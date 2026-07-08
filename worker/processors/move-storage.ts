// Worker-shared module: relative imports only (no @/ alias, docs/gotchas.md).
import type { Job } from "bullmq";
import { eq } from "drizzle-orm";
import type { MoveStorageData } from "../../lib/queue";
import { db } from "../../lib/db";
import { documents } from "../../lib/db/schema";
import { mergeSection } from "../../lib/settings";
import { getDriverForProvider } from "../../lib/storage";
import type { StorageProvider, StorageSettings } from "../../lib/storage/types";

export type MoveProgress = {
  total: number;
  moved: number;
  failed: number;
  currentFile: string | null;
  startedAt: string;
  updatedAt: string;
  etaSeconds: number | null;
  source: string;
  destination: string;
};

export type MoveOutcome = {
  total: number;
  moved: number;
  failed: number;
  source: string;
  destination: string;
  errors: { publicId: string; message: string }[];
  finishedAt: string;
  aborted?: string;
};

const MAX_STORED_ERRORS = 20;

// Moves every document currently on `source` to `destination`, updating each
// row's storage_provider as soon as its bytes land on the new backend (before
// the old copy is deleted, so a delete failure never strands a document
// unreadable). Resumable for free: re-running with the same source/destination
// only ever queries documents still on `source`, so a partial failure or a
// killed worker just needs the job re-triggered, not a checkpoint.
export async function moveStorage(job: Job<MoveStorageData>): Promise<MoveOutcome> {
  const { source, destination } = job.data;
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const rows = await db
    .select({
      id: documents.id,
      publicId: documents.publicId,
      storageKey: documents.storageKey,
      mimeType: documents.mimeType,
      name: documents.name,
      documentDate: documents.documentDate,
    })
    .from(documents)
    .where(eq(documents.storageProvider, source));

  const total = rows.length;
  let moved = 0;
  let failed = 0;
  const errors: MoveOutcome["errors"] = [];

  const publish = async (currentFile: string | null) => {
    const elapsedMs = Date.now() - startMs;
    const done = moved + failed;
    const avgMs = done > 0 ? elapsedMs / done : null;
    const etaSeconds = avgMs != null ? Math.round((avgMs * (total - done)) / 1000) : null;
    const progress: MoveProgress = {
      total,
      moved,
      failed,
      currentFile,
      startedAt,
      updatedAt: new Date().toISOString(),
      etaSeconds,
      source,
      destination,
    };
    await job.updateProgress(progress);
  };
  await publish(null);

  if (total > 0) {
    let srcDriver;
    let destDriver;
    try {
      srcDriver = await getDriverForProvider(source);
      destDriver = await getDriverForProvider(destination);
    } catch (e) {
      const outcome: MoveOutcome = {
        total,
        moved: 0,
        failed: 0,
        source,
        destination,
        errors: [],
        finishedAt: new Date().toISOString(),
        aborted: e instanceof Error ? e.message : String(e),
      };
      await mergeSection("moveStorage", outcome);
      throw e;
    }

    for (const doc of rows) {
      try {
        const bytes = await srcDriver.get(doc.storageKey);
        await destDriver.put(doc.storageKey, bytes, doc.mimeType ?? undefined);
        if (destination === "gdrive" && doc.name && destDriver.setDisplayName) {
          const ext = doc.storageKey.match(/\.[^./]+$/)?.[0] ?? "";
          const displayName = `${doc.documentDate ? `${doc.documentDate} ` : ""}${doc.name}${ext}`;
          await destDriver.setDisplayName(doc.storageKey, displayName).catch(() => {});
        }
        await db
          .update(documents)
          .set({ storageProvider: destination, updatedAt: new Date() })
          .where(eq(documents.id, doc.id));
        await srcDriver
          .delete(doc.storageKey)
          .catch((e) =>
            console.warn(`[move-storage] cleanup failed for doc ${doc.id}: ${e instanceof Error ? e.message : e}`),
          );
        moved++;
      } catch (e) {
        failed++;
        const message = e instanceof Error ? e.message : String(e);
        if (errors.length < MAX_STORED_ERRORS) errors.push({ publicId: doc.publicId, message });
        console.error(`[move-storage] doc ${doc.id} failed: ${message}`);
      }
      await publish(doc.storageKey);
    }
  }

  // new uploads follow the migrated documents — but only if the move
  // actually landed something (or there was nothing to move at all); an
  // all-failed run leaves the active provider untouched since nothing
  // actually made it to the destination.
  if (moved > 0 || total === 0) {
    await mergeSection<StorageSettings>("storage", { provider: destination as StorageProvider });
  }

  const outcome: MoveOutcome = { total, moved, failed, source, destination, errors, finishedAt: new Date().toISOString() };
  await mergeSection("moveStorage", outcome);
  console.log(`[move-storage] ${source} -> ${destination}: ${moved}/${total} moved, ${failed} failed`);
  return outcome;
}
