import { eq } from "drizzle-orm";
import { verifyPassword } from "@/lib/auth/password";
import { clientIp, noteFailure, rateLimitStatus } from "@/lib/auth/ratelimit";
import { createSession } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";

const LOGIN_MAX = 10; // failures per window, per IP and per email
const LOGIN_WINDOW = 900; // 15 minutes

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) {
    return Response.json({ error: "Email and password are required." }, { status: 400 });
  }

  // brute-force throttle: block if either the IP or the email is over the limit
  const ip = clientIp(request);
  const retry = Math.max(
    await rateLimitStatus(`login:ip:${ip}`, LOGIN_MAX, LOGIN_WINDOW),
    await rateLimitStatus(`login:email:${email}`, LOGIN_MAX, LOGIN_WINDOW),
  );
  if (retry > 0) {
    return Response.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429, headers: { "Retry-After": String(retry) } },
    );
  }

  const rows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const user = rows[0];
  // verify against a constant hash on miss so timing doesn't reveal which emails exist
  const ok = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyPassword(password, "$2b$12$C6UzMDM.H6dfI/f/IKcEeO7ZDBQCPGqAY6dCk1jVnwSyxwzYQU0dO").then(() => false);
  if (!ok || !user) {
    await noteFailure(`login:ip:${ip}`, LOGIN_WINDOW);
    await noteFailure(`login:email:${email}`, LOGIN_WINDOW);
    return Response.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  await createSession(user.id);
  return Response.json({
    publicId: user.publicId,
    name: user.name,
    email: user.email,
    role: user.role,
  });
}
