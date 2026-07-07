import { authenticate, unauthorized } from "@/lib/auth/guards";
import { DEFAULT_MAX_SIZE, ingestFile } from "@/lib/ingest";

const MAX_FILES = 50;
const MAX_REQUEST_BYTES = DEFAULT_MAX_SIZE * 5; // a handful of max-size files per request

// POST /api/documents — multipart upload, one result per file
export async function POST(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return unauthorized();

  // fast-reject before request.formData() buffers the whole body into memory
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_REQUEST_BYTES) {
    return Response.json({ error: "Upload too large." }, { status: 413 });
  }

  const form = await request.formData().catch(() => null);
  if (!form) return Response.json({ error: "Expected multipart form data." }, { status: 400 });
  const files = [...form.getAll("files"), ...form.getAll("file")].filter(
    (f): f is File => f instanceof File,
  );
  if (files.length === 0) {
    return Response.json({ error: "No files in request." }, { status: 400 });
  }
  if (files.length > MAX_FILES) {
    return Response.json({ error: `Too many files in one request (max ${MAX_FILES}).` }, { status: 413 });
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    undefined;

  const results = [];
  for (const file of files) {
    if (file.size > DEFAULT_MAX_SIZE) {
      results.push({ filename: file.name, kind: "rejected", reason: "File exceeds the maximum size." });
      continue;
    }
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
