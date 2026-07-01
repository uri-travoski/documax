// Worker-shared module. AWS SDK v3 is plain CommonJS — static imports are fine.
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl as presign } from "@aws-sdk/s3-request-presigner";
import type { SignedUrlOptions, StorageDriver } from "./types";

const DEFAULT_TTL_SECONDS = 300;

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
    return presign(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentType: opts.mime,
        ResponseContentDisposition: opts.filename
          ? `inline; filename="${opts.filename.replaceAll('"', "")}"`
          : undefined,
      }),
      { expiresIn: opts.ttlSeconds ?? DEFAULT_TTL_SECONDS },
    );
  }
}
