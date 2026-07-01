import { eq } from "drizzle-orm";
import { chatCompletion, createEmbedding } from "@/lib/ai/client";
import { db } from "@/lib/db";
import { aiProviders } from "@/lib/db/schema";
import { requireAdminRequest } from "@/lib/api/admin";

type Params = { params: Promise<{ id: string }> };

type CapabilityResult = { ok: boolean; latencyMs?: number; error?: string };

async function timed(fn: () => Promise<unknown>): Promise<CapabilityResult> {
  const start = Date.now();
  try {
    await fn();
    return { ok: true, latencyMs: Date.now() - start };
  } catch (e) {
    return { ok: false, latencyMs: Date.now() - start, error: e instanceof Error ? e.message : String(e) };
  }
}

// live Test button: real calls, real latency, real errors (Settings → AI)
export async function POST(request: Request, { params }: Params) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const { id } = await params;
  const rows = await db.select().from(aiProviders).where(eq(aiProviders.publicId, id)).limit(1);
  const provider = rows[0];
  if (!provider) return Response.json({ error: "Provider not found." }, { status: 404 });

  const results: Record<string, CapabilityResult> = {};
  if (provider.supportsChat || provider.supportsVision) {
    results.chat = await timed(() =>
      chatCompletion(provider, [{ role: "user", content: "Reply with exactly: OK" }]),
    );
  }
  if (provider.supportsEmbeddings) {
    results.embeddings = await timed(() => createEmbedding(provider, "connectivity test"));
  }
  if (Object.keys(results).length === 0) {
    return Response.json({ error: "Provider has no capabilities enabled." }, { status: 400 });
  }
  return Response.json(results);
}
