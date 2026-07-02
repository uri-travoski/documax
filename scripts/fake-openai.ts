// Deterministic OpenAI-compatible test server (same spirit as DocsManager's
// fake Telegram Bot API). Paths under /fail/... always 500; /v1/... succeed.
// GET /stats returns per-path hit counts. Standalone: PORT=4599 npx tsx ...
import { createServer, type Server } from "node:http";

export const CLASSIFICATION_FIXTURE = {
  document_name: "Woolworths grocery receipt",
  document_type: "Receipt",
  category: "Household",
  tags: ["groceries", "woolworths"],
  document_date: "2026-06-28",
  expiry_date: null,
  amount: "148.20",
  currency: "AUD",
  owner_hint: "Sarah",
  summary: "Grocery receipt from Woolworths totalling $148.20.",
  confidence: 88,
};

export const FAKE_OCR_TEXT =
  "FAKE-OCR: Woolworths Metro receipt, TOTAL $148.20 AUD, 28/06/2026.";

export function startFakeOpenAi(port: number): Promise<{ server: Server; stats: Record<string, number> }> {
  const stats: Record<string, number> = {};
  const server = createServer((req, res) => {
    const path = req.url?.split("?")[0] ?? "/";
    stats[path] = (stats[path] ?? 0) + 1;
    const json = (code: number, body: object) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = chunks.length ? Buffer.concat(chunks).toString("utf8") : "";
      if (req.method === "GET" && path === "/stats") return json(200, stats);
      if (path.startsWith("/fail/")) return json(500, { error: { message: "simulated provider outage" } });
      if (req.method === "POST" && path === "/v1/chat/completions") {
        // vision calls carry an image_url part -> answer like an OCR pass;
        // plain text calls -> answer like the classifier
        const content = body.includes('"image_url"')
          ? FAKE_OCR_TEXT
          : JSON.stringify(CLASSIFICATION_FIXTURE);
        return json(200, { choices: [{ message: { role: "assistant", content } }] });
      }
      if (req.method === "POST" && path === "/v1/embeddings") {
        return json(200, { data: [{ embedding: Array.from({ length: 1536 }, (_, i) => (i % 7) / 100) }] });
      }
      json(404, { error: { message: `no fake for ${req.method} ${path}` } });
    });
  });
  return new Promise((resolve) => server.listen(port, process.env.BIND_HOST ?? "127.0.0.1", () => resolve({ server, stats })));
}

if (process.argv[1]?.endsWith("fake-openai.ts")) {
  const port = Number(process.env.PORT ?? 4599);
  startFakeOpenAi(port).then(() => console.log(`fake-openai listening on :${port}`));
}
