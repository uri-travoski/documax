import { getDriverForProvider } from "@/lib/storage";
import { verifyGDriveToken } from "@/lib/storage/gdrive";

// Streams a Google Drive file through the app. Drive has no presigned URLs, so
// the driver's getSignedUrl hands out an HMAC token that this route verifies,
// then downloads + relays the bytes using the stored OAuth credentials.
export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const payload = token ? verifyGDriveToken(token) : null;
  if (!payload) return Response.json({ error: "Invalid or expired link." }, { status: 403 });
  try {
    const driver = await getDriverForProvider("gdrive");
    const bytes = await driver.get(payload.k);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": payload.m ?? "application/octet-stream",
        ...(payload.f ? { "Content-Disposition": `inline; filename="${payload.f.replaceAll('"', "")}"` } : {}),
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return Response.json({ error: "File not found." }, { status: 404 });
  }
}
