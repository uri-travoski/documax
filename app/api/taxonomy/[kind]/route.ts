import { asc, eq } from "drizzle-orm";
import { authenticate, unauthorized } from "@/lib/auth/guards";
import { db } from "@/lib/db";
import { categories, documentTypes, owners, tags, vendors } from "@/lib/db/schema";

type Params = { params: Promise<{ kind: string }> };

// taxonomy is user-accessible, not admin-only (the family curates it).
// "users" = document users (owners table).
const TABLES = { types: documentTypes, categories, tags, users: owners, vendors } as const;

function tableFor(kind: string) {
  return TABLES[kind as keyof typeof TABLES] ?? null;
}

export async function GET(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { kind } = await params;
  const table = tableFor(kind);
  if (!table) return Response.json({ error: "Unknown taxonomy kind." }, { status: 404 });
  const rows = await db
    .select({ publicId: table.publicId, name: table.name })
    .from(table)
    .orderBy(asc(table.name));
  return Response.json(rows);
}

export async function POST(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { kind } = await params;
  const table = tableFor(kind);
  if (!table) return Response.json({ error: "Unknown taxonomy kind." }, { status: 404 });
  const b = await request.json().catch(() => null);
  const name = typeof b?.name === "string" ? b.name.trim() : "";
  if (!name) return Response.json({ error: "Name is required." }, { status: 400 });
  const [row] = await db
    .insert(table)
    .values({ name: kind === "tags" ? name.toLowerCase() : name })
    .onConflictDoNothing({ target: table.name })
    .returning({ publicId: table.publicId, name: table.name });
  if (!row) return Response.json({ error: "Already exists." }, { status: 409 });
  return Response.json(row, { status: 201 });
}

export async function DELETE(request: Request, { params }: Params) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const { kind } = await params;
  const table = tableFor(kind);
  if (!table) return Response.json({ error: "Unknown taxonomy kind." }, { status: 404 });
  const publicId = new URL(request.url).searchParams.get("id");
  if (!publicId) return Response.json({ error: "id query param required." }, { status: 400 });
  const deleted = await db
    .delete(table)
    .where(eq(table.publicId, publicId))
    .returning({ id: table.id });
  if (deleted.length === 0) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ ok: true }); // link rows cascade
}
