// Deterministic fake Telegram Bot API (TELEGRAM_API_ROOT override target).
// Standalone: PORT=4600 npx tsx scripts/fake-telegram.ts
import { createServer, type Server } from "node:http";
import sharp from "sharp";

export type FakeTelegram = {
  server: Server;
  sent: { chat_id: number; text: string }[];
  webhook: { url?: string; secret?: string };
};

export async function startFakeTelegram(port: number): Promise<FakeTelegram> {
  const sent: FakeTelegram["sent"] = [];
  const webhook: FakeTelegram["webhook"] = {};
  const photo = await sharp({
    create: { width: 240, height: 320, channels: 3, background: { r: 230, g: 230, b: 225 } },
  })
    .jpeg()
    .toBuffer();

  const server = createServer((req, res) => {
    const path = req.url?.split("?")[0] ?? "/";
    const json = (body: object) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") : {};
      if (path === "/stats") return json({ sent, webhook });
      if (/^\/file\/bot[^/]+\//.test(path)) {
        res.writeHead(200, { "Content-Type": "image/jpeg" });
        return res.end(photo);
      }
      const method = path.split("/").pop();
      switch (method) {
        case "getMe":
          return json({ ok: true, result: { id: 1, is_bot: true, first_name: "fake", username: "fakebot" } });
        case "setWebhook":
          webhook.url = body.url;
          webhook.secret = body.secret_token;
          return json({ ok: true, result: true });
        case "getWebhookInfo":
          return json({ ok: true, result: { url: webhook.url ?? "", pending_update_count: 0 } });
        case "sendMessage":
          sent.push({ chat_id: body.chat_id, text: body.text });
          return json({ ok: true, result: { message_id: sent.length } });
        case "getFile":
          return json({
            ok: true,
            result: { file_id: body.file_id, file_unique_id: "u1", file_path: "photos/file_1.jpg" },
          });
        default:
          return json({ ok: false, description: `no fake for ${method}` });
      }
    });
  });
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () => resolve({ server, sent, webhook })),
  );
}

if (process.argv[1]?.endsWith("fake-telegram.ts")) {
  const port = Number(process.env.PORT ?? 4600);
  startFakeTelegram(port).then(() => console.log(`fake-telegram listening on :${port}`));
}
