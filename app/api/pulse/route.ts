import { sql } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";

// Tiny change-signal for live list updates. One aggregate query (count +
// latest change); the client polls this and only triggers a full refresh when
// the value changes — so the expensive re-render happens on real changes
// (new file arrived, status changed), not on every poll.
export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const [row] = (
    await db.execute(sql`SELECT count(*)::int AS n, coalesce(max(updated_at), 'epoch') AS m FROM documents`)
  ).rows as { n: number; m: string }[];
  return Response.json(
    { v: `${row.n}:${row.m}` },
    { headers: { "Cache-Control": "no-store" } },
  );
}
