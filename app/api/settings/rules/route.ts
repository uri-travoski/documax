import { asc, sql } from "drizzle-orm";
import { requireAdminRequest } from "@/lib/api/admin";
import { db } from "@/lib/db";
import { rules } from "@/lib/db/schema";
import { sanitizeActions, sanitizeConditions } from "@/lib/rules";

function mask(r: typeof rules.$inferSelect) {
  return {
    publicId: r.publicId,
    name: r.name,
    enabled: r.enabled,
    matchLogic: r.matchLogic,
    conditions: r.conditions,
    actions: r.actions,
    hitCount: r.hitCount,
    sortOrder: r.sortOrder,
  };
}

export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const rows = await db.select().from(rules).orderBy(asc(rules.sortOrder), asc(rules.id));
  return Response.json(rows.map(mask));
}

export async function POST(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  if (!name) return Response.json({ error: "Rule name is required." }, { status: 400 });
  const [{ next }] = (await db.execute(sql`SELECT coalesce(max(sort_order), -1) + 1 AS next FROM rules`))
    .rows as [{ next: number }];
  const [row] = await db
    .insert(rules)
    .values({
      name,
      enabled: b.enabled === undefined ? true : Boolean(b.enabled),
      matchLogic: b.matchLogic === "any" ? "any" : "all",
      conditions: sanitizeConditions(b.conditions),
      actions: sanitizeActions(b.actions),
      sortOrder: next,
    })
    .returning();
  return Response.json(mask(row), { status: 201 });
}
