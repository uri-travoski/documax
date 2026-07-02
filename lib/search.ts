// Next-side search: keyword FTS always; semantic hybrid when an embeddings
// provider is active. Snippets come back as safe text segments (sentinel
// markers parsed server-side), never raw HTML.
import { desc, eq, sql } from "drizzle-orm";
import { createEmbedding } from "@/lib/ai/client";
import { getActiveEmbeddingsProvider } from "@/lib/ai/providers";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { getDriverForProvider } from "@/lib/storage";

export type SnippetSegment = { text: string; mark: boolean };
export type SearchResult = {
  publicId: string;
  title: string;
  ext: string | null;
  thumbUrl: string | null;
  reviewed: boolean;
  snippet: SnippetSegment[] | null;
};

const START = "[[[";
const STOP = "]]]";
const LIMIT = 10;

function parseSnippet(headline: string): SnippetSegment[] {
  const segments: SnippetSegment[] = [];
  let rest = headline;
  for (;;) {
    const a = rest.indexOf(START);
    if (a < 0) break;
    const b = rest.indexOf(STOP, a);
    if (b < 0) break;
    if (a > 0) segments.push({ text: rest.slice(0, a), mark: false });
    segments.push({ text: rest.slice(a + START.length, b), mark: true });
    rest = rest.slice(b + STOP.length);
  }
  if (rest) segments.push({ text: rest, mark: false });
  return segments;
}

type RawHit = {
  id: number;
  public_id: string;
  name: string | null;
  original_filename: string;
  source_ext: string | null;
  thumbnail_key: string | null;
  storage_provider: string;
  reviewed: boolean;
  headline: string | null;
  score: number;
};

async function withThumbs(hits: RawHit[]): Promise<SearchResult[]> {
  return Promise.all(
    hits.map(async (h) => {
      let thumbUrl: string | null = null;
      if (h.thumbnail_key) {
        try {
          const driver = await getDriverForProvider(h.storage_provider);
          thumbUrl = await driver.getSignedUrl(h.thumbnail_key, { ttlSeconds: 600, mime: "image/webp" });
        } catch {
          thumbUrl = null;
        }
      }
      return {
        publicId: h.public_id,
        title: h.name ?? h.original_filename,
        ext: h.source_ext,
        thumbUrl,
        reviewed: h.reviewed,
        snippet: h.headline ? parseSnippet(h.headline) : null,
      };
    }),
  );
}

export async function searchDocuments(q: string): Promise<{ results: SearchResult[]; semantic: boolean }> {
  const query = q.trim();
  if (!query) return { results: await recentDocuments(), semantic: false };

  const fts = (
    await db.execute(sql`
      SELECT id, public_id, name, original_filename, source_ext, thumbnail_key, storage_provider,
        reviewed_at IS NOT NULL AS reviewed,
        ts_headline('english', left(extracted_text, 4000), websearch_to_tsquery('english', ${query}),
          ${sql.raw(`'StartSel="${START}", StopSel="${STOP}", MaxWords=18, MinWords=8'`)}) AS headline,
        ts_rank(extracted_text_tsv, websearch_to_tsquery('english', ${query}))::float AS score
      FROM documents
      WHERE extracted_text_tsv @@ websearch_to_tsquery('english', ${query})
      ORDER BY score DESC
      LIMIT ${LIMIT}
    `)
  ).rows as unknown as RawHit[];

  const titles = (
    await db.execute(sql`
      SELECT id, public_id, name, original_filename, source_ext, thumbnail_key, storage_provider,
        reviewed_at IS NOT NULL AS reviewed, NULL AS headline, 0.05::float AS score
      FROM documents
      WHERE name ILIKE ${"%" + query + "%"} OR original_filename ILIKE ${"%" + query + "%"}
      LIMIT 5
    `)
  ).rows as unknown as RawHit[];

  let semantic = false;
  let vecHits: RawHit[] = [];
  const active = await getActiveEmbeddingsProvider();
  if (active) {
    try {
      const vector = await createEmbedding(active, query);
      const vec = JSON.stringify(vector);
      vecHits = (
        await db.execute(sql`
          SELECT id, public_id, name, original_filename, source_ext, thumbnail_key, storage_provider,
            reviewed_at IS NOT NULL AS reviewed, NULL AS headline,
            (1 - (embedding <=> ${vec}::vector))::float * 0.5 AS score
          FROM documents
          WHERE embedding IS NOT NULL
          ORDER BY embedding <=> ${vec}::vector
          LIMIT ${LIMIT}
        `)
      ).rows as unknown as RawHit[];
      semantic = true;
    } catch (e) {
      console.warn(`[search] semantic degraded to FTS: ${e instanceof Error ? e.message : e}`);
    }
  }

  // hybrid merge: normalize FTS scores, keep the best score per document
  const maxFts = Math.max(...fts.map((h) => h.score), 0.0001);
  const byId = new Map<number, RawHit>();
  for (const h of fts) byId.set(h.id, { ...h, score: (h.score / maxFts) * 0.6 });
  for (const h of [...titles, ...vecHits]) {
    const prev = byId.get(h.id);
    if (!prev) byId.set(h.id, h);
    else {
      prev.score += h.score;
      prev.headline ??= h.headline;
    }
  }
  const merged = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, LIMIT);
  return { results: await withThumbs(merged), semantic };
}

export async function recentDocuments(limit = 8): Promise<SearchResult[]> {
  const rows = await db
    .select({
      id: documents.id,
      public_id: documents.publicId,
      name: documents.name,
      original_filename: documents.originalFilename,
      source_ext: documents.sourceExt,
      thumbnail_key: documents.thumbnailKey,
      storage_provider: documents.storageProvider,
      reviewed: sql<boolean>`reviewed_at IS NOT NULL`,
    })
    .from(documents)
    .orderBy(desc(documents.createdAt))
    .limit(limit);
  return withThumbs(rows.map((r) => ({ ...r, headline: null, score: 0 })));
}

// nearest neighbours by the document's own stored vector — no provider call
export async function findSimilar(publicId: string, limit = 5): Promise<SearchResult[]> {
  const [self] = await db
    .select({ id: documents.id })
    .from(documents)
    .where(eq(documents.publicId, publicId))
    .limit(1);
  if (!self) return [];
  const hits = (
    await db.execute(sql`
      SELECT d2.id, d2.public_id, d2.name, d2.original_filename, d2.source_ext,
        d2.thumbnail_key, d2.storage_provider, d2.reviewed_at IS NOT NULL AS reviewed,
        NULL AS headline, 0::float AS score
      FROM documents d1
      JOIN documents d2 ON d2.id <> d1.id AND d2.embedding IS NOT NULL
      WHERE d1.id = ${self.id} AND d1.embedding IS NOT NULL
      ORDER BY d2.embedding <=> d1.embedding
      LIMIT ${limit}
    `)
  ).rows as unknown as RawHit[];
  return withThumbs(hits);
}
