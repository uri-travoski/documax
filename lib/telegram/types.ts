// Worker-shared: no grammY / next / jose. The Telegram settings shape, shared
// by the webhook (Next) and the long-poller (worker).
export type TelegramSettings = {
  tokenEnc?: string;
  webhookSecret?: string;
  // "webhook": Telegram pushes updates to /api/webhooks/telegram (needs a public
  //   HTTPS URL). "polling": the worker connects out to Telegram and pulls
  //   updates (works behind NAT/Tailscale, no inbound exposure). Default webhook.
  mode?: "webhook" | "polling";
};
