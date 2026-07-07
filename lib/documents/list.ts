// Next-side list queries + row DTOs for the three tabs.
import { and, count, desc, asc, eq, gte, inArray, isNull, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  categories,
  documentCategories,
  documentOwners,
  documents,
  documentTypeLinks,
  documentTypes,
  ingestionEvents,
  owners,
} from "@/lib/db/schema";
import { getSection } from "@/lib/settings";

export type StatusTone = "processing" | "processed" | "rules" | "failed" | "expired" | "muted";

export type DocRowDto = {
  publicId: string;
  title: string;
  amountLabel: string | null;
  typeNames: string[];
  categoryNames: string[];
  userName: string | null;
  channel: string | null;
  ext: string | null;
  status: { label: string; tone: StatusTone };
  confidence: number | null;
  data: { k: string; v: string; accent?: boolean }[];
  group: string;
};

const CURRENCY_SYMBOL: Record<string, string> = {
  AUD: "$", USD: "$", NZD: "$", CAD: "$", SGD: "$", HKD: "$",
  EUR: "€", GBP: "£", JPY: "¥", CNY: "¥", INR: "₹",
};
export function amountLabelFor(amount: string | null, currency: string | null): string | null {
  if (!amount) return null;
  const sym = currency ? (CURRENCY_SYMBOL[currency] ?? `${currency} `) : "$";
  return `${sym}${amount}`;
}

export type Tab = "inbox" | "all" | "expiring";
export type ListFilters = {
  lifecycle?: string;
  types?: string[];
  categories?: string[];
  users?: string[];
  vendor?: string;
  amountMin?: number;
  amountMax?: number;
  dateFrom?: string;
  dateTo?: string;
};

const EXPIRING_HORIZON_DAYS = 60;
export const PAGE_SIZE = 100;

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

