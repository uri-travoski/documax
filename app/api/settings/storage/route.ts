import { encryptSecret } from "@/lib/crypto";
import { authenticate, forbidden, unauthorized } from "@/lib/auth/guards";
import { assertPublicUrl } from "@/lib/net/ssrf-guard";
import { getSection, mergeSection } from "@/lib/settings";
import type { StorageSettings } from "@/lib/storage/types";

async function requireAdminPrincipal(request: Request) {
  const principal = await authenticate(request);
  if (!principal) return { error: unauthorized() };
  if (principal.role !== "admin") return { error: forbidden() };
  return { principal };
}

// secrets are write-only: GET returns *_set booleans, never ciphertext
export async function GET(request: Request) {
  const { error } = await requireAdminPrincipal(request);
  if (error) return error;
  const s = await getSection<StorageSettings>("storage");
  return Response.json({
    provider: s.provider ?? "local",
    s3: {
      endpoint: s.s3?.endpoint ?? "",
      region: s.s3?.region ?? "",
      bucket: s.s3?.bucket ?? "",
      accessKeyId: s.s3?.accessKeyId ?? "",
      forcePathStyle: s.s3?.forcePathStyle ?? false,
      secretAccessKey_set: Boolean(s.s3?.secretAccessKeyEnc),
    },
    gdrive: {
      clientId: s.gdrive?.clientId ?? "",
      folderId: s.gdrive?.folderId ?? "",
      clientSecret_set: Boolean(s.gdrive?.clientSecretEnc),
      refreshToken_set: Boolean(s.gdrive?.refreshTokenEnc),
    },
  });
}

export async function PUT(request: Request) {
  const { error } = await requireAdminPrincipal(request);
  if (error) return error;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Invalid body." }, { status: 400 });
  }
  const provider = body.provider === "s3" || body.provider === "gdrive" ? body.provider : "local";

  const current = await getSection<StorageSettings>("storage");
  const s3in = body.s3 ?? {};
  if (typeof s3in.endpoint === "string" && s3in.endpoint.trim()) {
    try {
      await assertPublicUrl(s3in.endpoint.trim());
    } catch (e) {
      return Response.json(
        { error: `S3 endpoint rejected: ${e instanceof Error ? e.message : "invalid host"}` },
        { status: 400 },
      );
    }
  }
  const s3 = {
    ...current.s3,
    ...(typeof s3in.endpoint === "string" ? { endpoint: s3in.endpoint.trim() } : {}),
    ...(typeof s3in.region === "string" ? { region: s3in.region.trim() } : {}),
    ...(typeof s3in.bucket === "string" ? { bucket: s3in.bucket.trim() } : {}),
    ...(typeof s3in.accessKeyId === "string" ? { accessKeyId: s3in.accessKeyId.trim() } : {}),
    ...(typeof s3in.forcePathStyle === "boolean" ? { forcePathStyle: s3in.forcePathStyle } : {}),
    // blank secret keeps the stored ciphertext (docs/gotchas.md)
    ...(typeof s3in.secretAccessKey === "string" && s3in.secretAccessKey.length > 0
      ? { secretAccessKeyEnc: encryptSecret(s3in.secretAccessKey) }
      : {}),
  };

  const gin = body.gdrive ?? {};
  const gdrive = {
    ...current.gdrive,
    ...(typeof gin.clientId === "string" ? { clientId: gin.clientId.trim() } : {}),
    ...(typeof gin.folderId === "string" ? { folderId: gin.folderId.trim() } : {}),
    // blank secret keeps the stored ciphertext
    ...(typeof gin.clientSecret === "string" && gin.clientSecret.length > 0
      ? { clientSecretEnc: encryptSecret(gin.clientSecret) }
      : {}),
    ...(typeof gin.refreshToken === "string" && gin.refreshToken.length > 0
      ? { refreshTokenEnc: encryptSecret(gin.refreshToken) }
      : {}),
  };

  await mergeSection<StorageSettings>("storage", {
    provider,
    s3,
    gdrive,
    // choosing local clears any fallback warning
    ...(provider === "local" ? { fallback: null } : {}),
  });
  return Response.json({ ok: true });
}
