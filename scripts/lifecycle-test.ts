// Phase 12 lifecycle harness. Seeds one document per transition, runs the
// sweep, asserts, runs again for the "expire now, archive later" step, and
// cleans up. Saves/restores the general settings row. NOTE: the processor is
// table-wide, so real qualifying rows will also transition (same as the
// daily job, just early).
// Usage: DATABASE_URL=... APP_ENCRYPTION_KEY=... npx tsx scripts/lifecycle-test.ts
import { eq, like } from "drizzle-orm";
import { db } from "../lib/db";
import { documents, documentTypeLinks, documentTypes, settings } from "../lib/db/schema";
import { getSection, mergeSection } from "../lib/settings";
import { runLifecycleOnce } from "../worker/processors/lifecycle";

const ymd = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

async function statusOf(hash: string): Promise<string> {
  const [row] = await db.select({ s: documents.lifecycleStatus }).from(documents).where(eq(documents.fileHash, hash));
  return row.s;
}

async function main() {
  const prior = await getSection("general");
  await db.delete(documents).where(like(documents.fileHash, "lifecycle-test%"));

  try {
    await mergeSection("general", { archiveExpired: true, archiveReceiptsOlderThanYears: 2 });

    const base = {
      sizeBytes: 10, storageProvider: "local", processingStatus: "ai_processed" as const,
      reviewedAt: new Date(),
    };
    const [expiresNow] = await db.insert(documents).values({
      ...base, fileHash: "lifecycle-test-expire", originalFilename: "rego.pdf",
      storageKey: "x/lc-1", expiryDate: ymd(-1),
    }).returning();
    await db.insert(documents).values({
      ...base, fileHash: "lifecycle-test-prior", originalFilename: "old-policy.pdf",
      storageKey: "x/lc-2", lifecycleStatus: "expired",
    });
    const [receipt] = await db.insert(documents).values({
      ...base, fileHash: "lifecycle-test-receipt", originalFilename: "receipt-2023.pdf",
      storageKey: "x/lc-3", documentDate: ymd(-3 * 365),
    }).returning();
    const [freshReceipt] = await db.insert(documents).values({
      ...base, fileHash: "lifecycle-test-receipt-fresh", originalFilename: "receipt-2026.pdf",
      storageKey: "x/lc-4", documentDate: ymd(-30),
    }).returning();
    await db.insert(documentTypes).values({ name: "Receipt" }).onConflictDoNothing();
    const [{ id: receiptTypeId }] = await db.select({ id: documentTypes.id }).from(documentTypes).where(eq(documentTypes.name, "Receipt"));
    await db.insert(documentTypeLinks).values([
      { documentId: receipt.id, typeId: receiptTypeId },
      { documentId: freshReceipt.id, typeId: receiptTypeId },
    ]);
    void expiresNow;

    const first = await runLifecycleOnce();
    console.log(`run 1: ${JSON.stringify(first)}`);
    if ((await statusOf("lifecycle-test-expire")) !== "expired") throw new Error("past-expiry doc should be expired (pass 3)");
    if ((await statusOf("lifecycle-test-prior")) !== "archived") throw new Error("prior-expired doc should be archived (pass 1)");
    if ((await statusOf("lifecycle-test-receipt")) !== "archived") throw new Error("3-year receipt should be archived (pass 2)");
    if ((await statusOf("lifecycle-test-receipt-fresh")) !== "current") throw new Error("fresh receipt must stay current");
    console.log("run 1 ok: expire-now (not archived same run), archive-prior, archive-old-receipt, fresh receipt untouched");

    const second = await runLifecycleOnce();
    console.log(`run 2: ${JSON.stringify(second)}`);
    if ((await statusOf("lifecycle-test-expire")) !== "archived") {
      throw new Error("expired doc should be archived on the NEXT run (expire now, archive later)");
    }
    console.log("run 2 ok: yesterday's expiry swept to archived");
    console.log("lifecycle harness passed");
  } finally {
    await db.delete(documents).where(like(documents.fileHash, "lifecycle-test%"));
    await db.delete(settings).where(eq(settings.section, "general"));
    if (Object.keys(prior).length) await mergeSection("general", prior);
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
