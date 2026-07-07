# Security — re-harden before production

During LAN testing over plain HTTP, two settings were deliberately relaxed.
**Both must be reverted before this instance is exposed to production.** Work
through the checklist below.

## 1. `COOKIE_INSECURE` — the session cookie was allowed over plain HTTP

**What was changed.** `COOKIE_INSECURE=1` was added to the test `.env`. The app
(`lib/auth/session.ts`) normally sets the session cookie with the `Secure`
attribute in production, which browsers refuse to send over plain `http://` on
any non-`localhost` host — so login could not work over the LAN without this.

**Why it is unsafe in production.** Without `Secure`, the session cookie can be
transmitted over an unencrypted connection and captured by anyone on the
network path (session hijacking).

**How to revert.**
- Remove the `COOKIE_INSECURE` line from `.env` (or set `COOKIE_INSECURE=0`).
- Recreate the stack: `docker compose up -d`.
- Verify: `curl -si -X POST https://<host>/api/auth/login -H 'Content-Type: application/json' -d '{"email":"...","password":"..."}' | grep -i set-cookie`
  — the `Set-Cookie` line **must** contain `Secure`.

`COOKIE_INSECURE` only takes effect when explicitly set to `1`; leaving it unset
is the safe default.

## 2. `APP_BASE_URL` pointed at a plain-HTTP LAN address

**What was changed.** `APP_BASE_URL` was set to `http://192.168.68.53:3998` (a
LAN IP over plain HTTP) so signed links and the Telegram webhook resolve to the
reachable test host.

**Why it must change.** `APP_BASE_URL` is the public origin used for signed file
links and Telegram webhook registration. In production it must be your real
**HTTPS** domain; Telegram in particular rejects webhook registration against a
non-resolvable or non-HTTPS host.

**How to revert.**
- Set `APP_BASE_URL=https://docs.yourdomain.com` in `.env`.
- Recreate the stack and re-register the Telegram webhook (Settings → Telegram →
  Register webhook) if Telegram ingestion is used.

## Production hardening checklist

- [ ] `COOKIE_INSECURE` removed / `0`; `Set-Cookie` shows `Secure`.
- [ ] `APP_BASE_URL` is your real `https://` domain.
- [ ] **TLS terminated at a reverse proxy** (Nginx Proxy Manager, Caddy,
      Traefik…) in front of the `app` service — the app speaks plain HTTP on
      `:3000` internally; the proxy provides HTTPS. This is what makes the
      `Secure` cookie deliverable.
- [ ] Do **not** publish the app port directly to the internet; put the reverse
      proxy in front and, if the app port is published at all, keep it on the
      loopback/private interface. `APP_BIND` defaults to `127.0.0.1` — leave it.
- [ ] `SETUP_TOKEN` is set (or the admin account is already registered) **before**
      the port is exposed — otherwise the first anonymous visitor can register as
      admin. First-run signup requires the matching `setupToken` when this is set.
- [ ] `ALLOW_PRIVATE_ENDPOINTS` is unset — it disables the SSRF egress guard that
      blocks admin-configured AI/S3/SMTP/IMAP hosts from pointing at internal
      addresses and cloud metadata. Set it only on a trusted LAN self-host.
- [ ] Rotate the test admin password (`admin@documax.test` /
      `documax-test-2026` was a known throwaway) — set a strong one under
      Settings → Account, and use a real admin email.
- [ ] `APP_ENCRYPTION_KEY` and `APP_SESSION_SECRET` are strong, unique, and
      backed up (losing `APP_ENCRYPTION_KEY` means re-entering every stored
      secret). Do not reuse the test values.
- [ ] `POSTGRES_PASSWORD` is strong and matches inside `DATABASE_URL`.
- [ ] Postgres stays loopback-only (`127.0.0.1:5432`, the compose default) — not
      exposed to the network.
- [ ] Host firewall allows only the proxy's ports (typically 80/443); the raw
      `APP_PORT` is not open to untrusted networks.
- [ ] Back up `POSTGRES_PATH`, `REDIS_PATH`, and `DOCUMENTS_PATH`.

## Reference

- Cookie flag: `lib/auth/session.ts` (`createSession`).
- Deployment model and TLS expectation: `README.md` and `DESIGN.md` (§Deployment).
