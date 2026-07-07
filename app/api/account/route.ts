import { eq } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";

// self-service: rename, or change password with the current one
export async function PATCH(request: Request) {
  const principal = await authenticate(request);
  if (!principal || principal.kind !== "user") return unauthorized();
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Invalid body." }, { status: 400 });

  const set: Partial<typeof users.$inferInsert> = {};
  if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim();
  if (typeof b.newPassword === "string" && b.newPassword.length > 0) {
    if (typeof b.currentPassword !== "string" ||
        !(await verifyPassword(b.currentPassword, principal.user.passwordHash))) {
      return Response.json({ error: "Current password is incorrect." }, { status: 403 });
    }
    const problem = passwordProblem(b.newPassword);
    if (problem) return Response.json({ error: problem }, { status: 400 });
    set.passwordHash = await hashPassword(b.newPassword);
  }
  if (Object.keys(set).length === 0) return Response.json({ error: "Nothing to update." }, { status: 400 });
  await db.update(users).set(set).where(eq(users.id, principal.user.id));
  if (set.passwordHash) {
    // a password change revokes every existing session (kicks any attacker),
    // then reissues one for this caller so they stay logged in
    await db.delete(sessions).where(eq(sessions.userId, principal.user.id));
    await createSession(principal.user.id);
  }
  return Response.json({ ok: true });
}
