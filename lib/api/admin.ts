// Next-only helpers for admin route handlers (not worker-shared).
import { authenticate, forbidden, unauthorized, type Principal } from "@/lib/auth/guards";
import type { aiProviders } from "@/lib/db/schema";

export async function requireAdminRequest(
  request: Request,
): Promise<
  | { error: Response; principal?: never }
  | { error?: never; principal: Principal }
> {
  const principal = await authenticate(request);
  if (!principal) return { error: unauthorized() };
  if (principal.role !== "admin") return { error: forbidden() };
  return { principal };
}

export function maskProvider(p: typeof aiProviders.$inferSelect) {
  return {
    publicId: p.publicId,
    name: p.name,
    baseUrl: p.baseUrl,
    model: p.model,
    key_set: Boolean(p.apiKeyEncrypted),
    supportsChat: p.supportsChat,
    supportsVision: p.supportsVision,
    supportsEmbeddings: p.supportsEmbeddings,
    embeddingModel: p.embeddingModel,
    embeddingDimension: p.embeddingDimension,
    isActiveEmbeddings: p.isActiveEmbeddings,
    priority: p.priority,
    rpm: p.rpm,
    enabled: p.enabled,
  };
}
