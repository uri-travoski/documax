import { createHash } from "node:crypto";
import type { Job } from "bullmq";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { chatCompletion, createEmbedding, imageDataUrl, visionMessages } from "../../lib/ai/client";
import { classifyDocument } from "../../lib/ai/classify";
import { getActiveEmbeddingsProvider, withProvider } from "../../lib/ai/providers";
import { db } from "../../lib/db";
import { categories, documents, documentTypes, ingestionEvents } from "../../lib/db/schema";
import { extractText, renderPdfPages } from "../../lib/extract";
import { applyRules } from "../../lib/rules";
import { getSection } from "../../lib/settings";
import { getDriverForProvider } from "../../lib/storage";
import { linkTaxonomy } from "../../lib/taxonomy";

export type ProcessJobData = { documentId: number };

const VISION_INSTRUCTION =
  "Transcribe all text in this document exactly as written. Output the raw text only — no commentary, no markup.";

// Bound a single job's ESSENTIAL work (load -> extract -> classify). Frees the
// worker slot and marks the doc failed instead of a hung parser / slow provider
// parking a slot indefinitely. Embeddings run AFTER this cap (see embedDocument)
// so a slow embed can never fail an already-classified document.
// (Note: cannot interrupt a synchronous CPU loop — that's why we also cap input
// size and vision bytes, and should keep parser deps patched.)
const JOB_TIMEOUT_MS = 180_000;
// Cap bytes sent to a vision model (memory + base64 string size + AI cost).
const MAX_VISION_BYTES = 15 * 1024 * 1024;

// Stored error is shown in the UI — redact absolute paths and URLs (internal
// filesystem layout / provider endpoints) while keeping the stage prefix and
// error nature. The raw message still goes to the server log.
function scrubError(msg: string): string {
  return msg
    .replace(/\/(?:data|srv|home|app|root|var|usr|tmp)\/[^\s"']*/g, "<path>")
    .replace(/https?:\/\/[^\s"']+/g, "<url>")
    .slice(0, 500);
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      const t = setTimeout(() => reject(new Error(`pipeline: timed out after ${ms}ms`)), ms);
      t.unref?.();
    }),
  ]);
}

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

// Raised when a document's extracted text matches an existing one (the same
// document re-arriving as different bytes). The arrival has already been merged
// into the original and removed, so the pipeline just stops.
class DuplicateDocumentError extends Error {
  constructor(public originalPublicId: string) {
    super(`content duplicate of ${originalPublicId}`);
  }
}

const MIN_DEDUP_CHARS = 64; // too little text collides by chance — don't dedup it
const normalizeText = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

// Byte-hash dedup already runs at ingest. This catches the same document as
// DIFFERENT bytes (re-export/re-scan) once its text is known: claim the text
// hash via the UNIQUE column; a conflict means an earlier copy owns it, so move
// this arrival's provenance onto that copy and delete this one.
async function mergeIfDuplicateText(
  doc: DocumentRow,
  extracted: string | null,
  driver: Awaited<ReturnType<typeof getDriverForProvider>>,
): Promise<string | null> {
  const norm = extracted ? normalizeText(extracted) : "";
  if (norm.length < MIN_DEDUP_CHARS) return null;
  const textHash = createHash("sha256").update(norm).digest("hex");
  try {
    await db.update(documents).set({ textHash }).where(eq(documents.id, doc.id));
    return null; // uniquely ours
  } catch (e) {
    const code = (e as { code?: string }).code ?? (e as { cause?: { code?: string } }).cause?.code;
    if (code !== "23505") {
      console.warn(`[dedup] doc ${doc.id} text-hash non-fatal: ${e instanceof Error ? e.message : e}`);
      return null; // never block processing on a dedup hiccup
    }
    const [orig] = await db
      .select({ id: documents.id, publicId: documents.publicId })
      .from(documents)
      .where(and(eq(documents.textHash, textHash), ne(documents.id, doc.id)))
      .limit(1);
    if (!orig) return null;
    await db.update(ingestionEvents).set({ documentId: orig.id }).where(eq(ingestionEvents.documentId, doc.id));
    await db.delete(documents).where(eq(documents.id, doc.id));
    await driver.delete(doc.storageKey).catch(() => {});
    return orig.publicId;
  }
}

