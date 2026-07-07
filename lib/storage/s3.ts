// Worker-shared module. AWS SDK v3 is plain CommonJS — static imports are fine.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SignedUrlOptions, StorageDriver } from "./types";

const DEFAULT_TTL_SECONDS = 300;

// S3/R2 does support presigned URLs, but we proxy reads through /api/files/s3
// (same HMAC-token model as local/gdrive) so previews load SAME-ORIGIN — under
// the app's CSP — and the safe file-serving headers apply uniformly.
function sessionSecret(): string {
  const s = process.env.APP_SESSION_SECRET;
  if (!s) throw new Error("APP_SESSION_SECRET is not set");
  return s;
}
const b64url = (b: Buffer) => b.toString("base64url");
const hmac = (payload: string) => createHmac("sha256", sessionSecret()).update(payload).digest();

export type S3Token = { k: string; m?: string; f?: string; exp: number };
export function signS3Token(payload: S3Token): string {
  const body = b64url(Buffer.from(JSON.stringify(payload), "utf8"));
  return `${body}.${b64url(hmac(body))}`;
}
export function verifyS3Token(token: string): S3Token | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = hmac(body);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as S3Token;
    if (typeof p.k !== "string" || typeof p.exp !== "number") return null;
    if (p.exp * 1000 < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export type S3DriverConfig = {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
};

export class S3Driver implements StorageDriver {
  provider = "s3" as const;
  private client: S3Client;
  private bucket: string;

  constructor(config: S3DriverConfig) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint || undefined,
      // R2/MinIO need path-style; AWS proper does not (docs/gotchas.md)
      forcePathStyle: config.forcePathStyle ?? Boolean(config.endpoint),
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      // default CRC32 checksum headers break PutObject on R2/MinIO
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async put(key: string, bytes: Buffer, mime?: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: bytes,
        ContentType: mime,
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    const res = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    if (!res.Body) throw new Error(`Empty S3 response for ${key}`);
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async getSignedUrl(key: string, opts: SignedUrlOptions = {}): Promise<string> {
    const token = signS3Token({
      k: key,
      m: opts.mime,
      f: opts.filename,
      exp: Math.floor(Date.now() / 1000) + (opts.ttlSeconds ?? DEFAULT_TTL_SECONDS),
    });
    return `/api/files/s3?token=${encodeURIComponent(token)}`;
  }
}
