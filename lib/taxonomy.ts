// Worker-shared module: relative imports only.
// Mapping policy (DESIGN.md §AI providers): tags are create-or-match; types
// and categories are match-only — an unknown suggestion stays unmapped for a
// human to resolve rather than polluting the taxonomy.
import { eq, sql } from "drizzle-orm";
import type { Classification } from "./ai/classify";
import { db } from "./db";
import {
  categories,
  documentCategories,
  documentOwners,
  documentTags,
  documentTypeLinks,
  documentTypes,
  owners,
  tags,
  vendors,
} from "./db/schema";

export async function matchOrCreateTag(name: string): Promise<number> {
  const found = await db
    .select({ id: tags.id })
    .from(tags)
    .where(sql`lower(${tags.name}) = ${name.toLowerCase()}`)
    .limit(1);
  if (found[0]) return found[0].id;
  const inserted = await db
    .insert(tags)
    .values({ name: name.toLowerCase() })
    .onConflictDoNothing({ target: tags.name })
    .returning({ id: tags.id });
  if (inserted[0]) return inserted[0].id;
  const raced = await db
    .select({ id: tags.id })
    .from(tags)
    .where(eq(tags.name, name.toLowerCase()))
    .limit(1);
  return raced[0].id;
}

async function matchByName(
  table: typeof documentTypes | typeof categories | typeof owners | typeof vendors,
  name: string,
): Promise<number | null> {
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(sql`lower(${table.name}) = ${name.toLowerCase()}`)
    .limit(1);
  return rows[0]?.id ?? null;
}

// create-or-match by name (case-insensitive). Rules explicitly assign these,
// so an unknown value is created rather than dropped.
export async function matchOrCreateNamed(
  table: typeof documentTypes | typeof categories | typeof owners | typeof vendors,
  name: string,
): Promise<number> {
  const existing = await matchByName(table, name);
  if (existing) return existing;
  const inserted = await db
    .insert(table)
    .values({ name })
    .onConflictDoNothing({ target: table.name })
    .returning({ id: table.id });
  if (inserted[0]) return inserted[0].id;
  return (await matchByName(table, name))!;
}

// human edits from the detail page: replace semantics
export async function replaceTags(documentId: number, names: string[]): Promise<void> {
  await db.delete(documentTags).where(eq(documentTags.documentId, documentId));
  for (const name of names) {
    const tagId = await matchOrCreateTag(name);
    await db.insert(documentTags).values({ documentId, tagId }).onConflictDoNothing();
  }
}

// types are multi-value (like categories); replace the whole set
export async function replaceTypeLinks(documentId: number, typeIds: number[]): Promise<void> {
  await db.delete(documentTypeLinks).where(eq(documentTypeLinks.documentId, documentId));
  for (const typeId of [...new Set(typeIds)]) {
    await db.insert(documentTypeLinks).values({ documentId, typeId }).onConflictDoNothing();
  }
}

// categories are multi-value; replace the whole set
export async function replaceCategoryLinks(documentId: number, categoryIds: number[]): Promise<void> {
  await db.delete(documentCategories).where(eq(documentCategories.documentId, documentId));
  for (const categoryId of [...new Set(categoryIds)]) {
    await db.insert(documentCategories).values({ documentId, categoryId }).onConflictDoNothing();
  }
}

// document users (owners) are multi-value; replace the whole set
export async function replaceOwnerLinks(documentId: number, ownerIds: number[]): Promise<void> {
  await db.delete(documentOwners).where(eq(documentOwners.documentId, documentId));
  for (const ownerId of [...new Set(ownerIds)]) {
    await db.insert(documentOwners).values({ documentId, ownerId }).onConflictDoNothing();
  }
}

export async function linkTaxonomy(documentId: number, c: Classification): Promise<void> {
  for (const tagName of c.tags) {
    const tagId = await matchOrCreateTag(tagName);
    await db.insert(documentTags).values({ documentId, tagId }).onConflictDoNothing();
  }
  if (c.document_type) {
    const typeId = await matchByName(documentTypes, c.document_type);
    if (typeId) {
      await db.insert(documentTypeLinks).values({ documentId, typeId }).onConflictDoNothing();
    }
  }
  for (const categoryName of c.categories) {
    const categoryId = await matchByName(categories, categoryName);
    if (categoryId) {
      await db.insert(documentCategories).values({ documentId, categoryId }).onConflictDoNothing();
    }
  }
  if (c.owner_hint) {
    const ownerId = await matchByName(owners, c.owner_hint);
    if (ownerId) {
      await db.insert(documentOwners).values({ documentId, ownerId }).onConflictDoNothing();
    }
  }
  // vendor is a free-text field on the document; register it in the curated
  // vendor vocabulary (create-or-match) so the taxonomy list self-populates.
  if (c.vendor) {
    await matchOrCreateNamed(vendors, c.vendor).catch(() => {});
  }
}
