// Worker-shared module: raw fetch against the Bot API — NOT grammY, which is
// app-only (docs/gotchas.md). TELEGRAM_API_ROOT overrides the base for the
// deterministic harness and self-hosted Bot API servers.
export const apiRoot = () => process.env.TELEGRAM_API_ROOT ?? "https://api.telegram.org";

type TgResponse<T> = { ok: boolean; result?: T; description?: string };

export async function tgCall<T>(token: string, method: string, body?: object): Promise<TgResponse<T>> {
  const res = await fetch(`${apiRoot()}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return (await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }))) as TgResponse<T>;
}

export async function registerWebhook(
  token: string,
  url: string,
  secret: string,
): Promise<{ ok: boolean; description?: string }> {
  const res = await tgCall(token, "setWebhook", {
    url,
    secret_token: secret,
    allowed_updates: ["message"],
  });
  return { ok: res.ok, description: res.description };
}

export type WebhookInfo = { url: string; pending_update_count?: number; last_error_message?: string };

export async function getWebhookInfo(token: string): Promise<WebhookInfo | null> {
  const res = await tgCall<WebhookInfo>(token, "getWebhookInfo");
  return res.ok ? (res.result ?? null) : null;
}

// Long-polling requires no webhook to be set (else getUpdates 409s).
export async function deleteWebhook(token: string): Promise<void> {
  await tgCall(token, "deleteWebhook", { drop_pending_updates: false });
}

export type TgUpdate = { update_id: number; message?: unknown };

// One long-poll: blocks up to timeoutSec for new messages. offset acks
// everything below it, so advancing offset past a processed update_id stops
// Telegram redelivering it.
export async function getUpdates(token: string, offset: number, timeoutSec: number): Promise<TgUpdate[]> {
  const res = await tgCall<TgUpdate[]>(token, "getUpdates", {
    offset,
    timeout: timeoutSec,
    allowed_updates: ["message"],
  });
  return res.ok ? (res.result ?? []) : [];
}
