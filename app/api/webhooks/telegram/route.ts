import { handleTelegramWebhook } from "@/lib/telegram/webhook";

export async function POST(request: Request) {
  try {
    return await handleTelegramWebhook(request);
  } catch (e) {
    // a thrown handler error must not become endless Telegram redelivery —
    // log honestly, ACK the update
    console.error(`[telegram] webhook error: ${e instanceof Error ? e.message : e}`);
    return Response.json({ ok: true });
  }
}
