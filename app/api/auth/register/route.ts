import { sql } from "drizzle-orm";
import { clientIp, noteFailure, rateLimitStatus } from "@/lib/auth/ratelimit";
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

  // throttle attempts — the endpoint is public until the first admin exists
  const ip = clientIp(request);
  if ((await rateLimitStatus(`register:ip:${ip}`, 10, 900)) > 0) {
    return Response.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  // SETUP_TOKEN (recommended for any exposed deploy) means the first admin can
  // only be created by someone who knows the operator-set token — this closes
  // the "first anonymous caller becomes admin" land-grab on a fresh instance.
  if (process.env.SETUP_TOKEN) {
    const provided = typeof body?.setupToken === "string" ? body.setupToken : "";
    if (provided !== process.env.SETUP_TOKEN) {
      await noteFailure(`register:ip:${ip}`, 900);
      return Response.json({ error: "Invalid or missing setup token." }, { status: 403 });
    }
  }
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
    // serialize concurrent first-run registrations so exactly one admin is created
    await tx.execute(sql`SELECT pg_advisory_xact_lock(918273645)`);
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
