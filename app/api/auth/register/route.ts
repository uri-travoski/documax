import { sql } from "drizzle-orm";
import { createSession } from "@/lib/auth/session";
import { hashPassword, passwordProblem } from "@/lib/auth/password";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { seedDefaultRules } from "@/lib/rules";
import { getSection, mergeSection } from "@/lib/settings";

type GeneralSettings = { registrationClosed?: boolean };

export async function POST(request: Request) {
  const general = await getSection<GeneralSettings>("general");
  if (general.registrationClosed) {
    return Response.json({ error: "Registration is closed." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!name || !email.includes("@")) {
    return Response.json({ error: "Name and a valid email are required." }, { status: 400 });
  }
  const problem = passwordProblem(password);
  if (problem) return Response.json({ error: problem }, { status: 400 });

  const passwordHash = await hashPassword(password);
  const user = await db.transaction(async (tx) => {
    const [{ count }] = (await tx.execute(sql`SELECT count(*)::int AS count FROM users`))
      .rows as [{ count: number }];
    if (count > 0) return null; // raced another first-run register
    const [row] = await tx
      .insert(users)
      .values({ name, email, passwordHash, role: "admin" })
      .returning();
    return row;
  });
  if (!user) return Response.json({ error: "Registration is closed." }, { status: 403 });

  await mergeSection<GeneralSettings>("general", { registrationClosed: true });
  // ship a fresh instance with the built-in rules (non-fatal)
  await seedDefaultRules().catch((e) => console.warn(`[register] rule seed skipped: ${e instanceof Error ? e.message : e}`));
  await createSession(user.id);
  return Response.json(
    { publicId: user.publicId, name: user.name, email: user.email, role: user.role },
    { status: 201 },
  );
}
