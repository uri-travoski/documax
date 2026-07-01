// Worker-shared module: relative imports only.
// The single ingestion entry for ALL channels (web, email, telegram).
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { documents, ingestionEvents } from "../db/schema";
import { enqueueProcessDocument } from "../queue";
import { getSection } from "../settings";
import { getActiveDriver } from "../storage";

export type IngestChannel = "web" | "email" | "telegram";

export type Provenance = {
  userId?: number;
  apiKeyId?: number;
  ip?: string;
  senderEmail?: string;
  subject?: string;
  senderTelegramId?: string;
  senderTelegramUsername?: string;
};

export type IngestInput = {
  bytes: Buffer;
  filename: string;
  mimeType?: string;
  channel: IngestChannel;
  provenance?: Provenance;
};

export type IngestResult =
  | { kind: "created"; publicId: string; documentId: number }
  | { kind: "duplicate"; publicId: string; documentId: number }
  | { kind: "rejected"; reason: string };

type IngestionSettings = { minSizeBytes?: number; blockedExtensions?: string[] };
const DEFAULT_MIN_SIZE = 512;
const DEFAULT_BLOCKED = [".ics", ".vcf"];

function sourceExt(filename: string): string | null {
  const m = /\.([a-z0-9]{1,8})$/i.exec(filename);
  return m ? m[1].toLowerCase() : null;
}

// junk filter targets channel noise (calendar invites, signature images).
// Web uploads are a deliberate human act and are never filtered — the
// product rule is "never reject" (DESIGN.md §Format matrix).
async function junkReason(input: IngestInput): Promise<string | null> {
  if (input.channel === "web") return null;
  const cfg = await getSection<IngestionSettings>("ingestion");
  const blocked = cfg.blockedExtensions ?? DEFAULT_BLOCKED;
  const ext = sourceExt(input.filename);
  if (ext && blocked.includes(`.${ext}`)) return `Blocked extension .${ext}`;
  const minSize = cfg.minSizeBytes ?? DEFAULT_MIN_SIZE;
  if (input.bytes.length < minSize) {
    return `Smaller than ${minSize} bytes (likely inline/signature junk)`;
  }
  return null;
}

async function appendEvent(documentId: number, input: IngestInput): Promise<void> {
  const p = input.provenance ?? {};
  await db.insert(ingestionEvents).values({
    documentId,
    channel: input.channel,
    senderEmail: p.senderEmail,
    senderTelegramId: p.senderTelegramId,
    senderTelegramUsername: p.senderTelegramUsername,
    subject: p.subject,
    ip: p.ip,
    userId: p.userId,
    apiKeyId: p.apiKeyId,
  });
}

export async function ingestFile(input: IngestInput): Promise<IngestResult> {
  const reason = await junkReason(input);
  if (reason) return { kind: "rejected", reason };

  const fileHash = createHash("sha256").update(input.bytes).digest("hex");

  // one document per file hash — a re-arrival only appends provenance
  const existing = await db
    .select({ id: documents.id, publicId: documents.publicId })
    .from(documents)
    .where(eq(documents.fileHash, fileHash))
    .limit(1);
  if (existing[0]) {
    await appendEvent(existing[0].id, input);
    return { kind: "duplicate", publicId: existing[0].publicId, documentId: existing[0].id };
  }

  const publicId = randomUUID();
  const ext = sourceExt(input.filename);
  const storageKey = `${new Date().getFullYear()}/${publicId}${ext ? `.${ext}` : ""}`;
  const driver = await getActiveDriver();
  await driver.put(storageKey, input.bytes, input.mimeType);

  let documentId: number;
  try {
    const [row] = await db
      .insert(documents)
      .values({
        publicId,
        fileHash,
        originalFilename: input.filename,
        mimeType: input.mimeType,
        sourceExt: ext,
        sizeBytes: input.bytes.length,
        storageProvider: driver.provider,
        storageKey,
        processingStatus: "ingesting",
      })
      .returning({ id: documents.id });
    documentId = row.id;
  } catch (e: unknown) {
    const code =
      (e as { code?: string }).code ??
      (e as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") {
      // lost a same-hash race — the other insert owns the document
      await driver.delete(storageKey);
      const [winner] = await db
        .select({ id: documents.id, publicId: documents.publicId })
        .from(documents)
        .where(eq(documents.fileHash, fileHash))
        .limit(1);
      await appendEvent(winner.id, input);
      return { kind: "duplicate", publicId: winner.publicId, documentId: winner.id };
    }
    throw e;
  }

  await appendEvent(documentId, input);
  await enqueueProcessDocument(documentId);
  await db
    .update(documents)
    .set({ processingStatus: "unprocessed" })
    .where(eq(documents.id, documentId));
  return { kind: "created", publicId, documentId };
}
