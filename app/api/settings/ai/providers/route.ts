import { asc } from "drizzle-orm";
import { maskProvider, requireAdminRequest } from "@/lib/api/admin";
import { encryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/db/schema";
import { assertPublicUrl } from "@/lib/net/ssrf-guard";

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const rows = await db
    .select()
    .from(aiProviders)
    .orderBy(asc(aiProviders.priority), asc(aiProviders.id));
  return Response.json(rows.map(maskProvider));
}

export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  const baseUrl = typeof b?.baseUrl === "string" ? b.baseUrl.trim().replace(/\/+$/, "") : "";
  const model = typeof b?.model === "string" ? b.model.trim() : "";
  const apiKey = typeof b?.apiKey === "string" ? b.apiKey : "";
  if (!name || !/^https?:\/\//.test(baseUrl) || !model || !apiKey) {
    return Response.json(
      { error: "name, baseUrl (http/https), model and apiKey are required." },
      { status: 400 },
    );
  }
  try {
    await assertPublicUrl(baseUrl);
  } catch (e) {
    return Response.json(
      { error: `baseUrl rejected: ${e instanceof Error ? e.message : "invalid host"}` },
      { status: 400 },
    );
  }
  const [row] = await db
    .insert(aiProviders)
    .values({
      name,
      baseUrl,
      model,
      apiKeyEncrypted: encryptSecret(apiKey),
      supportsChat: Boolean(b.supportsChat),
      supportsVision: Boolean(b.supportsVision),
      supportsEmbeddings: Boolean(b.supportsEmbeddings),
      embeddingModel: typeof b.embeddingModel === "string" && b.embeddingModel.trim() ? b.embeddingModel.trim() : null,
      embeddingDimension: Number.isInteger(b.embeddingDimension) ? b.embeddingDimension : null,
      priority: Number.isInteger(b.priority) ? b.priority : 100,
      rpm: Number.isInteger(b.rpm) && b.rpm > 0 ? b.rpm : 60,
      enabled: b.enabled === undefined ? true : Boolean(b.enabled),
    })
    .returning();
  return Response.json(maskProvider(row), { status: 201 });
}
