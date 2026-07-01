import { Readable } from "node:stream";
import { localFileStream, verifyLocalToken } from "@/lib/storage/local";

// the HMAC token is the sole gate: integrity- and expiry-protected, so the
// URL is shareable for its TTL like a real presigned URL
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const payload = token ? verifyLocalToken(token) : null;
  if (!payload) {
    return Response.json({ error: "Invalid or expired link." }, { status: 403 });
  }
  try {
    const stream = Readable.toWeb(localFileStream(payload.k)) as ReadableStream;
    return new Response(stream, {
      headers: {
        "Content-Type": payload.m ?? "application/octet-stream",
        ...(payload.f
          ? { "Content-Disposition": `inline; filename="${payload.f.replaceAll('"', "")}"` }
          : {}),
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return Response.json({ error: "File not found." }, { status: 404 });
  }
}
