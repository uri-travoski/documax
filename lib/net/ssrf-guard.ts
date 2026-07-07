// SSRF egress guard for admin-configured outbound targets (AI base URLs, S3
// endpoints, SMTP/IMAP hosts). Rejects hosts that resolve to private, loopback,
// link-local, or cloud-metadata addresses so a compromised/rogue admin can't
// turn the server into an internal-network / IMDS probe.
//
// Legitimate self-hosted LAN endpoints (internal MinIO, internal mail, a local
// LLM) can opt out with ALLOW_PRIVATE_ENDPOINTS=1. Validation is best-effort at
// save time; it does not by itself defeat DNS rebinding (resolve-public-then-
// rebind-private), which would need connect-time pinning.
import { lookup } from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set(["metadata", "metadata.google.internal"]);

function v4Blocked(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 || // "this" network
    a === 10 || // RFC1918
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local + cloud metadata (169.254.169.254)
    (a === 172 && b >= 16 && b <= 31) || // RFC1918
    (a === 192 && b === 168) || // RFC1918
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    a >= 224 // multicast / reserved
  );
}

function v6Blocked(ip: string): boolean {
  const s = ip.toLowerCase().split("%")[0];
  if (s === "::1" || s === "::") return true;
  if (s.startsWith("fe80")) return true; // link-local
  if (/^f[cd]/.test(s)) return true; // unique-local fc00::/7
  if (s.startsWith("::ffff:")) {
    const tail = s.split(":").pop() ?? "";
    if (net.isIPv4(tail)) return v4Blocked(tail);
  }
  return false;
}

function ipBlocked(ip: string): boolean {
  if (net.isIPv4(ip)) return v4Blocked(ip);
  if (net.isIPv6(ip)) return v6Blocked(ip);
  return true; // unknown format — reject
}

export async function assertPublicHost(host: string): Promise<void> {
  if (process.env.ALLOW_PRIVATE_ENDPOINTS === "1") return;
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h) throw new Error("Missing host");
  if (BLOCKED_HOSTNAMES.has(h) || h.endsWith(".local") || h.endsWith(".internal")) {
    throw new Error("Host is not allowed");
  }
  if (net.isIP(h)) {
    if (ipBlocked(h)) throw new Error("Host points at a private/internal address");
    return;
  }
  let addrs: { address: string }[];
  try {
    addrs = await lookup(h, { all: true });
  } catch {
    throw new Error("Host could not be resolved");
  }
  if (addrs.length === 0 || addrs.some((a) => ipBlocked(a.address))) {
    throw new Error("Host resolves to a private/internal address");
  }
}

export async function assertPublicUrl(rawUrl: string): Promise<void> {
  if (process.env.ALLOW_PRIVATE_ENDPOINTS === "1") return;
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed");
  }
  await assertPublicHost(url.hostname);
}
