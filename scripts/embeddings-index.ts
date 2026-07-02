// Creates the HNSW index on demand — intentionally OUT of the migration
// journal; run once embeddings are enabled (docs/gotchas.md).
// Usage: DATABASE_URL=... npx tsx scripts/embeddings-index.ts
import { sql } from "drizzle-orm";
import { db } from "../lib/db";

async function main() {
  await db.execute(
    sql.raw(
      "CREATE INDEX IF NOT EXISTS documents_embedding_hnsw ON documents USING hnsw (embedding vector_cosine_ops)",
    ),
  );
  console.log("HNSW index ensured (documents_embedding_hnsw)");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
