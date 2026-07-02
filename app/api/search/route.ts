import { authenticate, unauthorized } from "@/lib/auth/guards";
import { searchDocuments } from "@/lib/search";

export async function GET(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();
  const q = new URL(request.url).searchParams.get("q") ?? "";
  const { results, semantic } = await searchDocuments(q);
  return Response.json({ results, semantic });
}
