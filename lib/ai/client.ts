// Worker-shared module. All AI calls use the OpenAI-compatible shape against
// each provider's base_url — cloud APIs only, never self-hosted (DESIGN.md).
import { decryptSecret } from "../crypto";
import type { aiProviders } from "../db/schema";
import { assertPublicUrl } from "../net/ssrf-guard";

export type ProviderRow = typeof aiProviders.$inferSelect;

const trimBase = (url: string) => url.replace(/\/+$/, "");

async function post(provider: ProviderRow, path: string, body: object): Promise<unknown> {
  const url = `${trimBase(provider.baseUrl)}${path}`;
  // re-resolve + validate the host at request time (not only at save) to narrow
  // the DNS-rebinding window on admin-configured provider base URLs
  await assertPublicUrl(url);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${decryptSecret(provider.apiKeyEncrypted)}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`${provider.name} HTTP ${res.status}${detail ? `: ${detail}` : ""}`);
  }
  return res.json();
}

type ChatContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

export type ChatMessage = { role: "system" | "user" | "assistant"; content: ChatContent };

export async function chatCompletion(
  provider: ProviderRow,
  messages: ChatMessage[],
  opts: { jsonObject?: boolean; temperature?: number } = {},
): Promise<string> {
  const body: Record<string, unknown> = {
    model: provider.model,
    messages,
    temperature: opts.temperature ?? 0,
    ...(opts.jsonObject ? { response_format: { type: "json_object" } } : {}),
  };
  type ChatData = { choices?: Array<{ message?: { content?: unknown } }> };
  let data: ChatData;
  try {
    data = (await post(provider, "/chat/completions", body)) as ChatData;
  } catch (e) {
    // Some models reject a non-default temperature ("only 1 is allowed for this
    // model") — retry once and let the model use its own default.
    if (e instanceof Error && /temperature/i.test(e.message)) {
      delete body.temperature;
      data = (await post(provider, "/chat/completions", body)) as ChatData;
    } else {
      throw e;
    }
  }
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content) {
    throw new Error(`${provider.name}: response had no message content`);
  }
  return content;
}

export const imageDataUrl = (bytes: Buffer, mime: string) =>
  `data:${mime};base64,${bytes.toString("base64")}`;

// vision extraction: one or more image data URLs + an instruction. Scanned PDFs
// are rasterized to page images upstream (renderPdfPages) so any vision model
// can OCR them; real images pass through as a single data URL.
export function visionMessages(imageUrls: string[], instruction: string): ChatMessage[] {
  return [
    {
      role: "user",
      content: [
        { type: "text", text: instruction },
        ...imageUrls.map((url) => ({ type: "image_url" as const, image_url: { url } })),
      ],
    },
  ];
}

// requests the provider's pinned dimension so models defaulting larger
// (e.g. gemini-embedding-001 at 3072) match the vector(N) column
export async function createEmbedding(provider: ProviderRow, input: string): Promise<number[]> {
  const data = (await post(provider, "/embeddings", {
    model: provider.embeddingModel ?? provider.model,
    input,
    ...(provider.embeddingDimension ? { dimensions: provider.embeddingDimension } : {}),
  })) as { data?: Array<{ embedding?: unknown }> };
  const embedding = data.data?.[0]?.embedding;
  if (!Array.isArray(embedding) || embedding.length === 0) {
    throw new Error(`${provider.name}: response had no embedding`);
  }
  return embedding as number[];
}
