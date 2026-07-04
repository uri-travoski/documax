import { randomBytes } from "node:crypto";
import { requireAdminRequest } from "@/lib/api/admin";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getSection, mergeSection } from "@/lib/settings";
import { deleteWebhook, getWebhookInfo, registerWebhook } from "@/lib/telegram/api";
import type { TelegramSettings } from "@/lib/telegram/types";

async function status(settings: Partial<TelegramSettings>) {
  if (!settings.tokenEnc) return { token_set: false, registered: false };
  const info = await getWebhookInfo(decryptSecret(settings.tokenEnc)).catch(() => null);
  return {
    token_set: true,
    registered: Boolean(info?.url),
    url: info?.url ?? "",
    pending: info?.pending_update_count ?? 0,
    lastError: info?.last_error_message ?? null,
  };
}

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const settings = await getSection<TelegramSettings>("telegram");
  return Response.json({ ...(await status(settings)), mode: settings.mode ?? "webhook" });
}

// saving the token alone does NOTHING until the webhook is registered with
// Telegram — PUT auto-registers best-effort and reports the result
// (docs/gotchas.md; APP_BASE_URL must be a real public https host)
export async function PUT(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const current = await getSection<TelegramSettings>("telegram");
  const patch: Partial<TelegramSettings> = {};
  if (typeof b?.token === "string" && b.token.length > 0) {
    patch.tokenEnc = encryptSecret(b.token.trim());
  }
  if (b?.mode === "polling" || b?.mode === "webhook") patch.mode = b.mode;
  if (!current.webhookSecret) patch.webhookSecret = randomBytes(24).toString("hex");
  if (Object.keys(patch).length > 0) await mergeSection<TelegramSettings>("telegram", patch);

  const merged = { ...current, ...patch };
  const mode = merged.mode ?? "webhook";
  let registration: { ok: boolean; description?: string } | null = null;
  if (merged.tokenEnc) {
    const token = decryptSecret(merged.tokenEnc);
    if (mode === "polling") {
      // free getUpdates from any webhook — the worker's long-poller takes over
      await deleteWebhook(token).catch(() => {});
    } else if (process.env.APP_BASE_URL) {
      registration = await registerWebhook(
        token,
        `${process.env.APP_BASE_URL.replace(/\/+$/, "")}/api/webhooks/telegram`,
        merged.webhookSecret!,
      ).catch((e) => ({ ok: false, description: e instanceof Error ? e.message : String(e) }));
    }
  }
  return Response.json({ ...(await status(merged)), mode, registration });
}
