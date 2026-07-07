import { and, inArray, isNull } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";

// the single approval gate: sets reviewed_at, moving Inbox -> library.
// Humans (or their API agents) only — the AI never calls this.
export async function POST(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const body = await request.json().catch(() => null);
  const publicIds: string[] = Array.isArray(body?.publicIds)
    ? body.publicIds.filter((x: unknown) => typeof x === "string")
    : [];
  if (publicIds.length === 0) {
    return Response.json({ error: "publicIds is required." }, { status: 400 });
  }
  const updated = await db
    .update(documents)
    .set({
      reviewedAt: new Date(),
      reviewedBy: principal.kind === "user" ? principal.user.id : null,
      // approving curates the doc: a later Reprocess won't re-derive AI metadata
      curatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(inArray(documents.publicId, publicIds), isNull(documents.reviewedAt)))
    .returning({ publicId: documents.publicId });
  return Response.json({ approved: updated.length });
}
