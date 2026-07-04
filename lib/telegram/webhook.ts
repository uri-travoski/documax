// Next-ONLY module: grammY's strict exports map breaks the CJS worker — this
// file must never be imported by worker code (docs/gotchas.md). The message
// handling itself lives in the worker-shared lib/telegram/process module so the
// webhook and the long-poller behave identically.
import { Bot, webhookCallback } from "grammy";
import { decryptSecret } from "@/lib/crypto";
import { getSection } from "@/lib/settings";
import { apiRoot } from "@/lib/telegram/api";
import { processTelegramMessage } from "@/lib/telegram/process";
import type { TelegramSettings } from "@/lib/telegram/types";

type Handler = (req: Request) => Promise<Response>;
let cached: { token: string; secret: string; handler: Handler } | null = null;

function buildBot(token: string): Bot {
  const bot = new Bot(token, { client: { apiRoot: apiRoot() } });
  bot.on("message", async (ctx) => {
    await processTelegramMessage(token, ctx.message);
  });
  return bot;
}

export async function handleTelegramWebhook(request: Request): Promise<Response> {
  const settings = await getSection<TelegramSettings>("telegram");
  if (!settings.tokenEnc || !settings.webhookSecret) {
    return Response.json({ error: "Telegram is not configured." }, { status: 503 });
  }
  const token = decryptSecret(settings.tokenEnc);
  const secret = settings.webhookSecret;
  if (!cached || cached.token !== token || cached.secret !== secret) {
    const bot = buildBot(token);
    await bot.init(); // NO auto-init for webhookCallback (docs/gotchas.md)
    // std/http adapter: web Request in, web Response out (App Router shape);
    // grammY verifies X-Telegram-Bot-Api-Secret-Token and returns 401 itself
    cached = { token, secret, handler: webhookCallback(bot, "std/http", { secretToken: secret }) };
  }
  return cached.handler(request);
}
