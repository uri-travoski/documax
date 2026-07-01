// Worker-shared module. Per-provider RPM gate in Redis — BullMQ's limiter is
// global per queue, which cannot rate-limit individual providers.
import { connection } from "../queue";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type RpmProvider = { id: number; name: string; rpm: number };

// fixed one-minute window: INCR a per-provider-per-minute key; over-limit
// callers wait for the window to roll (bounded by maxWaitMs)
export async function acquireRpm(
  provider: RpmProvider,
  { maxWaitMs = 30_000 }: { maxWaitMs?: number } = {},
): Promise<void> {
  if (!provider.rpm || provider.rpm <= 0) return;
  const redis = connection();
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    const window = Math.floor(Date.now() / 60_000);
    const key = `rpm:${provider.id}:${window}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, 90);
    if (count <= provider.rpm) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `Rate limit: ${provider.name} is at ${provider.rpm} requests/min and the window did not roll within ${Math.round(maxWaitMs / 1000)}s`,
      );
    }
    await sleep(Math.min(1000, deadline - Date.now()));
  }
}
