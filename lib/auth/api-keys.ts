import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

// plaintext is returned exactly once, at creation
export async function createApiKey(name: string, createdBy: number) {
  const key = `dmx_${randomBytes(32).toString("base64url")}`;
  const [row] = await db
    .insert(apiKeys)
    .values({ name, keyHash: hashKey(key), createdBy })
    .returning();
  return { key, publicId: row.publicId, name: row.name };
}

export async function verifyApiKey(key: string) {
  const rows = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.keyHash, hashKey(key)))
    .limit(1);
  const row = rows[0];
  if (!row || !row.enabled) return null;
  await db
    .update(apiKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(apiKeys.id, row.id));
  return row;
}
