// Next-side detail DTO. All times are formatted server-side in the configured
// timezone — never ship raw Dates to the client (hydration tz gotcha).
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  aiProviders,
  categories,
  documentCategories,
  documentOwners,
  documents,
  documentTags,
  documentTypeLinks,
  documentTypes,
  ingestionEvents,
  owners,
  tags,
  users,
} from "@/lib/db/schema";
import { getSection } from "@/lib/settings";
import { getDriverForProvider } from "@/lib/storage";

export type StageState = "done" | "failed" | "current" | "pending" | "skipped";
export type Stage = { title: string; state: StageState; note?: string; error?: string; time?: string };

export type DocDetailDto = {
  publicId: string;
  title: string;
  name: string | null;
  originalFilename: string;
  mimeType: string | null;
  sourceExt: string | null;
  sizeLabel: string;
  processingStatus: string;
  processingError: string | null;
  lifecycleStatus: string;
  reviewed: boolean;
  reviewedLabel: string | null;
  documentDate: string | null;
  expiryDate: string | null;
  amount: string | null;
  currency: string | null;
  vendor: string | null;
  aiSummary: string | null;
  aiConfidence: number | null;
  extractedText: string | null;
  fileUrl: string | null;
  previewKind: "image" | "pdf" | "none";
  typeId: number | null;
  categoryIds: number[];
  ownerIds: number[];
  tagNames: string[];
  stages: Stage[];
  events: { channel: string; who: string | null; subject: string | null; ip: string | null; time: string }[];
  providers: { classify: string | null; vision: string | null };
  canRetry: boolean;
};

const fmtBytes = (n: number) =>
  n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;

