import { sql } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";

// distinct vendor values for the filter autocomplete
export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  // union the values seen on documents with the curated vendor vocabulary
  const rows = (
    await db.execute(sql`
      SELECT name AS vendor FROM (
        SELECT DISTINCT vendor AS name FROM documents WHERE vendor IS NOT NULL AND vendor <> ''
        UNION
        SELECT name FROM vendors
      ) v
      ${q ? sql`WHERE name ILIKE ${"%" + q + "%"}` : sql``}
      ORDER BY name
      LIMIT 12
    `)
  ).rows as { vendor: string }[];
  return Response.json(rows.map((r) => r.vendor));
}
