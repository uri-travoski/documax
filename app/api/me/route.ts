import { authenticate, unauthorized } from "@/lib/auth/guards";

export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  if (principal.kind === "api_key") {
    return Response.json({ kind: "api_key", role: principal.role });
  }
  const { publicId, name, email, role } = principal.user;
  return Response.json({ kind: "user", publicId, name, email, role });
}
