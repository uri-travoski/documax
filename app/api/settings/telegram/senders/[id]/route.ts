import { eq } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { telegramSenders } from "@/lib/db/schema";

type Params = { params: Promise<{ id: string }> };

export async function DELETE(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const deleted = await db
    .delete(telegramSenders)
    .where(eq(telegramSenders.publicId, id))
    .returning({ id: telegramSenders.id });
  if (deleted.length === 0) return Response.json({ error: "Sender not found." }, { status: 404 });
  return Response.json({ ok: true });
}
