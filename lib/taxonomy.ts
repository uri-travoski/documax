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
  table: typeof documentTypes | typeof categories | typeof owners,
  name: string,
): Promise<number | null> {
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(sql`lower(${table.name}) = ${name.toLowerCase()}`)
    .limit(1);
  return rows[0]?.id ?? null;
}

// human edits from the detail page: replace semantics
export async function replaceTags(documentId: number, names: string[]): Promise<void> {
  await db.delete(documentTags).where(eq(documentTags.documentId, documentId));
  for (const name of names) {
    const tagId = await matchOrCreateTag(name);
    await db.insert(documentTags).values({ documentId, tagId }).onConflictDoNothing();
  }
}

export async function replaceTypeLink(documentId: number, typeId: number | null): Promise<void> {
  await db.delete(documentTypeLinks).where(eq(documentTypeLinks.documentId, documentId));
  if (typeId) {
    await db.insert(documentTypeLinks).values({ documentId, typeId }).onConflictDoNothing();
  }
}

export async function replaceCategoryLink(documentId: number, categoryId: number | null): Promise<void> {
  await db.delete(documentCategories).where(eq(documentCategories.documentId, documentId));
  if (categoryId) {
    await db.insert(documentCategories).values({ documentId, categoryId }).onConflictDoNothing();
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
  if (c.category) {
    const categoryId = await matchByName(categories, c.category);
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
}
