export type StorageProvider = "local" | "s3" | "gdrive";

export type SignedUrlOptions = {
  ttlSeconds?: number;
  mime?: string;
  filename?: string;
};

export interface StorageDriver {
  provider: StorageProvider;
  put(key: string, bytes: Buffer, mime?: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  // local returns a relative HMAC-token URL; s3 a real presigned URL
  getSignedUrl(key: string, opts?: SignedUrlOptions): Promise<string>;
}

export type S3Settings = {
  endpoint?: string;
  region?: string;
  bucket?: string;
  accessKeyId?: string;
  secretAccessKeyEnc?: string; // AES-256-GCM, never returned by the API
  forcePathStyle?: boolean;
};

// Google Drive, personal account (OAuth2 refresh token). Files live in a target
// folder; the app storageKey is the Drive file name.
export type GDriveSettings = {
  clientId?: string;
  clientSecretEnc?: string; // AES-256-GCM, never returned by the API
  refreshTokenEnc?: string; // AES-256-GCM, never returned by the API
  folderId?: string; // target folder id ("root" if blank)
};

export type StorageSettings = {
  provider?: StorageProvider;
  s3?: S3Settings;
  gdrive?: GDriveSettings;
};
