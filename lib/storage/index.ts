// Worker-shared module: relative imports only (no @/ alias — the worker
// compiles lib/** as CommonJS without Next's path mapping).
import { decryptSecret, encryptSecret } from "../crypto";
import { getSection, mergeSection } from "../settings";
import { GDriveDriver } from "./gdrive";
import { LocalDriver } from "./local";
import { S3Driver } from "./s3";
import type { StorageDriver, StorageSettings } from "./types";

async function buildGDriveDriver(): Promise<GDriveDriver> {
  const { gdrive } = await getSection<StorageSettings>("storage");
  if (!gdrive?.clientId || !gdrive.clientSecretEnc || !gdrive.refreshTokenEnc) {
    throw new Error("Google Drive storage is not configured (Settings → Storage)");
  }
  return new GDriveDriver({
    clientId: gdrive.clientId,
    clientSecret: decryptSecret(gdrive.clientSecretEnc),
    refreshToken: decryptSecret(gdrive.refreshTokenEnc),
    folderId: gdrive.folderId,
    onRefreshTokenRotated: async (newToken) => {
      const current = await getSection<StorageSettings>("storage");
      await mergeSection<StorageSettings>("storage", {
        gdrive: { ...current.gdrive, refreshTokenEnc: encryptSecret(newToken) },
      });
    },
  });
}

async function buildS3Driver(): Promise<S3Driver> {
  const { s3 } = await getSection<StorageSettings>("storage");
  if (!s3?.bucket || !s3.accessKeyId || !s3.secretAccessKeyEnc) {
    throw new Error("S3 storage is not configured (Settings → Storage)");
  }
  return new S3Driver({
    endpoint: s3.endpoint,
    region: s3.region || "auto",
    bucket: s3.bucket,
    accessKeyId: s3.accessKeyId,
    secretAccessKey: decryptSecret(s3.secretAccessKeyEnc),
    forcePathStyle: s3.forcePathStyle,
  });
}

// for NEW uploads: the currently selected backend
export async function getActiveDriver(): Promise<StorageDriver> {
  const { provider } = await getSection<StorageSettings>("storage");
  if (provider === "s3") return buildS3Driver();
  if (provider === "gdrive") return buildGDriveDriver();
  return new LocalDriver();
}

// for READS: each document remembers its own backend, so a storage-setting
// change never strands existing files
export async function getDriverForProvider(provider: string): Promise<StorageDriver> {
  if (provider === "local") return new LocalDriver();
  if (provider === "s3") return buildS3Driver();
  if (provider === "gdrive") return buildGDriveDriver();
  throw new Error(`Unknown storage provider: ${provider}`);
}
