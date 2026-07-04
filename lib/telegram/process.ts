// Worker-shared: raw Bot API only (grammY is app-only per docs/gotchas.md).
// The single message handler, shared by the webhook (Next) and the long-poller
// (worker) so both channels behave identically.
import { eq } from "drizzle-orm";
import { db } from "../db";
import { telegramSenders } from "../db/schema";
import { ingestFile } from "../ingest";
import { apiRoot, tgCall } from "./api";

type TgUser = { id: number; username?: string };
type TgFile = { file_id: string; file_name?: string; mime_type?: string; file_unique_id?: string };
export type TgMessage = {
  from?: TgUser;
  chat?: { id: number };
  document?: TgFile;
  photo?: TgFile[];
};

async function isWhitelisted(telegramId: string): Promise<boolean> {
  const rows = await db
    .select({ id: telegramSenders.id })
    .from(telegramSenders)
    .where(eq(telegramSenders.telegramId, telegramId))
    .limit(1);
  return rows.length > 0;
}

async function reply(token: string, chatId: number, text: string): Promise<void> {
  await tgCall(token, "sendMessage", { chat_id: chatId, text }).catch(() => {});
}

async function downloadFile(token: string, fileId: string): Promise<Buffer> {
  const info = await tgCall<{ file_path?: string }>(token, "getFile", { file_id: fileId });
  const path = info.result?.file_path;
  if (!path) throw new Error("Telegram returned no file_path");
  const res = await fetch(`${apiRoot()}/file/bot${token}/${path}`);
  if (!res.ok) throw new Error(`file download HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// Handle one incoming Telegram message: whitelist gate, then ingest its file or
// photo. Replies to the sender either way. The whitelist is an app-level filter;
// on the webhook path the shared secret is the real security boundary.
export async function processTelegramMessage(token: string, message: TgMessage): Promise<void> {
  const from = message.from;
  const chatId = message.chat?.id;
  if (!from || chatId === undefined) return;

  if (!(await isWhitelisted(String(from.id)))) {
    await reply(
      token,
      chatId,
      "Sorry — this sender isn't on the allowed list for this DocuMax instance. Ask the admin to add you in Settings → Telegram.",
    );
    return;
  }

  const doc = message.document;
  const photo = message.photo?.at(-1);
  if (!doc && !photo) {
    await reply(token, chatId, "Send a file or photo and I'll file it in the Inbox.");
    return;
  }

  const fileId = doc?.file_id ?? photo!.file_id;
  const filename = doc?.file_name ?? `photo-${(doc ?? photo)!.file_unique_id}.jpg`;
  const bytes = await downloadFile(token, fileId);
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
    await reply(token, chatId, `Got it — “${filename}” is in the Inbox.`);
  } else if (outcome.kind === "duplicate") {
    await reply(token, chatId, "That file is already in the library — noted the re-send.");
  } else {
    await reply(token, chatId, `Skipped “${filename}”: ${outcome.reason}.`);
  }
}
