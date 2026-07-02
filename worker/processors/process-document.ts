import type { Job } from "bullmq";
import { and, desc, eq, inArray } from "drizzle-orm";
import { chatCompletion, createEmbedding, visionMessages } from "../../lib/ai/client";
import { classifyDocument } from "../../lib/ai/classify";
import { getActiveEmbeddingsProvider, withProvider } from "../../lib/ai/providers";
import { db } from "../../lib/db";
import { categories, documents, documentTypes, ingestionEvents } from "../../lib/db/schema";
import { extractText } from "../../lib/extract";
import { applyRules } from "../../lib/rules";
import { getSection } from "../../lib/settings";
import { getDriverForProvider } from "../../lib/storage";
import { linkTaxonomy } from "../../lib/taxonomy";

export type ProcessJobData = { documentId: number };

const VISION_INSTRUCTION =
  "Transcribe all text in this document exactly as written. Output the raw text only — no commentary, no markup.";

type DocumentRow = typeof documents.$inferSelect;

// prefix errors with the failing stage so the pipeline timeline in the UI
// can say WHERE it broke, not just that it broke
async function stage<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw new Error(`${name}: ${e instanceof Error ? e.message : e}`);
  }
}

async function runPipeline(doc: DocumentRow): Promise<void> {
  const driver = await getDriverForProvider(doc.storageProvider);
  const bytes = await stage("load", () => driver.get(doc.storageKey));

  // ---- extract (per format matrix; vision failover for images/scanned) ----
  let extracted: string | null = null;
  let method: DocumentRow["extractionMethod"] = "none";
  let visionProviderId: number | null = null;
  let noneReason: string | null = null;
  await stage("extract", async () => {
    const outcome = await extractText({
      bytes,
      mimeType: doc.mimeType,
      sourceExt: doc.sourceExt,
    });
    if (outcome.kind === "text") {
      extracted = outcome.text;
      method = outcome.method;
    } else if (outcome.kind === "needs-vision") {
      const mime =
        outcome.source === "pdf" ? "application/pdf" : (doc.mimeType ?? "image/png");
      const { value, provider } = await withProvider("vision", (p) =>
        chatCompletion(p, visionMessages(bytes, mime, VISION_INSTRUCTION)),
      );
      extracted = value.trim();
      method = "vision";
      visionProviderId = provider.id;
    } else {
      noneReason = outcome.reason;
    }
  });
  await db
    .update(documents)
    .set({
      extractedText: extracted,
      extractionMethod: method,
      aiVisionProviderId: visionProviderId,
      extractedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(documents.id, doc.id));

  // ---- classify (chat provider; even extraction-less docs get suggestions
  // from filename/sender context — never reject) ----
  await stage("classify", async () => {
    const [event] = await db
      .select()
      .from(ingestionEvents)
      .where(eq(ingestionEvents.documentId, doc.id))
      .orderBy(desc(ingestionEvents.id))
      .limit(1);
    const general = await getSection<{ timezone?: string }>("general");
    const timezone = general.timezone ?? "UTC";
    const typeNames = (await db.select({ n: documentTypes.name }).from(documentTypes)).map((r) => r.n);
    const categoryNames = (await db.select({ n: categories.name }).from(categories)).map((r) => r.n);

    const { classification, provider } = await classifyDocument({
      text: extracted ?? `(no text could be extracted: ${noneReason ?? "unknown format"})`,
      filename: doc.originalFilename,
      channel: event?.channel,
      sender: event?.senderEmail ?? event?.senderTelegramUsername ?? undefined,
      timezone,
      existingTypes: typeNames,
      existingCategories: categoryNames,
    });

    // documents without their own date still need one for sorting/lifecycle
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
    await db
      .update(documents)
      .set({
        name: classification.document_name ?? doc.originalFilename,
        vendor: classification.vendor,
        aiSummary: classification.summary,
        aiConfidence: classification.confidence,
        aiProviderId: provider.id,
        documentDate: classification.document_date ?? today,
        expiryDate: classification.expiry_date,
        amount: classification.amount,
        currency: classification.currency,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, doc.id));
    await linkTaxonomy(doc.id, classification);
  });

  // (thumbnails removed — the UI renders a colour-by-type file icon instead)

  // ---- embed (non-fatal, own try/catch: an embedding failure must never
  // mark an extracted document failed; re-embed backfills later) ----
  if (extracted) {
    try {
      const active = await getActiveEmbeddingsProvider();
      if (active) {
        const vector = await createEmbedding(active, extracted);
        await db
          .update(documents)
          .set({
            embedding: vector,
            embeddingModel: active.embeddingModel ?? active.model,
            embeddedAt: new Date(),
          })
          .where(eq(documents.id, doc.id));
      }
    } catch (e) {
      console.warn(`[embed] doc ${doc.id} non-fatal: ${e instanceof Error ? e.message : e}`);
    }
  }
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
    .returning();
  if (claimed.length === 0) {
    console.log(`[process] doc ${documentId}: not claimable, skipping`);
    return;
  }

  try {
    await runPipeline(claimed[0]);
    await db
      .update(documents)
      .set({
        processingStatus: "ai_processed",
        aiProcessedAt: new Date(),
        processingError: null,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
    // rules run AFTER AI (the design order: received → AI → rules → review)
    await runRules(documentId);
    console.log(`[process] doc ${documentId}: ai_processed`);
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
    // rules still apply on a final AI failure — hence "Failed + Rules applied"
    if (isFinal) await runRules(documentId);
    console.error(`[process] doc ${documentId} attempt ${job.attemptsMade + 1} failed: ${message}`);
    throw e; // hand back to BullMQ for backoff/retry accounting
  }
}

// rules are non-fatal: a rules error never fails an otherwise-processed document
async function runRules(documentId: number): Promise<void> {
  try {
    const { appliedNames } = await applyRules(documentId);
    if (appliedNames.length) console.log(`[rules] doc ${documentId}: applied ${appliedNames.join(", ")}`);
  } catch (e) {
    console.warn(`[rules] doc ${documentId} non-fatal: ${e instanceof Error ? e.message : e}`);
  }
}
