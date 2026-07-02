import { inArray } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { documents } from "@/lib/db/schema";
import { requeueProcessDocument } from "@/lib/queue";

// re-run the pipeline on one or many documents, regardless of current status
// (unlike retry, which is failed-only). The worker's guarded claim + jobId
// collapse make re-enqueue safe.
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
  const rows = await db
    .update(documents)
    .set({ processingStatus: "retrying", processingError: null, updatedAt: new Date() })
    .where(inArray(documents.publicId, publicIds))
    .returning({ id: documents.id });
  for (const r of rows) await requeueProcessDocument(r.id);
  return Response.json({ reprocessing: rows.length });
}
