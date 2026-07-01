// Worker-shared module: relative imports only (no @/ alias — the worker
// compiles lib/** as CommonJS without Next's path mapping).
import { eq, sql } from "drizzle-orm";
import { db } from "./db";
import { settings } from "./db/schema";

export async function getSection<T extends object>(section: string): Promise<Partial<T>> {
  const rows = await db.select().from(settings).where(eq(settings.section, section)).limit(1);
  return (rows[0]?.data as Partial<T>) ?? {};
}

// writes MERGE the section — a wholesale replace silently drops sibling keys
// (docs/gotchas.md: the email row holds both imap and smtp)
export async function mergeSection<T extends object>(
  section: string,
  patch: Partial<T>,
): Promise<void> {
  const existing = await getSection<T>(section);
  const data = { ...existing, ...patch };
  await db
    .insert(settings)
    .values({ section, data })
    .onConflictDoUpdate({
      target: settings.section,
      set: { data, updatedAt: sql`now()` },
    });
}
