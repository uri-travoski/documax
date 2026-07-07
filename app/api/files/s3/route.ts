import { getDriverForProvider } from "@/lib/storage";
import { verifyS3Token } from "@/lib/storage/s3";
import { fileServeHeaders } from "@/lib/storage/serve-headers";

// Streams an S3/R2 object through the app (same origin as the UI) so previews
// load under the app's CSP and the safe file-serving headers apply — the driver
// hands out an HMAC token this route verifies, same model as gdrive.
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const payload = token ? verifyS3Token(token) : null;
  if (!payload) return Response.json({ error: "Invalid or expired link." }, { status: 403 });
  try {
    const driver = await getDriverForProvider("s3");
    const bytes = await driver.get(payload.k);
    return new Response(new Uint8Array(bytes), { headers: fileServeHeaders(payload.m, payload.f) });
  } catch {
    return Response.json({ error: "File not found." }, { status: 404 });
  }
}
