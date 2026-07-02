import { asc } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const rows = await db
    .select({ publicId: users.publicId, name: users.name, email: users.email, role: users.role, createdAt: users.createdAt })
    .from(users)
    .orderBy(asc(users.id));
  return Response.json(rows);
}

export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  const email = typeof b?.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b?.password === "string" ? b.password : "";
  const role = b?.role === "admin" ? "admin" : "user";
  if (!name || !email.includes("@")) {
    return Response.json({ error: "Name and a valid email are required." }, { status: 400 });
  }
  const problem = passwordProblem(password);
  if (problem) return Response.json({ error: problem }, { status: 400 });
  const [row] = await db
    .insert(users)
    .values({ name, email, passwordHash: await hashPassword(password), role })
    .onConflictDoNothing({ target: users.email })
    .returning({ publicId: users.publicId, name: users.name, email: users.email, role: users.role });
  if (!row) return Response.json({ error: "Email already in use." }, { status: 409 });
  return Response.json(row, { status: 201 });
}
