import { redirect } from "next/navigation";
import { verifyApiKey } from "@/lib/auth/api-keys";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";

export type Role = "admin" | "user" | "api_user";

export type Principal =
  | { kind: "user"; user: SessionUser; role: Role }
  | { kind: "api_key"; apiKeyId: number; role: "api_user" };

// server-component guards: redirect() must never be wrapped in a swallowing
// try/catch (docs/gotchas.md)
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

// route-handler auth: session cookie or Authorization: Bearer <api key>;
// returns null (caller responds 401) instead of redirecting
export async function authenticate(request: Request): Promise<Principal | null> {
  const bearer = request.headers.get("authorization");
  if (bearer?.startsWith("Bearer ")) {
    const row = await verifyApiKey(bearer.slice(7));
    return row ? { kind: "api_key", apiKeyId: row.id, role: "api_user" } : null;
  }
  const user = await getSessionUser();
  return user ? { kind: "user", user, role: user.role as Role } : null;
}

export const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
export const forbidden = () =>
  Response.json({ error: "Forbidden" }, { status: 403 });
