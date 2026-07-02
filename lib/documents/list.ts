// Next-side list queries + row DTOs for the three tabs.
import { and, count, desc, asc, eq, gte, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  documentOwners,
  documents,
  documentTypeLinks,
  documentTypes,
  ingestionEvents,
  owners,
} from "@/lib/db/schema";
import { getSection } from "@/lib/settings";
import { getDriverForProvider } from "@/lib/storage";

export type ChipKind = "valid" | "new" | "processing" | "expiring" | "failed";

export type DocRowDto = {
  publicId: string;
  title: string;
  typeName: string | null;
  ownerName: string | null;
  channel: string | null;
  ext: string | null;
  thumbUrl: string | null;
  chip: { kind: ChipKind; label: string };
  data: { k: string; v: string; accent?: boolean }[];
  group: string;
};

export type Tab = "inbox" | "all" | "expiring";
export type ListFilters = { lifecycle?: string; typeId?: number };

const EXPIRING_HORIZON_DAYS = 60;
const PAGE_SIZE = 100;

async function timezone(): Promise<string> {
  const general = await getSection<{ timezone?: string }>("general");
  return general.timezone ?? "UTC";
}

const ymd = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d);

function plusDays(base: string, days: number): string {
  const d = new Date(`${base}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

function chipFor(doc: typeof documents.$inferSelect, today: string): { kind: ChipKind; label: string } {
  if (doc.processingStatus === "failed_ai" || doc.processingStatus === "failed_ingestion") {
    return { kind: "failed", label: "Failed" };
  }
  if (doc.processingStatus !== "ai_processed") return { kind: "processing", label: "Processing" };
  if (doc.lifecycleStatus === "expired") return { kind: "failed", label: "Expired" };
  if (doc.lifecycleStatus === "archived") return { kind: "new", label: "Archived" };
  if (doc.lifecycleStatus === "voided") return { kind: "new", label: "Voided" };
  if (!doc.reviewedAt) return { kind: "new", label: "Needs review" };
  if (doc.expiryDate) {
    const days = daysBetween(today, doc.expiryDate);
    if (days >= 0 && days <= 30) {
      return { kind: "expiring", label: days === 0 ? "Expires today" : `Expires in ${days}d` };
    }
  }
  return { kind: "valid", label: "Valid" };
}

function datastripFor(doc: typeof documents.$inferSelect, typeName: string | null, today: string) {
  const cols: { k: string; v: string; accent?: boolean }[] = [];
  if (doc.expiryDate) {
    cols.push({
      k: "expires",
      v: doc.expiryDate,
      accent: daysBetween(today, doc.expiryDate) <= 30,
    });
  }
  if (doc.amount) cols.push({ k: "amount", v: `${doc.currency ?? ""} ${doc.amount}`.trim() });
  if (cols.length < 2 && doc.documentDate) cols.push({ k: "date", v: doc.documentDate });
  if (cols.length < 2 && typeName) cols.push({ k: "type", v: typeName });
  return cols.slice(0, 2);
}

function groupLabel(createdAt: Date, today: string, tz: string): string {
  const day = ymd(createdAt, tz);
  if (day === today) return "Today";
  if (day === plusDays(today, -1)) return "Yesterday";
  return new Intl.DateTimeFormat("en-AU", {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(createdAt);
}

function tabWhere(tab: Tab, today: string, filters: ListFilters = {}) {
  const conds = [];
  if (tab === "inbox") conds.push(isNull(documents.reviewedAt));
  if (tab === "all") {
    conds.push(isNotNull(documents.reviewedAt));
    if (filters.lifecycle && ["current", "expired", "archived", "voided"].includes(filters.lifecycle)) {
      conds.push(eq(documents.lifecycleStatus, filters.lifecycle as "current"));
    }
  }
  if (tab === "expiring") {
    conds.push(
      isNotNull(documents.reviewedAt),
      eq(documents.lifecycleStatus, "current"),
      isNotNull(documents.expiryDate),
      gte(documents.expiryDate, today),
      lte(documents.expiryDate, plusDays(today, EXPIRING_HORIZON_DAYS)),
    );
  }
  return and(...conds);
}

export async function tabCounts(): Promise<{ inbox: number; expiring: number }> {
  const tz = await timezone();
  const today = ymd(new Date(), tz);
  const [inbox] = await db.select({ n: count() }).from(documents).where(tabWhere("inbox", today));
  const [expiring] = await db.select({ n: count() }).from(documents).where(tabWhere("expiring", today));
  return { inbox: inbox.n, expiring: expiring.n };
}

export async function listDocumentTypes() {
  return db.select({ id: documentTypes.id, name: documentTypes.name }).from(documentTypes).orderBy(asc(documentTypes.name));
}

export async function listDocuments(tab: Tab, filters: ListFilters = {}): Promise<DocRowDto[]> {
  const tz = await timezone();
  const today = ymd(new Date(), tz);

  let rows = await db
    .select()
    .from(documents)
    .where(tabWhere(tab, today, filters))
    .orderBy(tab === "expiring" ? asc(documents.expiryDate) : desc(documents.createdAt))
    .limit(PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const typeLinks = ids.length
    ? await db
        .select({ documentId: documentTypeLinks.documentId, name: documentTypes.name, typeId: documentTypes.id })
        .from(documentTypeLinks)
        .innerJoin(documentTypes, eq(documentTypeLinks.typeId, documentTypes.id))
        .where(inArray(documentTypeLinks.documentId, ids))
    : [];
  if (filters.typeId) {
    const allowed = new Set(typeLinks.filter((l) => l.typeId === filters.typeId).map((l) => l.documentId));
    rows = rows.filter((r) => allowed.has(r.id));
  }
  const ownerLinks = ids.length
    ? await db
        .select({ documentId: documentOwners.documentId, name: owners.name })
        .from(documentOwners)
        .innerJoin(owners, eq(documentOwners.ownerId, owners.id))
        .where(inArray(documentOwners.documentId, ids))
    : [];
  const channels = ids.length
    ? await db
        .select({
          documentId: ingestionEvents.documentId,
          channel: sql<string>`(array_agg(${ingestionEvents.channel} ORDER BY ${ingestionEvents.id}))[1]`,
        })
        .from(ingestionEvents)
        .where(inArray(ingestionEvents.documentId, ids))
        .groupBy(ingestionEvents.documentId)
    : [];

  const typeByDoc = new Map(typeLinks.map((l) => [l.documentId, l.name]));
  const ownerByDoc = new Map(ownerLinks.map((l) => [l.documentId, l.name]));
  const channelByDoc = new Map(channels.map((c) => [c.documentId, c.channel]));

  return Promise.all(
    rows.map(async (doc) => {
      let thumbUrl: string | null = null;
      if (doc.thumbnailKey) {
        try {
          const driver = await getDriverForProvider(doc.storageProvider);
          thumbUrl = await driver.getSignedUrl(doc.thumbnailKey, { ttlSeconds: 600, mime: "image/webp" });
        } catch {
          thumbUrl = null; // tile fallback
        }
      }
      const typeName = typeByDoc.get(doc.id) ?? null;
      return {
        publicId: doc.publicId,
        title: doc.name ?? doc.originalFilename,
        typeName,
        ownerName: ownerByDoc.get(doc.id) ?? null,
        channel: channelByDoc.get(doc.id) ?? null,
        ext: doc.sourceExt,
        thumbUrl,
        chip: chipFor(doc, today),
        data: datastripFor(doc, typeName, today),
        group: groupLabel(doc.createdAt, today, tz),
      };
    }),
  );
}
