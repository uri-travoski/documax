// Phase 3 smoke: crypto round-trip, LocalDriver, token integrity/expiry,
// S3Driver against MinIO.
// Usage: APP_ENCRYPTION_KEY=... APP_SESSION_SECRET=... STORAGE_LOCAL_PATH=... \
//        S3_ENDPOINT=http://localhost:9002 npx tsx scripts/storage-smoke.ts
import { CreateBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { decryptSecret, encryptSecret } from "../lib/crypto";
import { LocalDriver, signLocalToken, verifyLocalToken } from "../lib/storage/local";
import { S3Driver } from "../lib/storage/s3";

async function main() {
  // crypto
  const enc = encryptSecret("sk-super-secret");
  if (decryptSecret(enc) !== "sk-super-secret") throw new Error("crypto round-trip failed");
  const tampered = enc.slice(0, -4) + (enc.endsWith("AAAA") ? "BBBB" : "AAAA");
  let tamperCaught = false;
  try {
    decryptSecret(tampered);
  } catch {
    tamperCaught = true;
  }
  if (!tamperCaught) throw new Error("GCM tamper not detected");
  console.log("crypto: round-trip + tamper detection ok");

  // local driver
  const local = new LocalDriver();
  const bytes = Buffer.from("hello documax");
  await local.put("2026/smoke-file.txt", bytes);
  if (!(await local.get("2026/smoke-file.txt")).equals(bytes)) {
    throw new Error("local put/get mismatch");
  }
  const url = await local.getSignedUrl("2026/smoke-file.txt", { mime: "text/plain" });
  const token = decodeURIComponent(url.split("token=")[1]);
  if (verifyLocalToken(token)?.k !== "2026/smoke-file.txt") {
    throw new Error("local token verify failed");
  }
  const [body] = token.split(".");
  if (verifyLocalToken(`${body}.${"A".repeat(43)}`)) throw new Error("forged sig accepted");
  const expired = signLocalToken({ k: "2026/smoke-file.txt", exp: Math.floor(Date.now() / 1000) - 10 });
  if (verifyLocalToken(expired)) throw new Error("expired token accepted");
  let escaped = false;
  try {
    await local.get("../../etc/passwd");
    escaped = true;
  } catch {
    /* expected */
  }
  if (escaped) throw new Error("path traversal not blocked");
  await local.delete("2026/smoke-file.txt");
  console.log("local: put/get/delete, signed token, forgery+expiry+traversal rejected ok");

  // s3 driver vs MinIO
  const endpoint = process.env.S3_ENDPOINT ?? "http://localhost:9002";
  const cfg = {
    endpoint,
    region: "auto",
    bucket: "documax-smoke",
    accessKeyId: "minioadmin",
    secretAccessKey: "minioadmin",
    forcePathStyle: true,
  };
  const raw = new S3Client({
    endpoint,
    region: cfg.region,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
  });
  await raw.send(new CreateBucketCommand({ Bucket: cfg.bucket })).catch((e) => {
    if (!String(e.name).includes("BucketAlready")) throw e;
  });
  const s3 = new S3Driver(cfg);
  await s3.put("2026/smoke-object.txt", bytes, "text/plain");
  if (!(await s3.get("2026/smoke-object.txt")).equals(bytes)) {
    throw new Error("s3 put/get mismatch");
  }
  const presigned = await s3.getSignedUrl("2026/smoke-object.txt", { mime: "text/plain" });
  const res = await fetch(presigned);
  if (!res.ok || (await res.text()) !== "hello documax") {
    throw new Error(`presigned GET failed: ${res.status}`);
  }
  await s3.delete("2026/smoke-object.txt");
  console.log("s3: put/get/delete + presigned GET via MinIO ok");

  console.log("storage smoke passed");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
