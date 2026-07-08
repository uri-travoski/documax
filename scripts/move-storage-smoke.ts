// Move-storage smoke: moveStorage() end-to-end against Local + S3 (MinIO),
// exercising the real settings-backed driver config (not the drivers directly).
// Usage: DATABASE_URL=... APP_ENCRYPTION_KEY=... APP_SESSION_SECRET=... \
//        STORAGE_LOCAL_PATH=... npx tsx scripts/move-storage-smoke.ts
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import type { Job } from "bullmq";
import { createHash, randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { encryptSecret } from "../lib/crypto";
import { db } from "../lib/db";
import { documents } from "../lib/db/schema";
import { getSection, mergeSection } from "../lib/settings";
import { LocalDriver } from "../lib/storage/local";
import { S3Driver } from "../lib/storage/s3";
import type { StorageSettings } from "../lib/storage/types";
import { moveStorage, type MoveOutcome } from "../worker/processors/move-storage";

const N = 12;
const ENDPOINT = process.env.S3_ENDPOINT ?? "http://localhost:9002";
const S3_CFG = {
  endpoint: ENDPOINT,
  region: "auto",
  bucket: "documax-smoke",
  accessKeyId: "minioadmin",
  secretAccessKey: "minioadmin",
  forcePathStyle: true,
};

function fakeJob(source: string, destination: string): Job<{ source: string; destination: string }> {
  return { data: { source, destination }, updateProgress: async () => {} } as unknown as Job<{
    source: string;
    destination: string;
  }>;
}

async function main() {
  // bucket + settings config, same shape the app would store
  const raw = new S3Client({
    endpoint: ENDPOINT,
    region: S3_CFG.region,
    forcePathStyle: true,
    credentials: { accessKeyId: S3_CFG.accessKeyId, secretAccessKey: S3_CFG.secretAccessKey },
  });
  await raw.send(new CreateBucketCommand({ Bucket: S3_CFG.bucket })).catch((e) => {
    if (!String(e.name).includes("BucketAlready")) throw e;
  });
  await mergeSection<StorageSettings>("storage", {
    provider: "local",
    s3: {
      endpoint: S3_CFG.endpoint,
      region: S3_CFG.region,
      bucket: S3_CFG.bucket,
      accessKeyId: S3_CFG.accessKeyId,
      secretAccessKeyEnc: encryptSecret(S3_CFG.secretAccessKey),
      forcePathStyle: true,
    },
  });

  // seed N documents on local, with real bytes on disk
  const local = new LocalDriver();
  const seeded: { id: number; publicId: string; key: string; bytes: Buffer }[] = [];
  for (let i = 0; i < N; i++) {
    const bytes = Buffer.from(`move-storage smoke file #${i} ${randomUUID()}`);
    const key = `2026/smoke-move-${i}-${randomUUID()}.txt`;
    await local.put(key, bytes);
    const [doc] = await db
      .insert(documents)
      .values({
        fileHash: createHash("sha256").update(bytes).digest("hex"),
        originalFilename: `smoke-${i}.txt`,
        mimeType: "text/plain",
        sizeBytes: bytes.length,
        storageProvider: "local",
        storageKey: key,
      })
      .returning({ id: documents.id, publicId: documents.publicId });
    seeded.push({ id: doc.id, publicId: doc.publicId, key, bytes });
  }
  console.log(`seeded ${N} documents on local`);
  const s3 = new S3Driver(S3_CFG);

  try {
    // local -> s3 (aggregate total/moved/failed reflect the WHOLE table, not
    // just our N seeded rows, so assert per-document below rather than on the
    // outcome totals — a shared dev DB may have other local-provider rows)
    const out1 = await moveStorage(fakeJob("local", "s3"));
    assertNoneFailed(out1, seeded);
    for (const doc of seeded) {
      const [row] = await db.select({ storageProvider: documents.storageProvider }).from(documents).where(eq(documents.id, doc.id));
      if (row.storageProvider !== "s3") throw new Error(`doc ${doc.id} storage_provider not updated to s3`);
      const back = await s3.get(doc.key);
      if (!back.equals(doc.bytes)) throw new Error(`doc ${doc.id} bytes mismatch after local->s3`);
      let stillLocal = true;
      try {
        await local.get(doc.key);
      } catch {
        stillLocal = false;
      }
      if (stillLocal) throw new Error(`doc ${doc.id} local copy not cleaned up after move`);
    }
    const afterS3 = await getSection<StorageSettings>("storage");
    if (afterS3.provider !== "s3") throw new Error("active provider did not switch to s3 after move");
    console.log("local -> s3: all rows/bytes/cleanup/active-provider ok");

    // s3 -> local (reverse leg)
    const out2 = await moveStorage(fakeJob("s3", "local"));
    assertNoneFailed(out2, seeded);
    for (const doc of seeded) {
      const [row] = await db.select({ storageProvider: documents.storageProvider }).from(documents).where(eq(documents.id, doc.id));
      if (row.storageProvider !== "local") throw new Error(`doc ${doc.id} storage_provider not updated to local`);
      const back = await local.get(doc.key);
      if (!back.equals(doc.bytes)) throw new Error(`doc ${doc.id} bytes mismatch after s3->local`);
      let stillOnS3 = true;
      try {
        await s3.get(doc.key);
      } catch {
        stillOnS3 = false;
      }
      if (stillOnS3) throw new Error(`doc ${doc.id} s3 copy not cleaned up after move`);
    }
    const afterLocal = await getSection<StorageSettings>("storage");
    if (afterLocal.provider !== "local") throw new Error("active provider did not switch back to local after move");
    console.log("s3 -> local: all rows/bytes/cleanup/active-provider ok");

    // 0-document edge case: nothing is ever on "gdrive" in this fixture, so
    // (unlike local/s3 above) the aggregate total really is 0 here
    const out3 = await moveStorage(fakeJob("gdrive", "s3"));
    assertOutcome(out3, 0, 0, 0);
    const afterEmpty = await getSection<StorageSettings>("storage");
    if (afterEmpty.provider !== "s3") throw new Error("0-document move should still switch active provider");
    console.log("0-document move: no-op completion + active-provider switch ok");
  } finally {
    await db.delete(documents).where(inArray(documents.id, seeded.map((d) => d.id)));
    for (const doc of seeded) {
      await local.delete(doc.key).catch(() => {});
      await s3.delete(doc.key).catch(() => {});
    }
    await mergeSection<StorageSettings>("storage", { provider: "local" });
  }

  console.log("move-storage smoke passed");
  process.exit(0);
}

function assertOutcome(out: MoveOutcome, total: number, moved: number, failed: number) {
  if (out.total !== total || out.moved !== moved || out.failed !== failed) {
    throw new Error(`unexpected outcome: ${JSON.stringify(out)} (expected total=${total} moved=${moved} failed=${failed})`);
  }
}

function assertNoneFailed(out: MoveOutcome, seeded: { publicId: string }[]) {
  const seededIds = new Set(seeded.map((d) => d.publicId));
  const oursFailed = out.errors.filter((e) => seededIds.has(e.publicId));
  if (oursFailed.length > 0) {
    throw new Error(`our seeded documents failed to move: ${JSON.stringify(oursFailed)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
