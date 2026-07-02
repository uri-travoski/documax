// Weekly prune: classification creates tags freely (create-or-match), so
// tags referenced by no document accumulate. Idempotent.
import { sql } from "drizzle-orm";
import { db } from "../../lib/db";

export async function runTagCleanupOnce(): Promise<number> {
  const res = await db.execute(
    sql`DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM document_tags) RETURNING id`,
  );
  console.log(`[tag-cleanup] removed ${res.rows.length} unused tag(s)`);
  return res.rows.length;
}
