import type { Job } from "bullmq";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../lib/db";
import { documents } from "../../lib/db/schema";

export type ProcessJobData = { documentId: number };

// Phase 5 replaces this with the real matrix: extract → classify →
// persist+FTS → thumbnail → embed → finalize. Until then every claim fails
// HONESTLY — the message below is what the UI pipeline timeline shows.
async function runPipeline(documentId: number): Promise<void> {
  void documentId;
  throw new Error("Extraction pipeline not implemented yet (BUILD_PLAN Phase 5).");
}

export async function processDocument(job: Job<ProcessJobData>): Promise<void> {
  const { documentId } = job.data;

  // guarded claim: rowCount 0 means another worker owns it
  const claimed = await db
    .update(documents)
    .set({ processingStatus: "processing", updatedAt: new Date() })
    .where(
      and(
        eq(documents.id, documentId),
        inArray(documents.processingStatus, ["unprocessed", "retrying"]),
      ),
    )
    .returning({ id: documents.id });
  if (claimed.length === 0) {
    console.log(`[process] doc ${documentId}: not claimable, skipping`);
    return;
  }

  try {
    await runPipeline(documentId);
    await db
      .update(documents)
      .set({ processingStatus: "ai_processed", aiProcessedAt: new Date(), processingError: null, updatedAt: new Date() })
      .where(eq(documents.id, documentId));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // BullMQ v5: inside the processor attemptsMade counts PRIOR attempts
    // (0 on the first run) — verified empirically; the failed event sees it
    // post-increment. Final attempt: attemptsMade + 1 === opts.attempts.
    const isFinal = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await db
      .update(documents)
      .set({
        processingStatus: isFinal ? "failed_ai" : "retrying",
        processingError: message,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
    console.error(`[process] doc ${documentId} attempt ${job.attemptsMade + 1} failed: ${message}`);
    throw e; // hand back to BullMQ for backoff/retry accounting
  }
}
