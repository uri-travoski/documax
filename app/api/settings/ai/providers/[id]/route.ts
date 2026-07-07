import { eq } from "drizzle-orm";
import { activateEmbeddingsProvider } from "@/lib/ai/providers";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/db/schema";
import { enqueueReembed } from "@/lib/queue";
import { maskProvider, requireAdminRequest } from "@/lib/api/admin";
import { assertPublicUrl } from "@/lib/net/ssrf-guard";

type Params = { params: Promise<{ id: string }> };

async function findByPublicId(publicId: string) {
  const rows = await db
    .select()
    .from(aiProviders)
    .where(eq(aiProviders.publicId, publicId))
    .limit(1);
  return rows[0] ?? null;
}

export async function PATCH(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const existing = await findByPublicId(id);
  if (!existing) return Response.json({ error: "Provider not found." }, { status: 404 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") {
    return Response.json({ error: "Invalid body." }, { status: 400 });
  }

  const set: Partial<typeof aiProviders.$inferInsert> = { updatedAt: new Date() };
  if (typeof b.name === "string" && b.name.trim()) set.name = b.name.trim();
  if (typeof b.baseUrl === "string" && /^https?:\/\//.test(b.baseUrl.trim())) {
    const clean = b.baseUrl.trim().replace(/\/+$/, "");
    try {
      await assertPublicUrl(clean);
    } catch (e) {
      return Response.json(
        { error: `baseUrl rejected: ${e instanceof Error ? e.message : "invalid host"}` },
        { status: 400 },
      );
    }
    set.baseUrl = clean;
  }
  if (typeof b.model === "string" && b.model.trim()) set.model = b.model.trim();
  // blank API key keeps the stored ciphertext (docs/gotchas.md)
  if (typeof b.apiKey === "string" && b.apiKey.length > 0) {
    set.apiKeyEncrypted = encryptSecret(b.apiKey);
  }
  for (const flag of ["supportsChat", "supportsVision", "supportsEmbeddings", "enabled"] as const) {
    if (typeof b[flag] === "boolean") set[flag] = b[flag];
  }
  if (typeof b.embeddingModel === "string") set.embeddingModel = b.embeddingModel.trim() || null;
  if (Number.isInteger(b.embeddingDimension)) set.embeddingDimension = b.embeddingDimension;
  if (Number.isInteger(b.priority)) set.priority = b.priority;
  if (Number.isInteger(b.rpm) && b.rpm > 0) set.rpm = b.rpm;

  await db.update(aiProviders).set(set).where(eq(aiProviders.id, existing.id));

  if (b.isActiveEmbeddings === true && !existing.isActiveEmbeddings) {
    await activateEmbeddingsProvider(existing.id);
    await enqueueReembed(); // backfill vectors for the new model
  } else if (b.isActiveEmbeddings === false && existing.isActiveEmbeddings) {
    await db
      .update(aiProviders)
      .set({ isActiveEmbeddings: false })
      .where(eq(aiProviders.id, existing.id));
  }

  const updated = await findByPublicId(id);
  return Response.json(maskProvider(updated!));
}

export async function DELETE(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const existing = await findByPublicId(id);
  if (!existing) return Response.json({ error: "Provider not found." }, { status: 404 });
  await db.delete(aiProviders).where(eq(aiProviders.id, existing.id));
  return Response.json({ ok: true });
}