async function runPipeline(doc: DocumentRow): Promise<void> {
  const driver = await getDriverForProvider(doc.storageProvider);
  const [bytes, [event]] = await Promise.all([
    stage("load", () => driver.get(doc.storageKey)),
    db
      .select()
      .from(ingestionEvents)
      .where(eq(ingestionEvents.documentId, doc.id))
      .orderBy(desc(ingestionEvents.id))
      .limit(1),
  ]);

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
      senderEmail: event?.senderEmail,
    });
    if (outcome.kind === "text") {
      extracted = outcome.text;
      method = outcome.method;
    } else if (outcome.kind === "needs-vision") {
      if (bytes.length > MAX_VISION_BYTES) {
        noneReason = `too large for vision extraction (${bytes.length} bytes)`;
      } else {
        // Rasterize PDFs to page images so any vision model can OCR them; real
        // images pass through as a single data URL.
        const imageUrls =
          outcome.source === "pdf"
            ? await renderPdfPages(bytes, 6, event?.senderEmail)
            : [imageDataUrl(bytes, doc.mimeType ?? "image/png")];
        if (imageUrls.length === 0) {
          noneReason = "could not render any PDF pages for vision";
        } else {
          const { value, provider } = await withProvider("vision", (p) =>
            chatCompletion(p, visionMessages(imageUrls, VISION_INSTRUCTION)),
          );
          extracted = value.trim();
          method = "vision";
          visionProviderId = provider.id;
        }
      }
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

  // ---- content dedup: same document, different bytes ----
  const duplicateOf = await mergeIfDuplicateText(doc, extracted, driver);
  if (duplicateOf) throw new DuplicateDocumentError(duplicateOf);

  // ---- classify (chat provider; even extraction-less docs get suggestions
  // from filename/sender context — never reject) ----
  await stage("classify", async () => {
    // Hand-curated docs (manually edited or approved) keep their metadata: a
    // Reprocess/Retry re-extracts text + re-embeds but must never re-derive the
    // AI title / taxonomy / dates over the human's values.
    if (doc.curatedAt != null || doc.reviewedAt != null) return;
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
    const written = await db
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
      .where(and(eq(documents.id, doc.id), isNull(documents.curatedAt), isNull(documents.reviewedAt)))
      .returning({ id: documents.id });
    if (!written.length) return;
    await linkTaxonomy(doc.id, classification);

    // Give the stored file a human-readable name where the backend supports it
    // (Google Drive). Only when the AI produced a name — otherwise the file
    // keeps its yyyy/uuid key. Non-fatal: a rename hiccup never fails the doc.
    if (classification.document_name && driver.setDisplayName) {
      const ext = doc.storageKey.match(/\.[^./]+$/)?.[0] ?? "";
      const base = classification.document_name
        .replace(/[/\\\r\n\t]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);
      const displayName = `${classification.document_date ? `${classification.document_date} ` : ""}${base}${ext}`;
      await driver
        .setDisplayName(doc.storageKey, displayName)
        .catch((e) => console.warn(`[rename] doc ${doc.id} display-name failed: ${e instanceof Error ? e.message : e}`));
    }
  });

  // (thumbnails removed — the UI renders a colour-by-type file icon instead)
  // (embeddings run AFTER finalize — see embedDocument — so a slow or failed
  // embed can never trip the pipeline timeout and mark a classified doc failed.)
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
  // a human-curated doc is protected from rule-driven metadata changes on reprocess too
  const curated = claimed[0].curatedAt != null || claimed[0].reviewedAt != null;

  try {
    await withTimeout(runPipeline(claimed[0]), JOB_TIMEOUT_MS);
    await db
      .update(documents)
      .set({
        processingStatus: "ai_processed",
        aiProcessedAt: new Date(),
        processingError: null,
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
    // rules run AFTER AI (the design order: received → AI → rules → review),
    // but never on a curated doc — rules can overwrite the human's metadata
    if (!curated) await runRules(documentId);
    // embeddings are non-essential and can be slow — run them here, past the
    // finalize, so they can never fail an already-classified document
    await embedDocument(documentId);
    console.log(`[process] doc ${documentId}: ai_processed`);
  } catch (e) {
    if (e instanceof DuplicateDocumentError) {
      // already merged into the original and removed — the job is done
      console.log(`[dedup] doc ${documentId}: merged into ${e.originalPublicId} (same content), removed`);
      return;
    }
    const message = e instanceof Error ? e.message : String(e);
    // BullMQ v5: inside the processor attemptsMade counts PRIOR attempts
    // (0 on the first run) — verified empirically; the failed event sees it
    // post-increment. Final attempt: attemptsMade + 1 === opts.attempts.
    const isFinal = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    await db
      .update(documents)
      .set({
        processingStatus: isFinal ? "failed_ai" : "retrying",
        processingError: scrubError(message),
        updatedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
    // rules still apply on a final AI failure — hence "Failed + Rules applied"
    if (isFinal && !curated) await runRules(documentId);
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

// embeddings are non-fatal and run AFTER the doc is finalized, outside the
// pipeline timeout, with their own cap — a slow/failed embed must never mark an
// already-classified document failed. The re-embed job backfills any misses.
async function embedDocument(documentId: number): Promise<void> {
  try {
    const [row] = await db
      .select({ text: documents.extractedText })
      .from(documents)
      .where(eq(documents.id, documentId))
      .limit(1);
    if (!row?.text) return;
    const active = await getActiveEmbeddingsProvider();
    if (!active) return;
    const vector = await withTimeout(createEmbedding(active, row.text), 60_000);
    await db
      .update(documents)
      .set({
        embedding: vector,
        embeddingModel: active.embeddingModel ?? active.model,
        embeddedAt: new Date(),
      })
      .where(eq(documents.id, documentId));
  } catch (e) {
    console.warn(`[embed] doc ${documentId} non-fatal: ${e instanceof Error ? e.message : e}`);
  }
}
