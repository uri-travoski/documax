// Phase 6 smoke: failover order, classification end-to-end, embeddings
// activation swap, re-embed backfill, RPM gate.
// Usage: DATABASE_URL=... REDIS_URL=... APP_ENCRYPTION_KEY=... npx tsx scripts/ai-smoke.ts
import { eq, inArray, sql } from "drizzle-orm";
import { chatCompletion, createEmbedding } from "../lib/ai/client";
import { classifyDocument } from "../lib/ai/classify";
import {
  activateEmbeddingsProvider,
  getActiveEmbeddingsProvider,
  withProvider,
} from "../lib/ai/providers";
import { acquireRpm } from "../lib/ai/ratelimit";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { aiProviders, documents } from "../lib/db/schema";
import { getSection } from "../lib/settings";
import { reembedAll } from "../worker/processors/reembed";
import { startFakeOpenAi } from "./fake-openai";

const PORT = 4599;

async function main() {
  const { server, stats } = await startFakeOpenAi(PORT);
  await db.delete(aiProviders).where(inArray(aiProviders.name, ["smoke-flaky", "smoke-good", "smoke-alt"]));

  const key = encryptSecret("sk-fake");
  const [flaky] = await db.insert(aiProviders).values({
    name: "smoke-flaky", baseUrl: `http://127.0.0.1:${PORT}/fail/v1`, model: "fake-1",
    apiKeyEncrypted: key, supportsChat: true, priority: 10, rpm: 1000,
  }).returning();
  const [good] = await db.insert(aiProviders).values({
    name: "smoke-good", baseUrl: `http://127.0.0.1:${PORT}/v1`, model: "fake-1",
    apiKeyEncrypted: key, supportsChat: true, supportsEmbeddings: true,
    embeddingModel: "fake-embed", embeddingDimension: 1536, priority: 20, rpm: 1000,
  }).returning();
  const [alt] = await db.insert(aiProviders).values({
    name: "smoke-alt", baseUrl: `http://127.0.0.1:${PORT}/v1`, model: "fake-1",
    apiKeyEncrypted: key, supportsEmbeddings: true, embeddingModel: "fake-embed-2",
    embeddingDimension: 1536, priority: 30, rpm: 1000,
  }).returning();

  // 1. failover: flaky (priority 10) fails twice, good (20) serves
  const { provider } = await withProvider("chat", (p) =>
    chatCompletion(p, [{ role: "user", content: "hi" }]),
  );
  if (provider.name !== "smoke-good") throw new Error(`failover picked ${provider.name}`);
  if ((stats["/fail/v1/chat/completions"] ?? 0) !== 2) {
    throw new Error(`expected 2 attempts on flaky, saw ${stats["/fail/v1/chat/completions"]}`);
  }
  console.log("failover: ok (2 attempts on priority-10, then priority-20 served)");

  // 2. classification end-to-end
  const { classification, provider: clsProvider } = await classifyDocument({
    text: "WOOLWORTHS Metro\nTOTAL $148.20 AUD\n28/06/2026",
    filename: "receipt.jpg",
    timezone: "Australia/Perth",
  });
  if (
    classification.document_type !== "Receipt" ||
    classification.amount !== "148.20" ||
    classification.currency !== "AUD" ||
    classification.confidence !== 88 ||
    classification.tags.join(",") !== "groceries,woolworths"
  ) {
    throw new Error(`classification mismatch: ${JSON.stringify(classification)}`);
  }
  console.log(`classify: ok (via ${clsProvider.name}, confidence ${classification.confidence})`);

  // 3. embeddings activation swap
  await activateEmbeddingsProvider(good.id);
  await activateEmbeddingsProvider(alt.id);
  const active = await getActiveEmbeddingsProvider();
  const actives = await db.select().from(aiProviders).where(eq(aiProviders.isActiveEmbeddings, true));
  if (actives.length !== 1 || active?.id !== alt.id) {
    throw new Error(`activation swap failed: ${actives.length} active, id ${active?.id}`);
  }
  console.log("embeddings activation swap: ok (exactly one active, previous cleared)");

  // 4. re-embed backfill
  await db.delete(documents).where(eq(documents.fileHash, "ai-smoke-doc"));
  const [doc] = await db.insert(documents).values({
    fileHash: "ai-smoke-doc", originalFilename: "note.txt", sizeBytes: 10,
    storageProvider: "local", storageKey: "2026/ai-smoke.txt",
    extractedText: "insurance policy renewal is due 2027-01-15",
  }).returning();
  const outcome = await reembedAll();
  const [embedded] = await db
    .select({ model: documents.embeddingModel, has: sql<boolean>`embedding IS NOT NULL` })
    .from(documents).where(eq(documents.id, doc.id));
  if (!embedded.has || embedded.model !== "fake-embed-2" || outcome.failed !== 0) {
    throw new Error(`reembed failed: ${JSON.stringify({ embedded, outcome })}`);
  }
  const recorded = await getSection<{ embedded?: number }>("reembed");
  if (typeof recorded.embedded !== "number") throw new Error("reembed outcome not recorded in settings");
  console.log(`reembed: ok (${outcome.embedded}/${outcome.scanned} embedded, outcome recorded)`);

  // 5. direct embedding call respects pinned dimension request
  const vector = await createEmbedding(alt, "test");
  if (vector.length !== 1536) throw new Error(`embedding length ${vector.length}`);
  console.log("embedding call: ok (1536 dims)");

  // 6. RPM gate: limit 2/min, third acquire times out fast
  const tight = { id: 999_999, name: "tight", rpm: 2 };
  await acquireRpm(tight);
  await acquireRpm(tight);
  let gated = false;
  const t0 = Date.now();
  try {
    await acquireRpm(tight, { maxWaitMs: 1200 });
  } catch (e) {
    gated = /Rate limit/.test(String(e));
  }
  if (!gated) throw new Error("third call was not rate-limited");
  console.log(`rpm gate: ok (third call blocked after ${Date.now() - t0}ms wait)`);

  // cleanup
  await db.delete(documents).where(eq(documents.id, doc.id));
  await db.delete(aiProviders).where(inArray(aiProviders.id, [flaky.id, good.id, alt.id]));
  server.close();
  console.log("ai smoke passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
