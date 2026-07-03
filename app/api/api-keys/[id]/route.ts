import { eq } from "drizzle-orm";
import { authenticate, forbidden, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";

// Revoke an AI Agent's key. Deleting the row invalidates the key immediately
// (verifyApiKey matches on key_hash); ingestion_events.api_key_id is set null.
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.role !== "admin") return forbidden();
  const { id } = await params;
  const deleted = await db.delete(apiKeys).where(eq(apiKeys.publicId, id)).returning({ id: apiKeys.id });
  if (deleted.length === 0) return Response.json({ error: "Agent not found." }, { status: 404 });
  return Response.json({ ok: true });
}
