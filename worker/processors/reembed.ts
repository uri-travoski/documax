import { and, isNotNull, ne, or, isNull, eq } from "drizzle-orm";
import { createEmbedding } from "../../lib/ai/client";
import { getActiveEmbeddingsProvider } from "../../lib/ai/providers";
import { db } from "../../lib/db";
import { documents } from "../../lib/db/schema";
import { mergeSection } from "../../lib/settings";

export type ReembedOutcome = {
  scanned: number;
  embedded: number;
  failed: number;
  firstError: string | null;
  finishedAt: string;
  model: string | null;
};

// backfills embeddings for documents whose vector is missing or was made by
// a different model; runs after the active embeddings provider/model changes.
// Outcome is recorded in the `reembed` settings section for Settings → AI.
export async function reembedAll(): Promise<ReembedOutcome> {
  const active = await getActiveEmbeddingsProvider();
  const finished = () => new Date().toISOString();
  if (!active) {
    const outcome: ReembedOutcome = {
      scanned: 0, embedded: 0, failed: 0,
      firstError: "No active embeddings provider", finishedAt: finished(), model: null,
    };
    await mergeSection("reembed", outcome);
    return outcome;
  }
  const model = active.embeddingModel ?? active.model;

  const targets = await db
    .select({ id: documents.id, text: documents.extractedText })
    .from(documents)
    .where(
      and(
        isNotNull(documents.extractedText),
        or(isNull(documents.embeddingModel), ne(documents.embeddingModel, model)),
      ),
    );

  let embedded = 0;
  let failed = 0;
  let firstError: string | null = null;
  for (const target of targets) {
    try {
      const vector = await createEmbedding(active, target.text ?? "");
      await db
        .update(documents)
        .set({ embedding: vector, embeddingModel: model, embeddedAt: new Date() })
        .where(eq(documents.id, target.id));
      embedded++;
    } catch (e) {
      failed++;
      firstError ??= e instanceof Error ? e.message : String(e);
      console.error(`[reembed] doc ${target.id} failed: ${firstError}`);
    }
  }

  const outcome: ReembedOutcome = {
    scanned: targets.length, embedded, failed, firstError, finishedAt: finished(), model,
  };
  await mergeSection("reembed", outcome);
  console.log(`[reembed] scanned ${targets.length}, embedded ${embedded}, failed ${failed}`);
  return outcome;
}
