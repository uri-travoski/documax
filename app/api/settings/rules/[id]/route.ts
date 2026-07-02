import { eq } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { rules } from "@/lib/db/schema";
import { sanitizeActions, sanitizeConditions } from "@/lib/rules";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const rows = await db.select().from(rules).where(eq(rules.publicId, id)).limit(1);
  if (!rows[0]) return Response.json({ error: "Rule not found." }, { status: 404 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Invalid body." }, { status: 400 });

  const set: Partial<typeof rules.$inferInsert> = { updatedAt: new Date() };
  if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim();
  if (typeof b.enabled === "boolean") set.enabled = b.enabled;
  if (b.matchLogic === "all" || b.matchLogic === "any") set.matchLogic = b.matchLogic;
  if ("conditions" in b) set.conditions = sanitizeConditions(b.conditions);
  if ("actions" in b) set.actions = sanitizeActions(b.actions);
  if (Number.isInteger(b.sortOrder)) set.sortOrder = b.sortOrder;

  await db.update(rules).set(set).where(eq(rules.id, rows[0].id));
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const deleted = await db.delete(rules).where(eq(rules.publicId, id)).returning({ id: rules.id });
  if (deleted.length === 0) return Response.json({ error: "Rule not found." }, { status: 404 });
  return Response.json({ ok: true });
}
