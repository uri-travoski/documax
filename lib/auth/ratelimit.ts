// Redis fixed-window failure counter for auth endpoints (brute-force throttle).
// Fails OPEN on any Redis error so an outage can't lock every user out —
// acceptable because bcrypt already makes online guessing slow.
import { connection } from "@/lib/queue";

const windowKey = (bucket: string, windowSec: number) =>
  `rl:${bucket}:${Math.floor(Date.now() / (windowSec * 1000))}`;

// Returns retry-after seconds if the bucket is at/over the limit, else 0.
export async function rateLimitStatus(
  bucket: string,
  max: number,
  windowSec: number,
): Promise<number> {
  try {
    const redis = connection();
    const key = windowKey(bucket, windowSec);
    const count = Number(await redis.get(key)) || 0;
    if (count >= max) {
      const ttl = await redis.ttl(key);
      return ttl > 0 ? ttl : windowSec;
    }
    return 0;
  } catch {
    return 0;
  }
}

// Record one failed attempt against the bucket.
export async function noteFailure(bucket: string, windowSec: number): Promise<void> {
  try {
    const redis = connection();
    const key = windowKey(bucket, windowSec);
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, windowSec * 2);
  } catch {
    /* fail open */
  }
}

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}
