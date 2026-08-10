// Worker-shared module: node: + global fetch only, no next/*, no jose.
// Google Drive (personal account) storage via an OAuth2 refresh token. Files are
// stored in a target folder; the app-generated storageKey is used as the Drive
// file NAME, looked up on read/delete. Drive has no presigned URLs, so
// getSignedUrl returns an HMAC token streamed by app/api/files/gdrive.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SignedUrlOptions, StorageDriver } from "./types";

const DEFAULT_TTL_SECONDS = 300;
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";

function sessionSecret(): string {
  const s = process.env.APP_SESSION_SECRET;
  if (!s) throw new Error("APP_SESSION_SECRET is not set");
  return s;
}
const b64url = (b: Buffer) => b.toString("base64url");
const hmac = (payload: string) => createHmac("sha256", sessionSecret()).update(payload).digest();

export type GDriveToken = { k: string; m?: string; f?: string; exp: number };

export function signGDriveToken(payload: GDriveToken): string {
  const body = b64url(Buffer.from(JSON.stringify(payload), "utf8"));
  return `${body}.${b64url(hmac(body))}`;
}
export function verifyGDriveToken(token: string): GDriveToken | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = hmac(body);
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as GDriveToken;
    if (typeof p.k !== "string" || typeof p.exp !== "number") return null;
    if (p.exp * 1000 < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export type GDriveConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  folderId?: string;
  // Google occasionally rotates the refresh token in the refresh response;
  // persist it or the stored token eventually stops working.
  onRefreshTokenRotated?: (newToken: string) => Promise<void>;
};

// short-lived access-token cache keyed by refresh token
const tokenCache = new Map<string, { token: string; expAt: number }>();

async function accessToken(cfg: GDriveConfig): Promise<string> {
  const hit = tokenCache.get(cfg.refreshToken);
  if (hit && hit.expAt > Date.now() + 30_000) return hit.token;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: cfg.refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) {
    const text = (await res.text()).slice(0, 200);
    if (res.status === 400 && text.includes("invalid_grant")) {
      throw new Error(
        "Google refresh token rejected (invalid_grant). If this recurs weekly, the OAuth consent " +
          "screen is in 'Testing' mode — Google expires its refresh tokens after 7 days. Set the app's " +
          "publishing status to 'In production' (Google Cloud Console → OAuth consent screen), then " +
          "obtain a new refresh token once. Otherwise the token was revoked — generate a new one.",
      );
    }
    throw new Error(`Google token refresh failed (${res.status}): ${text}`);
  }
  const j = (await res.json()) as { access_token: string; expires_in: number; refresh_token?: string };
  tokenCache.set(cfg.refreshToken, { token: j.access_token, expAt: Date.now() + (j.expires_in ?? 3600) * 1000 });
  if (j.refresh_token && j.refresh_token !== cfg.refreshToken) {
    tokenCache.set(j.refresh_token, tokenCache.get(cfg.refreshToken)!);
    tokenCache.delete(cfg.refreshToken);
    cfg.refreshToken = j.refresh_token;
    if (cfg.onRefreshTokenRotated) {
      try {
        await cfg.onRefreshTokenRotated(j.refresh_token);
      } catch {
        // best-effort persistence; the in-memory token still works this run
      }
    }
  }
  return j.access_token;
}

export class GDriveDriver implements StorageDriver {
  provider = "gdrive" as const;
  constructor(private cfg: GDriveConfig) {}

  private async findId(key: string): Promise<string | null> {
    const token = await accessToken(this.cfg);
    const esc = key.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    // Look up by our private marker, not the display name — so lookups survive
    // renaming and never match a file a user dropped into the folder.
    const q = [`appProperties has { key='dmxKey' and value='${esc}' }`, "trashed = false"];
    if (this.cfg.folderId) q.push(`'${this.cfg.folderId}' in parents`);
    const url = `${API}/files?q=${encodeURIComponent(q.join(" and "))}&fields=files(id)&pageSize=1&spaces=drive`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Drive list failed (${res.status})`);
    const j = (await res.json()) as { files?: { id: string }[] };
    return j.files?.[0]?.id ?? null;
  }

  async put(key: string, bytes: Buffer, mime?: string): Promise<void> {
    const token = await accessToken(this.cfg);
    // initial name is the yyyy/uuid key; the worker renames it to a readable
    // name after classification. dmxKey is our private lookup marker.
    const meta = {
      name: key,
      appProperties: { dmxKey: key },
      ...(this.cfg.folderId ? { parents: [this.cfg.folderId] } : {}),
    };
    const boundary = `documax-${randomBytes(8).toString("hex")}`;
    const head = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mime || "application/octet-stream"}\r\n\r\n`;
    const body = Buffer.concat([Buffer.from(head, "utf8"), bytes, Buffer.from(`\r\n--${boundary}--`, "utf8")]);
    const res = await fetch(UPLOAD, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    });
    if (!res.ok) throw new Error(`Drive upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  }

  async get(key: string): Promise<Buffer> {
    const id = await this.findId(key);
    if (!id) throw new Error(`Drive file not found: ${key}`);
    const token = await accessToken(this.cfg);
    const res = await fetch(`${API}/files/${id}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const id = await this.findId(key);
    if (!id) return;
    const token = await accessToken(this.cfg);
    const res = await fetch(`${API}/files/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok && res.status !== 404) throw new Error(`Drive delete failed (${res.status})`);
  }

  async getSignedUrl(key: string, opts: SignedUrlOptions = {}): Promise<string> {
    const token = signGDriveToken({
      k: key,
      m: opts.mime,
      f: opts.filename,
      exp: Math.floor(Date.now() / 1000) + (opts.ttlSeconds ?? DEFAULT_TTL_SECONDS),
    });
    return `/api/files/gdrive?token=${encodeURIComponent(token)}`;
  }

  // rename the Drive file for human browsing; the lookup key (dmxKey) is unchanged
  async setDisplayName(key: string, name: string): Promise<void> {
    const id = await this.findId(key);
    if (!id) return;
    const token = await accessToken(this.cfg);
    const res = await fetch(`${API}/files/${id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(`Drive rename failed (${res.status})`);
  }
}

// verify OAuth creds + folder access (used by the Settings test button)
export async function gdriveTest(cfg: GDriveConfig): Promise<void> {
  const token = await accessToken(cfg);
  const target = cfg.folderId || "root";
  const res = await fetch(`${API}/files/${encodeURIComponent(target)}?fields=id,name`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Drive folder not accessible (${res.status}): ${(await res.text()).slice(0, 200)}`);
}
