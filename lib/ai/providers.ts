// Worker-shared module. Capability routing + failover over the prioritized
// provider list (Settings → AI).
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { aiProviders } from "../db/schema";
import type { ProviderRow } from "./client";
import { acquireRpm } from "./ratelimit";

export type Capability = "chat" | "vision" | "embeddings";

const ATTEMPTS_PER_PROVIDER = 2;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const capabilityColumn = {
  chat: aiProviders.supportsChat,
  vision: aiProviders.supportsVision,
  embeddings: aiProviders.supportsEmbeddings,
} as const;

export async function pickProviders(capability: Capability): Promise<ProviderRow[]> {
  return db
    .select()
    .from(aiProviders)
    .where(and(eq(aiProviders.enabled, true), eq(capabilityColumn[capability], true)))
    .orderBy(asc(aiProviders.priority), asc(aiProviders.id));
}

// try each provider up to 2 attempts, then fail over to the next; the caller
// records provider.id per document so quality can be compared later
export async function withProvider<T>(
  capability: Capability,
  fn: (provider: ProviderRow) => Promise<T>,
): Promise<{ value: T; provider: ProviderRow }> {
  const providers = await pickProviders(capability);
  if (providers.length === 0) {
    throw new Error(
      `No enabled AI provider supports "${capability}" — add one in Settings → AI.`,
    );
  }
  const failures: string[] = [];
  for (const provider of providers) {
    for (let attempt = 1; attempt <= ATTEMPTS_PER_PROVIDER; attempt++) {
      try {
        await acquireRpm(provider);
        return { value: await fn(provider), provider };
      } catch (e) {
        failures.push(
          `${provider.name} attempt ${attempt}: ${e instanceof Error ? e.message : e}`,
        );
        if (attempt < ATTEMPTS_PER_PROVIDER) await sleep(500 * attempt);
      }
    }
  }
  throw new Error(`All providers failed for "${capability}" — ${failures.join(" | ")}`);
}

export async function getActiveEmbeddingsProvider(): Promise<ProviderRow | null> {
  const rows = await db
    .select()
    .from(aiProviders)
    .where(eq(aiProviders.isActiveEmbeddings, true))
    .limit(1);
  return rows[0] ?? null;
}

// clearing the previous holder MUST happen in the same transaction or the
// partial unique index throws 23505 (docs/gotchas.md)
export async function activateEmbeddingsProvider(providerId: number): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .update(aiProviders)
      .set({ isActiveEmbeddings: false })
      .where(eq(aiProviders.isActiveEmbeddings, true));
    const updated = await tx
      .update(aiProviders)
      .set({ isActiveEmbeddings: true, updatedAt: new Date() })
      .where(eq(aiProviders.id, providerId))
      .returning({ id: aiProviders.id });
    if (updated.length === 0) throw new Error(`Provider ${providerId} not found`);
  });
}
