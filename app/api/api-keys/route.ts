import { desc } from "drizzle-orm";
import { createApiKey } from "@/lib/auth/api-keys";
import { authenticate, forbidden, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { apiKeys } from "@/lib/db/schema";

export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.role !== "admin") return forbidden();
  const rows = await db
    .select({
      publicId: apiKeys.publicId,
      name: apiKeys.name,
      enabled: apiKeys.enabled,
      lastUsedAt: apiKeys.lastUsedAt,
      createdAt: apiKeys.createdAt,
    })
    .from(apiKeys)
    .orderBy(desc(apiKeys.createdAt));
  return Response.json(rows);
}

export async function POST(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.kind !== "user" || principal.role !== "admin") return forbidden();
  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return Response.json({ error: "Name is required." }, { status: 400 });
  const created = await createApiKey(name, principal.user.id);
  // the plaintext key is shown exactly once
  return Response.json(created, { status: 201 });
}
