// Phase 1 smoke: schema + constraints behave per DESIGN.md.
// Usage: DATABASE_URL=... npx tsx scripts/db-smoke.ts   (tsx does not load .env)
import { sql } from "drizzle-orm";
import { db } from "../lib/db";
import { aiProviders, documents } from "../lib/db/schema";

async function main() {
  const [{ extversion }] = (
    await db.execute(sql`SELECT extversion FROM pg_extension WHERE extname='vector'`)
  ).rows as [{ extversion: string }];
  console.log(`pgvector ${extversion}`);

  const [doc] = await db
    .insert(documents)
    .values({
      fileHash: "smoke-hash-1",
      originalFilename: "smoke.pdf",
      sizeBytes: 123,
      storageProvider: "local",
      storageKey: "2026/smoke.pdf",
      extractedText: "passport renewal for maya",
    })
    .returning();
  if (!doc.publicId) throw new Error("public_id not generated");
  console.log(`document inserted, public_id ${doc.publicId}`);

  const fts = await db.execute(
    sql`SELECT id FROM documents WHERE extracted_text_tsv @@ websearch_to_tsquery('english','passport')`,
  );
  if (fts.rows.length !== 1) throw new Error("generated tsvector did not match FTS query");
  console.log("generated tsvector + FTS query ok");

  let dedupOk = false;
  try {
    await db.insert(documents).values({
      fileHash: "smoke-hash-1",
      originalFilename: "dup.pdf",
      sizeBytes: 1,
      storageProvider: "local",
      storageKey: "2026/dup.pdf",
    });
  } catch (e: unknown) {
    const code =
      (e as { code?: string }).code ??
      ((e as { cause?: { code?: string } }).cause?.code as string | undefined);
    dedupOk = code === "23505";
  }
  if (!dedupOk) throw new Error("file_hash dedup constraint missing");
  console.log("file_hash unique constraint ok");

  await db.insert(aiProviders).values([
    { name: "a", baseUrl: "https://x", model: "m", apiKeyEncrypted: "enc", isActiveEmbeddings: true },
    { name: "b", baseUrl: "https://y", model: "m", apiKeyEncrypted: "enc" },
  ]);
  let singleActiveOk = false;
  try {
    await db.execute(
      sql`UPDATE ai_providers SET is_active_embeddings = true WHERE name = 'b'`,
    );
  } catch (e: unknown) {
    const code =
      (e as { code?: string }).code ??
      ((e as { cause?: { code?: string } }).cause?.code as string | undefined);
    singleActiveOk = code === "23505";
  }
  if (!singleActiveOk) throw new Error("single-active-embeddings partial unique index missing");
  console.log("single active embeddings provider enforced ok");

  await db.execute(sql`DELETE FROM ai_providers`);
  await db.execute(sql`DELETE FROM documents`);
  console.log("smoke passed, cleaned up");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
