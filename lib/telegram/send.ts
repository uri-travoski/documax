// Worker-shared module: reminders send via raw fetch, NOT grammY — the CJS
// worker cannot import grammy (docs/gotchas.md).
import { decryptSecret } from "../crypto";
import { getSection } from "../settings";
import { tgCall } from "./api";

type TelegramSection = { tokenEnc?: string };

export async function telegramConfigured(): Promise<boolean> {
  const { tokenEnc } = await getSection<TelegramSection>("telegram");
  return Boolean(tokenEnc);
}

export async function sendTelegramMessage(chatId: string, text: string): Promise<void> {
  const { tokenEnc } = await getSection<TelegramSection>("telegram");
  if (!tokenEnc) throw new Error("Telegram bot token is not configured");
  const res = await tgCall(decryptSecret(tokenEnc), "sendMessage", { chat_id: chatId, text });
  if (!res.ok) throw new Error(`sendMessage failed: ${res.description ?? "unknown"}`);
}
