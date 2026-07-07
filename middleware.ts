import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// Defense-in-depth CSRF guard on the API: reject an unsafe cross-origin request
// whose Origin doesn't match this host. SameSite=Lax already blocks the
// cross-site cookie; this is the second layer (and covers login CSRF).
// - Bearer (API-key) requests are exempt: not cookie-driven, so not CSRF-able.
// - A missing Origin is allowed: legit server-to-server callers (the Telegram
//   webhook) send none, and SameSite=Lax still protects the cookie case.
export function middleware(request: NextRequest) {
  if (!UNSAFE.has(request.method)) return NextResponse.next();
  if (request.headers.get("authorization")?.startsWith("Bearer ")) return NextResponse.next();

  const origin = request.headers.get("origin");
  if (!origin) return NextResponse.next();

  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return blocked();
  }
  const allowed = new Set<string>();
  const host = request.headers.get("host");
  if (host) allowed.add(host);
  try {
    if (process.env.APP_BASE_URL) allowed.add(new URL(process.env.APP_BASE_URL).host);
  } catch {
    /* ignore a malformed APP_BASE_URL */
  }
  return allowed.has(originHost) ? NextResponse.next() : blocked();
}

function blocked() {
  return NextResponse.json({ error: "Cross-origin request blocked." }, { status: 403 });
}

export const config = {
  // mutations all live under /api/**; keep the file/webhook routes matched too
  // (they're GET / Bearer / no-Origin so they pass through)
  matcher: ["/api/:path*"],
};
