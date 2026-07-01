# DocuMax — Build plan

Source of truth for product/UX/system decisions: `../DESIGN.md`. Inherited traps:
`gotchas.md` (binding). Each phase must build, run, and pass its verify line before the
next starts.

## Phase 0 — Scaffold
Next.js (App Router, TS) + Tailwind v4 with the DESIGN.md tokens as `@theme` CSS
variables; fonts (Noto Sans, Bricolage Grotesque, JetBrains Mono via `next/font`);
`docker-compose.yml` (app, worker, postgres `pgvector/pgvector:pg18`, redis:7,
IPv4-first `NODE_OPTIONS`, `/var/lib/postgresql` mount); `.env.example`; placeholder
page on the canvas tokens.
**Verify:** `npm run build` passes; dev server serves the page; compose config validates.

## Phase 1 — Schema
Full Drizzle schema per DESIGN.md data model; migration 0000 enables pgvector before the
schema migration; loopback-published postgres for host tooling.
**Verify:** `drizzle-kit migrate` against compose postgres; smoke insert/select.

## Phase 2 — Auth
First-run signup creates admin then registration closes; sessions (HTTP-only cookie);
roles admin/user/api_user in one shared guard; hashed Bearer API keys (shown once);
login / signup / forgot-password screens from the prototype.
**Verify:** register → login → logout; second register 403; API key round-trip.

## Phase 3 — Storage & settings
`StorageDriver` local + S3 (checksum + presign gotchas); AES-256-GCM secret storage;
settings sections with merge-on-PUT and write-only secrets; per-document
provider/key columns honored.
**Verify:** put/get/signed-URL on both drivers (MinIO for S3); secret never returned.

## Phase 4 — Ingestion core
`ingestFile()`: configurable junk filter → SHA-256 → dedup (re-arrival = ingestion_event
only) → store → enqueue `jobId=doc-<id>`; upload API + drag-drop modal; worker skeleton
with guarded claim.
**Verify:** upload → row + event + queued job; duplicate upload adds event only.

## Phase 5 — Extraction & thumbnails
Format matrix (unpdf / mammoth / SheetJS / pptx-XML / text-sniff; vision path stubbed
until Phase 6); `source_ext` + `extraction_method`; thumbnails (pdfjs raster, sharp,
typed-tile fallback), non-fatal.
**Verify:** unit test per matrix row incl. binary unknown; thumbnails written to
`thumb/` prefix.

## Phase 6 — AI providers
Provider list CRUD + live Test; `pickProviders` capability routing, 2-attempt failover,
per-provider Redis RPM bucket; classification structured output + taxonomy mapping +
confidence; separate embeddings provider (own key, pinned dimension, single-active
transaction) + re-embed job.
**Verify:** failover order unit test; classify a fixture end-to-end; embeddings
activation swap.

## Phase 7 — Pipeline
Full worker pipeline: claim → extract → classify → persist + FTS → thumbnail → embed
(non-fatal) → finalize; retries with backoff; stage timestamps + error message persisted
for the timeline.
**Verify:** upload → `ai_processed` with metadata; forced failure surfaces `failed_ai`
with message; retry works.

## Phase 8 — App shell & lists
Topbar + tabstrip chrome; Inbox (date groups, approve, bulkbar), All Documents
(filters, list/grid), Expiring Soon; empty/skeleton/error states; dark mode toggle.
**Verify:** triage loop in browser at 1600 and 390px, both themes.

## Phase 9 — Document detail
Preview pane + toolbar; editable metadata fields; pipeline timeline with per-stage
status/error + Retry; provenance block; extracted text; Approve as primary action.
**Verify:** edit each field type; approve moves Inbox → library; failed doc shows real
error.

## Phase 10 — Search
FTS (websearch_to_tsquery, snippets); Cmd-K palette with thumbnails + recents; semantic
hybrid + find-similar when embeddings active (HNSW index created on demand).
**Verify:** e2e: upload → search finds it by content; palette keyboard-only.

## Phase 11 — Email & Telegram ingestion
IMAP poller (attachments; body→PDF via pdfmake 0.2 when none; `\\Seen` after success);
grammY `std/http` webhook, secret token, whitelist (200 + polite reply), auto-register
on save + status/re-register in Settings.
**Verify:** GreenMail harness ingests attachment + body-only mail; fake Bot API harness
ingests photo; non-whitelisted sender dropped with 200.

## Phase 12 — Reminders & lifecycle
Daily reminders (tightest-horizon rule, all owners, SMTP + raw-fetch Telegram,
`sent_reminders` after success, exactly-once unique); daily lifecycle (archive-prior →
receipts → expire, tz-anchored); weekly orphan-tag cleanup.
**Verify:** reminders-test and lifecycle-test harness scripts pass.

## Phase 13 — Settings & onboarding
All settings sections (AI, Mail, Telegram, Taxonomy, Users, Preferences, Account);
Users management (new screen from settings-panel pattern); preferences (theme, font,
base size 10–20px); first-run onboarding wizard with skippable steps + live Tests.
**Verify:** fresh DB → wizard → working instance with one AI provider; every section
saves and merges.

## Phase 14 — Ship
Dockerfile (root-then-drop entrypoint), GHCR images, self-host README, e2e smoke
(upload → pipeline → approve → search), final states/a11y pass
(focus, reduced-motion, aria-live, AA contrast).
**Verify:** `docker compose up` from README alone on a clean host reaches the wizard.
