import { randomUUID } from "node:crypto";
import { authenticate, forbidden, unauthorized } from "@/lib/auth/guards";
import { mergeSection } from "@/lib/settings";
import { getDriverForProvider } from "@/lib/storage";
import type { StorageSettings } from "@/lib/storage/types";

// Verifies a provider's SAVED config by writing, reading back, and deleting a
// tiny test object. Save the settings first, then test.
export async function POST(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.role !== "admin") return forbidden();
  const body = await request.json().catch(() => null);
  const provider = body?.provider;
  if (!["local", "s3", "gdrive"].includes(provider)) {
    return Response.json({ ok: false, error: "Unknown provider." }, { status: 400 });
  }
  const marker = "documax connection test";
  try {
    const driver = await getDriverForProvider(provider);
    const key = `_documax-test/${randomUUID()}.txt`;
    await driver.put(key, Buffer.from(marker), "text/plain");
    const back = await driver.get(key);
    await driver.delete(key);
    if (back.toString("utf8") !== marker) throw new Error("read-back mismatch");
    // storage works — clear any fallback warning
    await mergeSection<StorageSettings>("storage", { fallback: null });
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "Connection failed." });
  }
}
