import { sql } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";

// distinct vendor values for the filter autocomplete
export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim();
  const rows = (
    await db.execute(sql`
      SELECT DISTINCT vendor FROM documents
      WHERE vendor IS NOT NULL AND vendor <> ''
        ${q ? sql`AND vendor ILIKE ${"%" + q + "%"}` : sql``}
      ORDER BY vendor
      LIMIT 12
    `)
  ).rows as { vendor: string }[];
  return Response.json(rows.map((r) => r.vendor));
}
