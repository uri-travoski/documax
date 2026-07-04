// Worker-shared: raw Bot API long-polling (no grammY). Runs in the worker so a
// self-hosted install can receive Telegram files with NO public URL — the
// worker connects OUT to Telegram, which works behind NAT/Tailscale/firewalls.
import { decryptSecret } from "../crypto";
import { getSection } from "../settings";
import { deleteWebhook, getUpdates } from "./api";
import { processTelegramMessage, type TgMessage } from "./process";
import type { TelegramSettings } from "./types";

const POLL_TIMEOUT_SEC = 25;
const ERROR_BACKOFF_MS = 5000;

type ActivePoller = { token: string; stop: () => void };
let active: ActivePoller | null = null;

async function runLoop(token: string, stopped: () => boolean): Promise<void> {
  await deleteWebhook(token).catch(() => {}); // free getUpdates from any webhook
  console.log("[telegram] long-polling started");
  let offset = 0;
  while (!stopped()) {
    try {
      const updates = await getUpdates(token, offset, POLL_TIMEOUT_SEC);
      for (const u of updates) {
        offset = u.update_id + 1;
        if (u.message) {
          await processTelegramMessage(token, u.message as TgMessage).catch((e) =>
            console.error(`[telegram] message failed: ${e instanceof Error ? e.message : e}`),
          );
        }
      }
    } catch (e) {
      console.error(`[telegram] getUpdates error: ${e instanceof Error ? e.message : e}`);
      await new Promise((r) => setTimeout(r, ERROR_BACKOFF_MS));
    }
  }
  console.log("[telegram] long-polling stopped");
}

function startPoller(token: string): ActivePoller {
  let stop = false;
  runLoop(token, () => stop).catch((e) => console.error(`[telegram] poller crashed: ${e instanceof Error ? e.message : e}`));
  return { token, stop: () => { stop = true; } };
}

function safeDecrypt(enc: string): string | null {
  try {
    return decryptSecret(enc);
  } catch {
    return null;
  }
}

// Start/stop the poller to match current settings. Idempotent — call on boot and
// on an interval so switching mode or token in the UI takes effect without a
// worker restart.
export async function reconcileTelegramPoller(): Promise<void> {
  const s = await getSection<TelegramSettings>("telegram").catch(() => ({}) as TelegramSettings);
  const token = s.tokenEnc ? safeDecrypt(s.tokenEnc) : null;
  const wantPolling = s.mode === "polling" && Boolean(token);

  if (wantPolling && token) {
    if (active?.token === token) return; // already running with this token
    active?.stop(); // token changed — replace
    active = startPoller(token);
  } else if (active) {
    active.stop();
    active = null;
  }
}

export function stopTelegramPoller(): void {
  active?.stop();
  active = null;
}
