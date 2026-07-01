import { authenticate, unauthorized } from "@/lib/auth/guards";
import { ingestFile } from "@/lib/ingest";

// POST /api/documents — multipart upload, one result per file
export async function POST(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();

  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "Expected multipart form data." }, { status: 400 });
  const files = [...form.getAll("files"), ...form.getAll("file")].filter(
    (f): f is File => f instanceof File,
  );
  if (files.length === 0) {
    return Response.json({ error: "No files in request." }, { status: 400 });
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    undefined;

  const results = [];
  for (const file of files) {
    const result = await ingestFile({
      bytes: Buffer.from(await file.arrayBuffer()),
      filename: file.name,
      mimeType: file.type || undefined,
      channel: "web",
      provenance: {
        ip,
        userId: principal.kind === "user" ? principal.user.id : undefined,
        apiKeyId: principal.kind === "api_key" ? principal.apiKeyId : undefined,
      },
    });
    results.push({ filename: file.name, ...result });
  }
  const anyCreated = results.some((r) => r.kind === "created");
  return Response.json({ results }, { status: anyCreated ? 201 : 200 });
}
