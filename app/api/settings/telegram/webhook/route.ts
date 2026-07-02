import { requireAdminRequest } from "@/lib/api/admin";
import { decryptSecret } from "@/lib/crypto";
import { getSection } from "@/lib/settings";
import { getWebhookInfo, registerWebhook } from "@/lib/telegram/api";
import type { TelegramSettings } from "@/lib/telegram/webhook";

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const settings = await getSection<TelegramSettings>("telegram");
  if (!settings.tokenEnc) return Response.json({ registered: false, error: "No token saved." });
  const info = await getWebhookInfo(decryptSecret(settings.tokenEnc)).catch(() => null);
  return Response.json({
    registered: Boolean(info?.url),
    url: info?.url ?? "",
    pending: info?.pending_update_count ?? 0,
    lastError: info?.last_error_message ?? null,
  });
}

// manual re-register (Settings → Telegram "Register webhook" button)
export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const settings = await getSection<TelegramSettings>("telegram");
  if (!settings.tokenEnc || !settings.webhookSecret) {
    return Response.json({ error: "Save a bot token first." }, { status: 400 });
  }
  if (!process.env.APP_BASE_URL) {
    return Response.json({ error: "APP_BASE_URL is not set." }, { status: 400 });
  }
  const result = await registerWebhook(
    decryptSecret(settings.tokenEnc),
    `${process.env.APP_BASE_URL.replace(/\/+$/, "")}/api/webhooks/telegram`,
    settings.webhookSecret,
  );
  return Response.json(result, { status: result.ok ? 200 : 502 });
}
