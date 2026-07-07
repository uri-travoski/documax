// Worker-shared module: relative imports only.
// The single ingestion entry for ALL channels (web, email, telegram).
import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { documents, ingestionEvents } from "../db/schema";
import { enqueueProcessDocument } from "../queue";
import { getSection, mergeSection } from "../settings";
import { getActiveDriver } from "../storage";
import { LocalDriver } from "../storage/local";
import type { StorageDriver, StorageProvider, StorageSettings } from "../storage/types";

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

type IngestionSettings = { minSizeBytes?: number; maxSizeBytes?: number; blockedExtensions?: string[] };
const DEFAULT_MIN_SIZE = 512;
// Hard ceiling for a single file, enforced on EVERY channel (web included).
// This is a resource guard against memory-exhaustion DoS, not a format
// rejection, so it deliberately overrides the "never reject web uploads" rule.
export const DEFAULT_MAX_SIZE = 50 * 1024 * 1024; // 50 MB
const DEFAULT_BLOCKED = [".ics", ".vcf"];

function sourceExt(filename: string): string | null {
  const m = /\.([a-z0-9]{1,8})$/i.exec(filename);
  return m ? m[1].toLowerCase() : null;
}

// junk filter targets channel noise (calendar invites, signature images).
// Web uploads are a deliberate human act and are never filtered — the
// product rule is "never reject" (DESIGN.md §Format matrix).
async function junkReason(input: IngestInput): Promise<string | null> {
  const cfg = await getSection<IngestionSettings>("ingestion");
  // size ceiling first — resource guard on all channels, incl. web uploads
  const maxSize = cfg.maxSizeBytes ?? DEFAULT_MAX_SIZE;
  if (input.bytes.length > maxSize) {
    return `Larger than ${maxSize} bytes (over the maximum file size)`;
  }
  if (input.channel === "web") return null;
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

  // Store on the active backend. If a remote backend (S3/Drive) fails, fall
  // back to local so the document is never lost, and raise a flag the UI warns
  // the admin about until they fix or switch storage. A successful remote store
  // clears any stale flag.
  const cfg = await getSection<StorageSettings>("storage");
  const configured: StorageProvider = cfg.provider ?? "local";
  let storedProvider: StorageProvider = configured;
  let storeDriver: StorageDriver;
  try {
    storeDriver = await getActiveDriver();
    await storeDriver.put(storageKey, input.bytes, input.mimeType);
    if (configured !== "local" && cfg.fallback) {
      await mergeSection<StorageSettings>("storage", { fallback: null });
    }
  } catch (err) {
    if (configured === "local") throw err; // local itself failed — a real error
    storeDriver = new LocalDriver();
    await storeDriver.put(storageKey, input.bytes, input.mimeType);
    storedProvider = "local";
    await mergeSection<StorageSettings>("storage", {
      fallback: { from: configured, at: new Date().toISOString() },
    });
    console.error(
      `[ingest] ${configured} storage failed, saved locally instead: ${err instanceof Error ? err.message : err}`,
    );
  }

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
        storageProvider: storedProvider,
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
      await storeDriver.delete(storageKey);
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
