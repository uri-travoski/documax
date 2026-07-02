import { requireAdminRequest } from "@/lib/api/admin";
import { getSection } from "@/lib/settings";
import type { ReembedOutcome } from "@/worker/processors/reembed";

// last re-embed backfill outcome, surfaced in Settings → AI
export async function GET(request: Request) {
  const { error } = await requireAdminRequest(request);
  if (error) return error;
  const outcome = await getSection<ReembedOutcome>("reembed");
  return Response.json(Object.keys(outcome).length ? outcome : null);
}
