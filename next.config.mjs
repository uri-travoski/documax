// Plain JS config: the runtime image prunes devDependencies, so a TS config
// (which needs the typescript package at `next start`) would break in-container.
/** @type {import('next').NextConfig} */

const dev = process.env.NODE_ENV !== "production";

// CSP: 'unsafe-inline' is required for Next's inline bootstrap/hydration and the
// theme-restore script in app/layout.tsx; a nonce-based strict policy would need
// per-request middleware. 'unsafe-eval' + ws: only in dev (Turbopack HMR).
// frame-ancestors 'self' (not 'none') so the same-origin PDF preview iframe over
// /api/files still works while cross-origin clickjacking stays blocked.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "geolocation=(), microphone=(), camera=()" },
];
// HSTS only in production (needs HTTPS at the proxy; would trap plain-HTTP LAN testing).
if (!dev) {
  securityHeaders.push({
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  });
}

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
