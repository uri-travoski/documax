import { eq } from "drizzle-orm";
import { authenticate, forbidden, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { documents, vendors } from "@/lib/db/schema";
import { loadDocDetail } from "@/lib/documents/detail";
import { getDriverForProvider } from "@/lib/storage";
import { matchOrCreateNamed, replaceCategoryLinks, replaceOwnerLinks, replaceTags, replaceTypeLinks } from "@/lib/taxonomy";

type Params = { params: Promise<{ id: string }> };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

async function findByPublicId(publicId: string) {
  const rows = await db.select().from(documents).where(eq(documents.publicId, publicId)).limit(1);
  return rows[0] ?? null;
}

export async function GET(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { id } = await params;
  const detail = await loadDocDetail(id);
  if (!detail) return Response.json({ error: "Document not found." }, { status: 404 });
  return Response.json(detail);
}

// human metadata edits — every AI suggestion is editable the moment it lands
export async function PATCH(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { id } = await params;
  const doc = await findByPublicId(id);
  if (!doc) return Response.json({ error: "Document not found." }, { status: 404 });
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return Response.json({ error: "Invalid body." }, { status: 400 });

  // any manual edit curates the doc — a later Reprocess/Retry must not re-derive
  // AI metadata over these hand-set values
  const set: Partial<typeof documents.$inferInsert> = { updatedAt: new Date(), curatedAt: new Date() };
  if (b.name === null) set.name = null;
  else if (typeof b.name === "string") set.name = b.name.trim() || null;
  if ("vendor" in b) set.vendor = typeof b.vendor === "string" && b.vendor.trim() ? b.vendor.trim() : null;
  for (const field of ["documentDate", "expiryDate"] as const) {
    if (field in b) {
      const v = b[field];
      if (v === null || v === "") set[field] = null;
      else if (typeof v === "string" && DATE_RE.test(v)) set[field] = v;
      else return Response.json({ error: `${field} must be YYYY-MM-DD or null.` }, { status: 400 });
    }
  }
  if ("amount" in b) {
    const v = b.amount;
    if (v === null || v === "") set.amount = null;
    else if (typeof v === "string" && Number.isFinite(Number(v))) set.amount = v;
    else return Response.json({ error: "amount must be a decimal string or null." }, { status: 400 });
  }
  if ("currency" in b) {
    const v = b.currency;
    if (v === null || v === "") set.currency = null;
    else if (typeof v === "string" && /^[A-Za-z]{3}$/.test(v.trim())) set.currency = v.trim().toUpperCase();
    else return Response.json({ error: "currency must be a 3-letter code or null." }, { status: 400 });
  }
  if ("lifecycle" in b) {
    if (["current", "expired", "archived", "voided"].includes(b.lifecycle)) {
      set.lifecycleStatus = b.lifecycle;
    } else return Response.json({ error: "Invalid lifecycle." }, { status: 400 });
  }
  if ("notes" in b) set.notes = typeof b.notes === "string" && b.notes.trim() ? b.notes : null;
  if ("reminderIntervals" in b) {
    const v = b.reminderIntervals;
    if (v === null) set.reminderIntervals = null;
    else if (Array.isArray(v)) {
      const nums = [...new Set(v.filter((n: unknown) => Number.isInteger(n) && (n as number) > 0) as number[])].sort((a, c) => a - c);
      set.reminderIntervals = nums.length ? nums : null;
    } else return Response.json({ error: "reminderIntervals must be an array of positive integers or null." }, { status: 400 });
  }

  await db.update(documents).set(set).where(eq(documents.id, doc.id));
  // a manually-set vendor joins the curated vendor vocabulary too
  if (typeof set.vendor === "string" && set.vendor) {
    await matchOrCreateNamed(vendors, set.vendor).catch(() => {});
  }
  if ("typeIds" in b && Array.isArray(b.typeIds)) {
    await replaceTypeLinks(doc.id, b.typeIds.filter((x: unknown) => Number.isInteger(x)));
  }
  if ("categoryIds" in b && Array.isArray(b.categoryIds)) {
    await replaceCategoryLinks(doc.id, b.categoryIds.filter((x: unknown) => Number.isInteger(x)));
  }
  if ("ownerIds" in b && Array.isArray(b.ownerIds)) {
    await replaceOwnerLinks(doc.id, b.ownerIds.filter((x: unknown) => Number.isInteger(x)));
  }
  if ("tags" in b && Array.isArray(b.tags)) {
    await replaceTags(
      doc.id,
      b.tags.map((t: unknown) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 20),
    );
  }
  return Response.json({ ok: true });
}

// hard delete is admin-only; storage objects are removed best-effort first
export async function DELETE(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.role !== "admin") return forbidden();
  const { id } = await params;
  const doc = await findByPublicId(id);
  if (!doc) return Response.json({ error: "Document not found." }, { status: 404 });
  try {
    const driver = await getDriverForProvider(doc.storageProvider);
    await driver.delete(doc.storageKey);
  } catch (e) {
    console.warn(`[delete] storage cleanup failed for ${doc.publicId}: ${e instanceof Error ? e.message : e}`);
  }
  await db.delete(documents).where(eq(documents.id, doc.id));
  return Response.json({ ok: true });
}
