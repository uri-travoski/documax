import { inArray } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { getDriverForProvider } from "@/lib/storage";

// hard delete of one or many documents (admin-only, per the design).
// Storage objects are removed best-effort before the rows.
export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const body = await request.json().catch(() => null);
  const publicIds: string[] = Array.isArray(body?.publicIds)
    ? body.publicIds.filter((x: unknown) => typeof x === "string")
    : [];
  if (publicIds.length === 0) {
    return Response.json({ error: "publicIds is required." }, { status: 400 });
  }
  const rows = await db
    .select({
      publicId: documents.publicId,
      storageProvider: documents.storageProvider,
      storageKey: documents.storageKey,
    })
    .from(documents)
    .where(inArray(documents.publicId, publicIds));

  for (const r of rows) {
    try {
      const driver = await getDriverForProvider(r.storageProvider);
      await driver.delete(r.storageKey);
    } catch (e) {
      console.warn(`[delete] storage cleanup failed for ${r.publicId}: ${e instanceof Error ? e.message : e}`);
    }
  }
  await db.delete(documents).where(inArray(documents.publicId, publicIds));
  return Response.json({ deleted: rows.length });
}
