import { eq, inArray, and } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { noteFailure, rateLimitStatus } from "@/lib/auth/ratelimit";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { requeueProcessDocument } from "@/lib/queue";

type Params = { params: Promise<{ id: string }> };

// manual retry from the pipeline timeline, failed documents only
export async function POST(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const who = principal.kind === "user" ? `u${principal.user.id}` : `k${principal.apiKeyId}`;
  if ((await rateLimitStatus(`retry:${who}`, 30, 60)) > 0) {
    return Response.json({ error: "Too many retry requests. Please slow down." }, { status: 429 });
  }
  await noteFailure(`retry:${who}`, 60);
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
