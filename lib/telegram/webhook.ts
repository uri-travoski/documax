// Next-ONLY module: grammY's strict exports map breaks the CJS worker — this
// file must never be imported by worker code (docs/gotchas.md).
import { Bot, webhookCallback, type Context } from "grammy";
import { eq } from "drizzle-orm";
import { decryptSecret } from "@/lib/crypto";
import { db } from "@/lib/db";
import { telegramSenders } from "@/lib/db/schema";
import { ingestFile } from "@/lib/ingest";
import { getSection } from "@/lib/settings";
import { apiRoot } from "@/lib/telegram/api";

export type TelegramSettings = { tokenEnc?: string; webhookSecret?: string };

type Handler = (req: Request) => Promise<Response>;
let cached: { token: string; secret: string; handler: Handler } | null = null;

async function isWhitelisted(telegramId: string): Promise<boolean> {
  const rows = await db
    .select({ id: telegramSenders.id })
    .from(telegramSenders)
    .where(eq(telegramSenders.telegramId, telegramId))
    .limit(1);
  return rows.length > 0;
}

async function downloadFile(token: string, fileId: string, ctx: Context): Promise<Buffer> {
  const file = await ctx.api.getFile(fileId);
  if (!file.file_path) throw new Error("Telegram returned no file_path");
  const res = await fetch(`${apiRoot()}/file/bot${token}/${file.file_path}`);
  if (!res.ok) throw new Error(`file download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function buildBot(token: string): Bot {
  const bot = new Bot(token, { client: { apiRoot: apiRoot() } });

  bot.on("message", async (ctx) => {
    const from = ctx.from;
    if (!from) return;
    // the webhook SECRET is the security boundary (401 upstream); the
    // whitelist is an app-level filter — non-whitelisted senders get a
    // polite reply and a 200, never 4xx (Telegram redelivers on 4xx)
    if (!(await isWhitelisted(String(from.id)))) {
      await ctx.reply("Sorry — this sender isn't on the allowed list for this DocuMax instance. Ask the admin to add you in Settings → Telegram.");
      return;
    }

    const doc = ctx.message.document;
    const photo = ctx.message.photo?.at(-1);
    if (!doc && !photo) {
      await ctx.reply("Send a file or photo and I'll file it in the Inbox.");
      return;
    }

    const fileId = doc?.file_id ?? photo!.file_id;
    const filename = doc?.file_name ?? `photo-${(doc ?? photo)!.file_unique_id}.jpg`;
    const bytes = await downloadFile(token, fileId, ctx);
    const outcome = await ingestFile({
      bytes,
      filename,
      mimeType: doc?.mime_type ?? (photo ? "image/jpeg" : undefined),
      channel: "telegram",
      provenance: {
        senderTelegramId: String(from.id),
        senderTelegramUsername: from.username ?? undefined,
      },
    });
    if (outcome.kind === "created") {
      await ctx.reply(`Got it — “${filename}” is in the Inbox.`);
    } else if (outcome.kind === "duplicate") {
      await ctx.reply(`That file is already in the library — noted the re-send.`);
    } else {
      await ctx.reply(`Skipped “${filename}”: ${outcome.reason}.`);
    }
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
