// Phase 7 smoke: the full pipeline — extract -> classify -> taxonomy ->
// thumbnail -> embed -> finalize, plus honest failure and non-fatal embed.
// Usage: DATABASE_URL=... REDIS_URL=... APP_ENCRYPTION_KEY=... \
//        APP_SESSION_SECRET=... STORAGE_LOCAL_PATH=... npx tsx scripts/pipeline-smoke.ts
import type { Job } from "bullmq";
import { eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { aiProviders, documents, documentTags, documentTypeLinks, documentTypes, tags } from "../lib/db/schema";
import { ingestFile } from "../lib/ingest";
import { LocalDriver } from "../lib/storage/local";
import { processDocument, type ProcessJobData } from "../worker/processors/process-document";
import { startFakeOpenAi } from "./fake-openai";

const PORT = 4599;
const fakeJob = (documentId: number, attemptsMade = 0) =>
  ({ data: { documentId }, attemptsMade, opts: { attempts: 3 } }) as Job<ProcessJobData>;

function buildPdf(text: string): Buffer {
  const content = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(Buffer.byteLength(body));
    body += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) body += `${String(off).padStart(10, "0")} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return Buffer.from(body, "latin1");
}

async function getDoc(id: number) {
  const [d] = await db.select().from(documents).where(eq(documents.id, id));
  return d;
}

async function main() {
  const { server } = await startFakeOpenAi(PORT);
  const cleanupHashes = ["%pipeline-smoke%"];
  await db.execute(sql`DELETE FROM documents WHERE original_filename LIKE 'pipeline-smoke%'`);
  await db.delete(aiProviders).where(inArray(aiProviders.name, ["pipe-ai", "pipe-embed"]));
  void cleanupHashes;

  const key = encryptSecret("sk-fake");
  await db.insert(aiProviders).values({
    name: "pipe-ai", baseUrl: `http://127.0.0.1:${PORT}/v1`, model: "fake-1",
    apiKeyEncrypted: key, supportsChat: true, supportsVision: true, priority: 10, rpm: 1000,
  });
  const [embedProvider] = await db.insert(aiProviders).values({
    name: "pipe-embed", baseUrl: `http://127.0.0.1:${PORT}/v1`, model: "fake-1",
    apiKeyEncrypted: key, supportsEmbeddings: true, embeddingModel: "fake-embed",
    embeddingDimension: 1536, priority: 20, rpm: 1000, isActiveEmbeddings: true,
  }).returning();
  await db.insert(documentTypes).values({ name: "Receipt" }).onConflictDoNothing();

  // 1. text PDF end-to-end
  const pdfIngest = await ingestFile({
    bytes: buildPdf("RECEIPT Woolworths Metro TOTAL 148.20 AUD"),
    filename: "pipeline-smoke-receipt.pdf",
    mimeType: "application/pdf",
    channel: "web",
  });
  if (pdfIngest.kind !== "created") throw new Error(`pdf ingest: ${JSON.stringify(pdfIngest)}`);
  await processDocument(fakeJob(pdfIngest.documentId));
  const pdfDoc = await getDoc(pdfIngest.documentId);
  if (pdfDoc.processingStatus !== "ai_processed") throw new Error(`pdf status ${pdfDoc.processingStatus}: ${pdfDoc.processingError}`);
  if (pdfDoc.extractionMethod !== "pdf-text") throw new Error(`pdf method ${pdfDoc.extractionMethod}`);
  if (pdfDoc.name !== "Woolworths grocery receipt") throw new Error(`pdf name ${pdfDoc.name}`);
  if (pdfDoc.amount !== "148.20" || pdfDoc.currency !== "AUD") throw new Error("pdf amount/currency wrong");
  if (pdfDoc.documentDate !== "2026-06-28") throw new Error(`pdf date ${pdfDoc.documentDate}`);
  if (pdfDoc.aiConfidence !== 88 || !pdfDoc.aiProviderId) throw new Error("pdf confidence/provider missing");
  if (!pdfDoc.embeddingModel || pdfDoc.embeddingModel !== "fake-embed") throw new Error("pdf embedding missing");
  const tagCount = await db.select().from(documentTags).where(eq(documentTags.documentId, pdfDoc.id));
  if (tagCount.length !== 2) throw new Error(`pdf tags ${tagCount.length}`);
  const typeLinks = await db.select().from(documentTypeLinks).where(eq(documentTypeLinks.documentId, pdfDoc.id));
  if (typeLinks.length !== 1) throw new Error("pdf type not linked to existing Receipt");
  if (!pdfDoc.thumbnailKey?.startsWith("thumb/")) throw new Error(`pdf thumb ${pdfDoc.thumbnailKey}`);
  const thumbBytes = await new LocalDriver().get(pdfDoc.thumbnailKey);
  const meta = await sharp(thumbBytes).metadata();
  if (meta.format !== "webp") throw new Error("pdf thumbnail is not webp");
  console.log("pdf pipeline: ok (extract/classify/taxonomy/thumb/embed/finalize)");

  // 2. image -> vision path
  const png = await sharp({ create: { width: 900, height: 700, channels: 3, background: { r: 200, g: 200, b: 200 } } }).png().toBuffer();
  const imgIngest = await ingestFile({
    bytes: png, filename: "pipeline-smoke-photo.png", mimeType: "image/png", channel: "web",
  });
  if (imgIngest.kind !== "created") throw new Error("img ingest failed");
  await processDocument(fakeJob(imgIngest.documentId));
  const imgDoc = await getDoc(imgIngest.documentId);
  if (imgDoc.processingStatus !== "ai_processed") throw new Error(`img status ${imgDoc.processingStatus}: ${imgDoc.processingError}`);
  if (imgDoc.extractionMethod !== "vision" || !imgDoc.aiVisionProviderId) throw new Error("img vision provenance missing");
  if (!imgDoc.extractedText?.startsWith("FAKE-OCR")) throw new Error(`img text ${imgDoc.extractedText?.slice(0, 40)}`);
  if (!imgDoc.thumbnailKey) throw new Error("img thumbnail missing");
  console.log("image pipeline: ok (vision extract + provenance + thumb)");

  // 3. honest failure: no chat provider -> retrying with stage-prefixed error
  await db.update(aiProviders).set({ enabled: false }).where(eq(aiProviders.name, "pipe-ai"));
  const failIngest = await ingestFile({
    bytes: Buffer.from("pipeline-smoke plain text note for failure case"),
    filename: "pipeline-smoke-fail.txt", channel: "web",
  });
  if (failIngest.kind !== "created") throw new Error("fail ingest failed");
  let threw = false;
  try {
    await processDocument(fakeJob(failIngest.documentId, 0));
  } catch {
    threw = true;
  }
  const failDoc = await getDoc(failIngest.documentId);
  if (!threw || failDoc.processingStatus !== "retrying" || !failDoc.processingError?.startsWith("classify:")) {
    throw new Error(`failure case: ${failDoc.processingStatus} / ${failDoc.processingError}`);
  }
  console.log(`honest failure: ok (retrying, "${failDoc.processingError?.slice(0, 60)}...")`);

  // 4. embed failure is non-fatal
  await db.update(aiProviders).set({ enabled: true }).where(eq(aiProviders.name, "pipe-ai"));
  await db.update(aiProviders).set({ baseUrl: `http://127.0.0.1:${PORT}/fail/v1` }).where(eq(aiProviders.id, embedProvider.id));
  const nfIngest = await ingestFile({
    bytes: Buffer.from("pipeline-smoke insurance policy text, renews 2027-01-15, plenty of content here"),
    filename: "pipeline-smoke-nonfatal.txt", channel: "web",
  });
  if (nfIngest.kind !== "created") throw new Error("nf ingest failed");
  await processDocument(fakeJob(nfIngest.documentId));
  const nfDoc = await getDoc(nfIngest.documentId);
  if (nfDoc.processingStatus !== "ai_processed") throw new Error(`nf status ${nfDoc.processingStatus}: ${nfDoc.processingError}`);
  if (nfDoc.embeddedAt !== null) throw new Error("embed should have failed");
  console.log("embed failure: ok (non-fatal, document still ai_processed)");

  // cleanup
  await db.execute(sql`DELETE FROM documents WHERE original_filename LIKE 'pipeline-smoke%'`);
  await db.delete(aiProviders).where(inArray(aiProviders.name, ["pipe-ai", "pipe-embed"]));
  await db.execute(sql`DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM document_tags)`);
  server.close();
  console.log("pipeline smoke passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
