// Worker-shared module: node: imports only, no next/*, no jose. The signed
// "URL" is a relative HMAC token streamed by app/api/files/local (jose is
// banned in worker-compiled code — docs/gotchas.md).
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, normalize, sep } from "node:path";
import type { SignedUrlOptions, StorageDriver } from "./types";

const DEFAULT_TTL_SECONDS = 300;

function root(): string {
  const p = process.env.STORAGE_LOCAL_PATH;
  if (!p) throw new Error("STORAGE_LOCAL_PATH is not set");
  return p;
}

function sessionSecret(): string {
  const s = process.env.APP_SESSION_SECRET;
  if (!s) throw new Error("APP_SESSION_SECRET is not set");
  return s;
}

// keys are app-generated ({yyyy}/{uuid}.{ext}, thumb/...) — reject anything
// that could escape the storage root anyway
function safePath(key: string): string {
  const full = normalize(join(root(), key));
  if (!full.startsWith(normalize(root()) + sep)) {
    throw new Error(`Unsafe storage key: ${key}`);
  }
  return full;
}

export type LocalToken = { k: string; m?: string; f?: string; exp: number };

const b64url = (b: Buffer) => b.toString("base64url");
const hmac = (payload: string) =>
  createHmac("sha256", sessionSecret()).update(payload).digest();

export function signLocalToken(payload: LocalToken): string {
  const body = b64url(Buffer.from(JSON.stringify(payload), "utf8"));
  return `${body}.${b64url(hmac(body))}`;
}

export function verifyLocalToken(token: string): LocalToken | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = hmac(body);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as LocalToken;
    if (typeof payload.k !== "string" || typeof payload.exp !== "number") return null;
    if (payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function localFileStream(key: string) {
  return createReadStream(safePath(key));
}

export class LocalDriver implements StorageDriver {
  provider = "local" as const;

  async put(key: string, bytes: Buffer): Promise<void> {
    const path = safePath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }

  async get(key: string): Promise<Buffer> {
    return readFile(safePath(key));
  }

  async delete(key: string): Promise<void> {
    await rm(safePath(key), { force: true });
  }

  async getSignedUrl(key: string, opts: SignedUrlOptions = {}): Promise<string> {
    const token = signLocalToken({
      k: key,
      m: opts.mime,
      f: opts.filename,
      exp: Math.floor(Date.now() / 1000) + (opts.ttlSeconds ?? DEFAULT_TTL_SECONDS),
    });
    return `/api/files/local?token=${encodeURIComponent(token)}`;
  }
}
