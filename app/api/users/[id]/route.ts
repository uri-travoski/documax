import { and, count, eq } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";

type Params = { params: Promise<{ id: string }> };

async function findByPublicId(publicId: string) {
  const rows = await db.select().from(users).where(eq(users.publicId, publicId)).limit(1);
  return rows[0] ?? null;
}

async function adminCount(): Promise<number> {
  const [row] = await db.select({ n: count() }).from(users).where(eq(users.role, "admin"));
  return row.n;
}

// admin edits: rename, role change, password reset (no self-service reset)
export async function PATCH(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const user = await findByPublicId(id);
  if (!user) return Response.json({ error: "User not found." }, { status: 404 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Invalid body." }, { status: 400 });

  const set: Partial<typeof users.$inferInsert> = {};
  if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim();
  if (b.role === "admin" || b.role === "user") {
    if (user.role === "admin" && b.role === "user" && (await adminCount()) <= 1) {
      return Response.json({ error: "Cannot demote the last admin." }, { status: 409 });
    }
    set.role = b.role;
  }
  if (typeof b.password === "string" && b.password.length > 0) {
    const problem = passwordProblem(b.password);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    set.passwordHash = await hashPassword(b.password);
  }
  if (Object.keys(set).length === 0) return Response.json({ error: "Nothing to update." }, { status: 400 });
  await db.update(users).set(set).where(eq(users.id, user.id));
  // an admin password reset (the documented account-compromise remediation)
  // must invalidate the target's existing sessions
  if (set.passwordHash) {
    await db.delete(sessions).where(eq(sessions.userId, user.id));
  }
  return Response.json({ ok: true });
}

export async function DELETE(request: Request, { params }: Params) {
  const { error, principal } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const user = await findByPublicId(id);
  if (!user) return Response.json({ error: "User not found." }, { status: 404 });
  if (principal.kind === "user" && principal.user.id === user.id) {
    return Response.json({ error: "You cannot delete your own account." }, { status: 409 });
  }
  if (user.role === "admin" && (await adminCount()) <= 1) {
    return Response.json({ error: "Cannot delete the last admin." }, { status: 409 });
  }
  await db.delete(users).where(and(eq(users.id, user.id)));
  return Response.json({ ok: true });
}