export async function loadDocDetail(publicId: string): Promise<DocDetailDto | null> {
  const [doc] = await db.select().from(documents).where(eq(documents.publicId, publicId)).limit(1);
  if (!doc) return null;

  const general = await getSection<{ timezone?: string }>("general");
  const tz = general.timezone ?? "UTC";
  const fmtTime = (d: Date | null) =>
    d
      ? new Intl.DateTimeFormat("en-AU", {
          timeZone: tz, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
        }).format(d)
      : undefined;

  const [typeLink] = await db.select({ id: documentTypeLinks.typeId }).from(documentTypeLinks).where(eq(documentTypeLinks.documentId, doc.id)).limit(1);
  const catRows = await db.select({ id: documentCategories.categoryId }).from(documentCategories).where(eq(documentCategories.documentId, doc.id));
  const tagRows = await db.select({ name: tags.name }).from(documentTags).innerJoin(tags, eq(documentTags.tagId, tags.id)).where(eq(documentTags.documentId, doc.id));
  const ownerRows = await db.select({ id: documentOwners.ownerId }).from(documentOwners).where(eq(documentOwners.documentId, doc.id));
  const events = await db.select().from(ingestionEvents).where(eq(ingestionEvents.documentId, doc.id)).orderBy(asc(ingestionEvents.id));

  const providerIds = [doc.aiProviderId, doc.aiVisionProviderId].filter((x): x is number => x != null);
  const providerRows = providerIds.length
    ? await db.select({ id: aiProviders.id, name: aiProviders.name }).from(aiProviders).where(inArray(aiProviders.id, providerIds))
    : [];
  const providerName = (id: number | null) => providerRows.find((p) => p.id === id)?.name ?? null;

  let reviewedLabel: string | null = null;
  if (doc.reviewedAt) {
    const [reviewer] = doc.reviewedBy
      ? await db.select({ name: users.name }).from(users).where(eq(users.id, doc.reviewedBy)).limit(1)
      : [];
    reviewedLabel = `Approved${reviewer ? ` by ${reviewer.name}` : ""} · ${fmtTime(doc.reviewedAt)}`;
  }

  let fileUrl: string | null = null;
  try {
    const driver = await getDriverForProvider(doc.storageProvider);
    fileUrl = await driver.getSignedUrl(doc.storageKey, {
      ttlSeconds: 600,
      mime: doc.mimeType ?? undefined,
      filename: doc.originalFilename,
    });
  } catch {
    fileUrl = null;
  }
  const mime = doc.mimeType?.toLowerCase() ?? "";
  const previewKind = mime.startsWith("image/")
    ? ("image" as const)
    : mime === "application/pdf" || doc.sourceExt === "pdf"
      ? ("pdf" as const)
      : ("none" as const);

  // pipeline timeline, derived from stage columns + the stage-prefixed error
  const err = doc.processingError;
  const errStage = err?.split(":")[0];
  const inFlight = ["ingesting", "unprocessed", "processing", "retrying"].includes(doc.processingStatus);
  const failed = doc.processingStatus === "failed_ai" || doc.processingStatus === "failed_ingestion";
  const processed = doc.processingStatus === "ai_processed";

  const stages: Stage[] = [
    {
      title: "Received",
      state: "done",
      note: events[0] ? `via ${events[0].channel}` : undefined,
      time: fmtTime(events[0]?.createdAt ?? doc.createdAt),
    },
    { title: "Stored", state: "done", note: doc.storageProvider, time: fmtTime(doc.createdAt) },
    {
      title: "Text extracted",
      state:
        failed && (errStage === "extract" || errStage === "load")
          ? "failed"
          : doc.extractedAt
            ? "done"
            : inFlight
              ? "current"
              : "pending",
      note: doc.extractedAt
        ? doc.extractionMethod === "none"
          ? "no text — fill metadata manually"
          : `method: ${doc.extractionMethod}${doc.extractionMethod === "vision" ? ` (${providerName(doc.aiVisionProviderId) ?? "AI"})` : ""}`
        : undefined,
      error: failed && (errStage === "extract" || errStage === "load") ? err ?? undefined : undefined,
      time: fmtTime(doc.extractedAt),
    },
    {
      title: "Classified",
      state:
        failed && errStage === "classify"
          ? "failed"
          : doc.aiProviderId
            ? "done"
            : inFlight
              ? doc.extractedAt
                ? "current"
                : "pending"
              : "pending",
      note: doc.aiProviderId
        ? `${providerName(doc.aiProviderId) ?? "AI"} · confidence ${doc.aiConfidence ?? "—"}`
        : undefined,
      error: failed && errStage === "classify" ? err ?? undefined : undefined,
    },
    {
      title: "Rules",
      state: doc.rulesAppliedAt ? "done" : processed || failed ? "skipped" : "pending",
      note: doc.rulesAppliedAt
        ? `applied: ${(Array.isArray(doc.appliedRules) ? (doc.appliedRules as string[]) : []).join(", ") || "—"}`
        : processed || failed
          ? "no rule matched"
          : undefined,
      time: fmtTime(doc.rulesAppliedAt),
    },
    {
      title: "Embedded",
      state: doc.embeddedAt ? "done" : processed ? "skipped" : "pending",
      note: doc.embeddedAt
        ? `model: ${doc.embeddingModel}`
        : processed
          ? "no embeddings provider or extraction empty"
          : undefined,
      time: fmtTime(doc.embeddedAt),
    },
    {
      title: doc.reviewedAt ? "Approved" : "Review",
      state: doc.reviewedAt ? "done" : processed ? "current" : "pending",
      note: doc.reviewedAt ? reviewedLabel ?? undefined : processed ? "ready for your review" : undefined,
      time: fmtTime(doc.reviewedAt),
    },
  ];

  return {
    publicId: doc.publicId,
    title: doc.name ?? doc.originalFilename,
    name: doc.name,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    sourceExt: doc.sourceExt,
    sizeLabel: fmtBytes(doc.sizeBytes),
    processingStatus: doc.processingStatus,
    processingError: doc.processingError,
    lifecycleStatus: doc.lifecycleStatus,
    reviewed: Boolean(doc.reviewedAt),
    reviewedLabel,
    documentDate: doc.documentDate,
    expiryDate: doc.expiryDate,
    amount: doc.amount,
    currency: doc.currency,
    vendor: doc.vendor,
    aiSummary: doc.aiSummary,
    aiConfidence: doc.aiConfidence,
    extractedText: doc.extractedText ? doc.extractedText.slice(0, 20_000) : null,
    fileUrl,
    previewKind,
    typeId: typeLink?.id ?? null,
    categoryIds: catRows.map((c) => c.id),
    ownerIds: ownerRows.map((o) => o.id),
    tagNames: tagRows.map((t) => t.name),
    stages,
    events: events.map((e) => ({
      channel: e.channel,
      who: e.senderEmail ?? e.senderTelegramUsername ?? null,
      subject: e.subject,
      ip: e.ip,
      time: fmtTime(e.createdAt)!,
    })),
    providers: { classify: providerName(doc.aiProviderId), vision: providerName(doc.aiVisionProviderId) },
    canRetry: failed,
  };
}

export async function listCategories() {
  return db.select({ id: categories.id, name: categories.name }).from(categories).orderBy(asc(categories.name));
}

// document users
export async function listOwners() {
  return db.select({ id: owners.id, name: owners.name }).from(owners).orderBy(asc(owners.name));
}
