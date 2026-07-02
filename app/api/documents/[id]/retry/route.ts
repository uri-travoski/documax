import { eq, inArray, and } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { requeueProcessDocument } from "@/lib/queue";

type Params = { params: Promise<{ id: string }> };

// manual retry from the pipeline timeline, failed documents only
export async function POST(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { id } = await params;
  const updated = await db
    .update(documents)
    .set({ processingStatus: "retrying", updatedAt: new Date() })
    .where(
      and(
        eq(documents.publicId, id),
        inArray(documents.processingStatus, ["failed_ai", "failed_ingestion"]),
      ),
    )
    .returning({ id: documents.id });
  if (updated.length === 0) {
    return Response.json({ error: "Document is not in a failed state." }, { status: 409 });
  }
  await requeueProcessDocument(updated[0].id);
  return Response.json({ ok: true });
}
