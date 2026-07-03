import { authenticate, unauthorized } from "@/lib/auth/guards";
import { API_CATALOG } from "@/lib/api-catalog";

// The API reference, callable by any authenticated principal — including an AI
// Agent with `Authorization: Bearer <key>`, so an agent can discover the API.
export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  return Response.json({ auth: "Authorization: Bearer <key> (AI Agent) or session cookie", groups: API_CATALOG });
}