// Status is coloured TEXT (not a chip). "Needs review" is intentionally not a
// status — it's the default for every inbox document. ("Rules applied" is
// reserved for the post-v1 rules engine and never fires yet.)
function statusTextFor(doc: typeof documents.$inferSelect): { label: string; tone: StatusTone } {
  const ruled = doc.rulesAppliedAt != null;
  if (doc.processingStatus === "failed_ai" || doc.processingStatus === "failed_ingestion") {
    return { label: ruled ? "Failed + Rules applied" : "Failed", tone: "failed" };
  }
  if (doc.processingStatus !== "ai_processed") return { label: "Processing", tone: "processing" };
  if (doc.lifecycleStatus === "expired") return { label: "Expired", tone: "expired" };
  if (doc.lifecycleStatus === "archived") return { label: "Archived", tone: "muted" };
  if (doc.lifecycleStatus === "voided") return { label: "Voided", tone: "muted" };
  if (ruled) return { label: "Rules applied", tone: "rules" };
  return { label: "Processed", tone: "processed" };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "2026-07-02" -> "02-Jul-2026"
function fmtDate(ymdStr: string): string {
  const [y, m, d] = ymdStr.split("-");
  const mi = Number(m) - 1;
  return mi >= 0 && mi < 12 ? `${d}-${MONTHS[mi]}-${y}` : ymdStr;
}

// The right-hand strip shows DATES only. Inbox shows the document date only;
// All Documents / Expiring also show the expiry date (highlighted) when set.
function datastripFor(doc: typeof documents.$inferSelect, tab: Tab, today: string) {
  const cols: { k: string; v: string; accent?: boolean }[] = [];
  if (tab !== "inbox" && doc.expiryDate) {
    cols.push({
      k: "expires",
      v: fmtDate(doc.expiryDate),
      accent: daysBetween(today, doc.expiryDate) <= 30,
    });
  }
  if (doc.documentDate) cols.push({ k: "date", v: fmtDate(doc.documentDate) });
  return cols;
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

// EXISTS subquery: document is linked to any of the given names in a
// link-table + taxonomy-table pair (case-insensitive).
function linkedToAny(linkCol: string, linkTable: string, taxTable: string, names: string[]) {
  const inList = sql.join(names.map((n) => sql`${n.toLowerCase()}`), sql`, `);
  return sql`EXISTS (SELECT 1 FROM ${sql.raw(linkTable)} lk JOIN ${sql.raw(taxTable)} tx ON tx.id = lk.${sql.raw(linkCol)}
    WHERE lk.document_id = ${documents.id} AND lower(tx.name) IN (${inList}))`;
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
  // metadata filters (apply on any tab)
  if (filters.vendor) conds.push(sql`${documents.vendor} ILIKE ${"%" + filters.vendor + "%"}`);
  if (filters.amountMin != null) conds.push(sql`${documents.amount} >= ${filters.amountMin}`);
  if (filters.amountMax != null) conds.push(sql`${documents.amount} <= ${filters.amountMax}`);
  if (filters.dateFrom) conds.push(gte(documents.documentDate, filters.dateFrom));
  if (filters.dateTo) conds.push(lte(documents.documentDate, filters.dateTo));
  if (filters.types?.length) conds.push(linkedToAny("type_id", "document_type_links", "document_types", filters.types));
  if (filters.categories?.length) conds.push(linkedToAny("category_id", "document_categories", "categories", filters.categories));
  if (filters.users?.length) conds.push(linkedToAny("owner_id", "document_owners", "owners", filters.users));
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

// Total rows matching a tab + filters (for pagination). Same `tabWhere` as the
// list, so page count and export count agree.
export async function countDocuments(tab: Tab, filters: ListFilters = {}): Promise<number> {
  const tz = await timezone();
  const today = ymd(new Date(), tz);
  const [row] = await db.select({ n: count() }).from(documents).where(tabWhere(tab, today, filters));
  return row.n;
}

export async function listDocuments(tab: Tab, filters: ListFilters = {}, page = 1): Promise<DocRowDto[]> {
  const tz = await timezone();
  const today = ymd(new Date(), tz);

  const rows = await db
    .select()
    .from(documents)
    .where(tabWhere(tab, today, filters))
    .orderBy(tab === "expiring" ? asc(documents.expiryDate) : desc(documents.createdAt))
    .limit(PAGE_SIZE)
    .offset((Math.max(1, page) - 1) * PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const typeLinks = ids.length
    ? await db
        .select({ documentId: documentTypeLinks.documentId, name: documentTypes.name })
        .from(documentTypeLinks)
        .innerJoin(documentTypes, eq(documentTypeLinks.typeId, documentTypes.id))
        .where(inArray(documentTypeLinks.documentId, ids))
    : [];
  const categoryLinks = ids.length
    ? await db
        .select({ documentId: documentCategories.documentId, name: categories.name })
        .from(documentCategories)
        .innerJoin(categories, eq(documentCategories.categoryId, categories.id))
        .where(inArray(documentCategories.documentId, ids))
        .orderBy(asc(categories.name))
    : [];
  const ownerLinks = ids.length
    ? await db
        .select({ documentId: documentOwners.documentId, name: owners.name })
        .from(documentOwners)
        .innerJoin(owners, eq(documentOwners.ownerId, owners.id))
        .where(inArray(documentOwners.documentId, ids))
        .orderBy(asc(owners.name))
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

  const typesByDoc = new Map<number, string[]>();
  for (const l of typeLinks) typesByDoc.set(l.documentId, [...(typesByDoc.get(l.documentId) ?? []), l.name]);
  const catsByDoc = new Map<number, string[]>();
  for (const l of categoryLinks) catsByDoc.set(l.documentId, [...(catsByDoc.get(l.documentId) ?? []), l.name]);
  // one document user per row (the first, alphabetically) — the list stays scannable
  const userByDoc = new Map<number, string>();
  for (const l of ownerLinks) if (!userByDoc.has(l.documentId)) userByDoc.set(l.documentId, l.name);
  const channelByDoc = new Map(channels.map((c) => [c.documentId, c.channel]));

  return rows.map((doc) => {
    return {
      publicId: doc.publicId,
      title: doc.name ?? doc.originalFilename,
      amountLabel: amountLabelFor(doc.amount, doc.currency),
      typeNames: typesByDoc.get(doc.id) ?? [],
      categoryNames: catsByDoc.get(doc.id) ?? [],
      userName: userByDoc.get(doc.id) ?? null,
      channel: channelByDoc.get(doc.id) ?? null,
      ext: doc.sourceExt,
      status: statusTextFor(doc),
      confidence: doc.aiConfidence,
      data: datastripFor(doc, tab, today),
      group: groupLabel(doc.createdAt, today, tz),
    };
  });
}

// Flat, raw-value rows for CSV export. Same `tabWhere` filters as the list (so
// the export matches exactly what the user is looking at) but NO 100-row cap —
// exporting a filtered set that spills past a page must not silently truncate.
export type ExportRow = {
  name: string;
  type: string;
  categories: string;
  owners: string;
  vendor: string;
  documentDate: string;
  expiryDate: string;
  amount: string;
  currency: string;
  channel: string;
  status: string;
  publicId: string;
};

export async function listDocumentsForExport(tab: Tab, filters: ListFilters = {}): Promise<ExportRow[]> {
  const tz = await timezone();
  const today = ymd(new Date(), tz);

  const rows = await db
    .select()
    .from(documents)
    .where(tabWhere(tab, today, filters))
    .orderBy(tab === "expiring" ? asc(documents.expiryDate) : desc(documents.createdAt));

  const ids = rows.map((r) => r.id);
  if (ids.length === 0) return [];

  const typeLinks = await db
    .select({ documentId: documentTypeLinks.documentId, name: documentTypes.name })
    .from(documentTypeLinks)
    .innerJoin(documentTypes, eq(documentTypeLinks.typeId, documentTypes.id))
    .where(inArray(documentTypeLinks.documentId, ids));
  const categoryLinks = await db
    .select({ documentId: documentCategories.documentId, name: categories.name })
    .from(documentCategories)
    .innerJoin(categories, eq(documentCategories.categoryId, categories.id))
    .where(inArray(documentCategories.documentId, ids))
    .orderBy(asc(categories.name));
  const ownerLinks = await db
    .select({ documentId: documentOwners.documentId, name: owners.name })
    .from(documentOwners)
    .innerJoin(owners, eq(documentOwners.ownerId, owners.id))
    .where(inArray(documentOwners.documentId, ids))
    .orderBy(asc(owners.name));
  const channels = await db
    .select({
      documentId: ingestionEvents.documentId,
      channel: sql<string>`(array_agg(${ingestionEvents.channel} ORDER BY ${ingestionEvents.id}))[1]`,
    })
    .from(ingestionEvents)
    .where(inArray(ingestionEvents.documentId, ids))
    .groupBy(ingestionEvents.documentId);

  const typesByDoc = new Map<number, string[]>();
  for (const l of typeLinks) typesByDoc.set(l.documentId, [...(typesByDoc.get(l.documentId) ?? []), l.name]);
  const catsByDoc = new Map<number, string[]>();
  for (const l of categoryLinks) catsByDoc.set(l.documentId, [...(catsByDoc.get(l.documentId) ?? []), l.name]);
  const ownersByDoc = new Map<number, string[]>();
  for (const l of ownerLinks) ownersByDoc.set(l.documentId, [...(ownersByDoc.get(l.documentId) ?? []), l.name]);
  const channelByDoc = new Map(channels.map((c) => [c.documentId, c.channel]));

  return rows.map((doc) => ({
    name: doc.name ?? doc.originalFilename,
    type: (typesByDoc.get(doc.id) ?? []).join("; "),
    categories: (catsByDoc.get(doc.id) ?? []).join("; "),
    owners: (ownersByDoc.get(doc.id) ?? []).join("; "),
    vendor: doc.vendor ?? "",
    documentDate: doc.documentDate ?? "",
    expiryDate: doc.expiryDate ?? "",
    amount: doc.amount ?? "",
    currency: doc.currency ?? "",
    channel: channelByDoc.get(doc.id) ?? "",
    status: statusTextFor(doc).label,
    publicId: doc.publicId,
  }));
}
