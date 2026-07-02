import { eq } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { rules } from "@/lib/db/schema";

// set sort_order to match the given publicId order (rules run top-to-bottom)
export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const ids: string[] = Array.isArray(b?.publicIds) ? b.publicIds.filter((x: unknown) => typeof x === "string") : [];
  if (ids.length === 0) return Response.json({ error: "publicIds is required." }, { status: 400 });
  await db.transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) {
      await tx.update(rules).set({ sortOrder: i, updatedAt: new Date() }).where(eq(rules.publicId, ids[i]));
    }
  });
  return Response.json({ ok: true });
}
