import { asc } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { telegramSenders } from "@/lib/db/schema";

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const rows = await db
    .select({
      publicId: telegramSenders.publicId,
      telegramId: telegramSenders.telegramId,
      username: telegramSenders.username,
      note: telegramSenders.note,
      createdAt: telegramSenders.createdAt,
    })
    .from(telegramSenders)
    .orderBy(asc(telegramSenders.id));
  return Response.json(rows);
}

export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const telegramId = typeof b?.telegramId === "string" ? b.telegramId.trim() : "";
  if (!/^\d+$/.test(telegramId)) {
    return Response.json({ error: "telegramId must be the numeric Telegram user id." }, { status: 400 });
  }
  const [row] = await db
    .insert(telegramSenders)
    .values({
      telegramId,
      username: typeof b?.username === "string" ? b.username.trim() || null : null,
      note: typeof b?.note === "string" ? b.note.trim() || null : null,
    })
    .onConflictDoNothing({ target: telegramSenders.telegramId })
    .returning();
  if (!row) return Response.json({ error: "Sender already whitelisted." }, { status: 409 });
  return Response.json({ publicId: row.publicId, telegramId: row.telegramId }, { status: 201 });
}
