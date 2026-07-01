# DMS — Design Spec (DRAFT, pending user review)

Date: 2026-07-02
Status: draft — assumptions in §14 need user confirmation
Working name: **DMS** (placeholder — rename before scaffolding)

## 1. What this is

A self-hostable document management system that captures every document regardless of
format or arrival channel, uses configurable cloud AI to read it and pre-fill metadata
(title, type, tags, expiry date), and lets a human approve it into a searchable library.
Successor to DocsManager (`~/Projects/DocsManager`); new repo, new UI, proven backend
architecture carried over.

**The one-line delta vs DocsManager:** a step change in UI/UX quality (content-focused,
looks reliable and stable), wider format intake (Excel, PowerPoint, unknown files —
never reject), and enough polish (onboarding wizard, sane defaults, docs) that strangers
can self-host it.

### Users

- **Admin** — configures AI providers, storage, ingestion channels, users. Power user.
- **Users** — capture and approve documents; light, occasional, not technical.
- **API users** — headless agents over a scoped REST API.

Volume assumption: small trusted group per instance, tens of documents/day.

## 2. Approach decision

Three approaches considered:

- **A. Proven stack, new skin + wider intake (chosen).** Same architectural skeleton as
  DocsManager (Next.js + Postgres + Redis/BullMQ + worker), restyled ground-up to the
  `~/dms-ui` design system, plus the format matrix and self-host polish. Carries 30+
  hard-won gotchas (see §13). Fastest route to "much better" because the actual gap is
  UI/UX, not architecture.
- **B. Single-container simplification (rejected).** SQLite + in-process queue for a
  one-command install. Rejected: throws away the proven concurrency model, weakens
  search (FTS5/sqlite-vec vs tsvector/pgvector), and re-introduces failure modes
  DocsManager already paid to discover. A 4-service compose file is a normal ask for
  self-hosters (Paperless-ngx, Immich).
- **C. AI-first expansion (rejected for v1).** Chat-with-documents, auto-approve
  thresholds, semantic collections. Scope explosion; the stated gap is UI/UX. Revisit
  post-v1.

## 3. UI/UX — the core of the product

The design system is the **`~/dms-ui` prototype** (mirrors Figma file
`JAv1InMh2cz9fiQn3IYWeb`): token-driven light + dark themes, teal accent
(`--teal-600`/`--teal-400`), neutral gray surfaces, constant dark-slate header band,
Noto Sans (Inter optional) for UI, Bricolage Grotesque for display, JetBrains Mono for
technical values, Phosphor icons, 4px spacing scale, 4/6/8px radii. Tokens port to
Tailwind v4 `@theme` as CSS variables; shadcn/ui components restyled to match.

**Feel:** calm, dependable, unfussy. Color appears only where it carries signal
(status, confidence, expiry urgency). No AI-marketing styling. Honest states
everywhere — processing, failed, retrying, expired are explicit, never implied away.

### Content-focused means

1. **Thumbnails everywhere.** Every list row and card leads with a visual preview
   (real raster for PDFs/images; typed extension tile for office/unknown). You
   recognise documents by sight, not by reading filenames.
2. **Document detail is preview-first.** Large document preview pane beside the
   metadata form — the document itself is the hero, metadata is the sidebar.
3. **A visible pipeline.** The detail page shows the processing timeline (received →
   stored → text extracted → classified → embedded → ready for review) with per-stage
   status and errors. Reliability you can see, not a spinner.
4. **Command-K search.** Instant full-text search from anywhere; results show
   thumbnails + matched snippets.

### Screens (all 18 already designed in `~/dms-ui/screens/`)

- Auth: login, signup (first-run only), forgot password.
- **Onboarding wizard** (first run): admin account → basics (instance name, timezone) →
  AI provider + key with live Test → embeddings provider + separate key (optional,
  skippable) → storage (local default, S3 optional) → email/Telegram ingestion
  (optional, skippable) → done. Every step after admin creation is skippable; the app
  works with just an AI provider.
- Main: Inbox (triage spine, date-grouped, one-click Approve), All Documents
  (library + filters), Expiring Soon, Upload modal (drag-drop, multi-file), Filters +
  bulk selection.
- Document detail: preview pane + editable metadata + pipeline timeline + provenance
  (which channel, who sent it, which AI processed it).
- Settings: AI Setup, Mail Setup, Telegram Setup, Taxonomy, Preferences, Account,
  Users. (Rules screen exists in the prototype; rules engine deferred post-v1, §12.
  A Users management screen is NOT in the prototype — design it from the existing
  settings-panel pattern.)
- System: designed empty/loading/error states for every list.

**One prototype deviation:** Settings → AI Setup becomes a **provider list** (cards
with priority order), not the prototype's single dropdown — required for "multiple
AIs" (§7). The separate embeddings section with its own key stays as designed.

### Responsive + accessibility

Desktop-first scannable card lists; mobile (390px) layout as designed in the
prototype's mobile views. WCAG AA contrast; visible focus rings (`--color-focus-ring`);
`prefers-reduced-motion` respected; status colors always paired with text labels;
toasts announce via `aria-live`. Dark mode is first-class from day one
(`data-theme="dark"`, already fully tokenized).

## 4. Architecture

Same skeleton as DocsManager — deliberately.

| Layer | Choice |
|---|---|
| Web + REST API | Next.js (latest, App Router); route handlers under `app/api/**` are the API |
| UI | shadcn/ui + Tailwind CSS v4, restyled to dms-ui tokens |
| DB | PostgreSQL 18 (`pgvector/pgvector:pg18` image), Drizzle ORM; `tsvector` FTS + `pgvector` |
| Queue | BullMQ on Redis 7 |
| Worker | Standalone Node process (CommonJS), shares `lib/` |
| Storage | `StorageDriver`: local FS + S3-compatible (R2/MinIO/AWS); per-document backend |
| Auth | Session cookies (UI) + hashed Bearer API keys; roles admin / user / api_user |
| Deploy | 4-service `docker-compose.yml`: app, worker, postgres, redis; GHCR images |

Repo layout mirrors DocsManager (`app/`, `components/`, `lib/{db,auth,storage,ai,ingest,queue,crypto}`,
`worker/`, `drizzle/`). Both containers build from one image.

**Carried-over invariants (non-negotiable):**

- One shared ingestion entry `ingestFile()` for all channels: junk-filter → SHA-256 →
  dedup (one document per `file_hash`; re-arrival appends an `ingestion_event`, never a
  new document) → store → enqueue with `jobId = doc-<id>` (hyphen — BullMQ forbids `:`).
- Worker claim is a guarded UPDATE (`WHERE processing_status IN ('unprocessed','retrying')`).
- **Two orthogonal status axes, never merged:** `processing_status` (pipeline) and
  `lifecycle_status` (current/expired/archived/voided).
- **`reviewed_at` is the single approval gate.** Inbox = `reviewed_at IS NULL`. AI never
  auto-approves.
- Per-document `storage_provider` + `storage_key`; changing the global storage setting
  affects only new uploads.
- Secrets (AI keys, SMTP/IMAP, Telegram token, S3) AES-256-GCM encrypted with
  `APP_ENCRYPTION_KEY`; write-only in the API (GET returns `key_set` booleans).
- IDs in URLs are `public_id` (uuid), never integer ids.
- Money is NUMERIC; currency stored separately.

## 5. Ingestion channels

- **In-app upload** — `POST /api/documents` multipart; drag-drop multi-file modal;
  provenance = user/api key + IP.
- **Email (IMAP)** — poller in worker; usable attachments each become a document; if
  none, the HTML body renders to PDF (pdfmake 0.2 path, per gotcha) and that is
  ingested. Subject + sender recorded on the ingestion event. `\\Seen` flagged only
  after successful ingest.
- **Telegram (bot, webhook mode)** — grammY `std/http` adapter, secret-token verified,
  sender whitelist (non-whitelisted senders get a polite reply and a 200, never 4xx).
  Settings save auto-registers the webhook; status + re-register button in Settings.

## 6. Format matrix — "never reject"

Everything is stored and hashed first; extraction is best-effort per type. A file that
can't be extracted still becomes a document in the Inbox with AI-suggested metadata
from filename/sender context, flagged for manual fill-in.

| Input | Text extraction | Thumbnail |
|---|---|---|
| PDF (text layer) | `unpdf` | first page raster (pdfjs-dist + `@napi-rs/canvas`) |
| PDF (scanned) | vision LLM (provider-dependent PDF input; failover) | same |
| DOCX | `mammoth` | typed tile |
| XLSX / XLS | SheetJS/exceljs → per-sheet rows as TSV text (cap 500 rows/sheet) | typed tile |
| PPTX | JSZip + slide-XML text extraction | typed tile |
| PNG / JPG / WEBP | vision LLM (base64 data URL) | `sharp` resize |
| Unknown | UTF-8 text-sniff on first 256 KB → treat as text if plausible; else none | typed tile |

- **Typed tile** = designed placeholder with extension badge + type accent — honest,
  no LibreOffice dependency. Optional Gotenberg sidecar for real office previews is
  post-v1.
- Thumbnails: ~480px WebP, generated in the worker, stored via the StorageDriver under
  a `thumb/` prefix, column `thumbnail_key`. Failure is non-fatal (tile fallback).
- Junk filter becomes **configurable** (min size, extension blocklist; defaults block
  `.ics`, `.vcf`, tiny inline images) since unknown formats are now accepted.
- New columns vs DocsManager: `source_ext`, `extraction_method`
  (`pdf-text|docx|xlsx|pptx|vision|text-sniff|none`), `thumbnail_key`.

## 7. AI provider system

**Settings → AI Setup: a prioritized provider list** (the user's "multiple AIs"):

- Each provider card: name, base URL (OpenAI-compatible), model, API key (encrypted,
  write-only), capabilities (chat, vision), priority, RPM limit, enabled, **Test**
  button (live call, shows latency — as designed in the prototype chip).
- `pickProviders(capability)` orders enabled providers by priority; `withProvider`
  tries each up to 2 attempts then fails over to the next; the succeeding provider id
  is recorded per document (`ai_provider_id` for classify, `ai_vision_provider_id` for
  vision) so quality can be compared.
- Per-provider RPM token bucket in Redis (BullMQ's limiter is global — not sufficient).
- All calls use the OpenAI Chat Completions / Embeddings shape against `base_url`.

**Embeddings are separate by design** (the user's "separate API key just for
embedding"): a dedicated section with its own provider entry — own key, model, pinned
dimension. Exactly one active embeddings provider (partial unique index; activation
clears others in the same transaction — gotcha). Changing provider/model triggers the
re-embed backfill job with progress surfaced in Settings.

**Classification output** (structured JSON): `document_name`, `document_type`,
`category`, `tags[]`, `document_date`, `expiry_date`, `amount`, `currency`,
`owner_hint`, `summary`, plus overall confidence. Confidence < 70 renders the
"needs review" flag. Missing `document_date` falls back to today in the configured
timezone. Taxonomy mapping: match existing, else create (tags) / leave unmapped
(types/categories).

## 8. Processing pipeline (worker)

claim → extract (per format matrix) → classify (chat provider, structured output) →
persist metadata + FTS (`extracted_text_tsv` generated column) → thumbnail
(non-fatal) → embed (non-fatal, after persist, own try/catch — an embedding failure
never marks an extracted document failed) → finalize `ai_processed`, schedule
reminders if expiry present.

Failures: `failed_ai` / `failed_ingestion` with retry → `retrying` with backoff; every
state visible in the UI pipeline timeline with the actual error message.

## 9. Search

- **Keyword:** GIN on `extracted_text_tsv`, `websearch_to_tsquery`; matched-snippet
  highlights in results.
- **Semantic (when embeddings active):** HNSW on `embedding`; hybrid rank (FTS +
  vector). "Find similar" on the document detail page.
- Command-K palette: search-as-you-type, thumbnail + snippet results, recent documents.

## 10. Reminders & lifecycle

Ported intact from DocsManager (proven, subtle):

- Daily reminders cron (tz-anchored): due horizon = tightest interval ≥ days-remaining
  (`min{H : H ≥ daysUntilExpiry}`); dispatch to all document owners via SMTP + Telegram
  (raw `fetch`, not grammY — worker is CJS); `sent_reminders` row written only after a
  successful send; `UNIQUE(document_id, horizon_days, channel)` = exactly-once.
- Daily lifecycle cron: archive-prior-expired → archive-old-receipts → expire
  ("expire now, archive later" ordering). "Today" computed in configured tz, never SQL
  `CURRENT_DATE`.
- Weekly orphan-tag cleanup.

## 11. Data model (summary — full schema doc comes with implementation)

`documents` (public_id, file_hash UNIQUE, storage_provider/key, thumbnail_key,
source_ext, extraction_method, processing_status, lifecycle_status, reviewed_at,
extracted_text (+ generated tsv), embedding vector(N) + embedding_model + embedded_at,
ai_confidence, ai_provider_id, ai_vision_provider_id, ai_summary, document_date,
expiry_date, amount NUMERIC, currency, timestamps) · `ingestion_events` (channel,
sender identity, subject, IP) · taxonomy: `document_types`, `categories`, `tags` +
multi-value link tables (`document_owners`, `document_categories`,
`document_type_links`, `document_tags`) · `owners` (name, email, telegram_id) ·
`ai_providers` (capabilities, priority, rpm, encrypted key, is_active_embeddings
partial-unique) · `settings` (per-section JSON blob; PUTs merge, never replace —
gotcha) · `users`, `sessions`, `api_keys` (hashed) · `sent_reminders` ·
`telegram_senders`.

## 12. Scope

**v1:** everything above — 3 ingestion channels, full format matrix, thumbnails,
multi-provider AI + separate embeddings, triage Inbox / All Documents / Expiring,
document detail with preview + pipeline, Cmd-K search (FTS; semantic when embeddings
on), reminders + lifecycle, onboarding wizard, settings (AI, Mail, Telegram, Taxonomy,
Users, Preferences, Account), dark mode, REST API + api_user role, docker-compose +
GHCR images, self-host README.

**Post-v1 (explicitly out):** rules engine (screen designed, engine deferred), PWA /
offline, Gotenberg office previews, chat-with-documents, auto-approve thresholds,
multi-tenancy, billing.

## 13. Error handling, testing, ops

- **Honest states rule:** "done" is never implied when something failed or was
  skipped; every failure carries its message into the UI.
- **Deterministic harnesses** ported from DocsManager: GreenMail (SMTP/IMAP,
  `--network host`, plaintext IMAP for tests), fake Telegram Bot API server
  (`TELEGRAM_API_ROOT` override), reminders/lifecycle test scripts that save/restore
  settings rows.
- **Unit tests** for the extraction matrix (fixture file per format, including a
  binary unknown), dedup, reminder-horizon math, provider failover order.
- **E2E smoke:** upload → pipeline completes → approve → search finds it.
- **Gotchas inherited wholesale** from `DocsManager/docs/gotchas.md` — IPv4-first
  NODE_OPTIONS (Telegram/undici IPv6 black-hole), PG18 volume mount path, pgvector
  image, worker CJS constraints (unpdf dynamic import, grammY app-only, jose ban),
  BullMQ v5 job-id and scheduler APIs, bcrypt 72-byte truncation, Drizzle error
  `.cause`, settings-merge, embeddings-activation transaction, hydration tz pinning.
  Copy that file into this repo's docs at scaffold time.

## 14. Assumptions to confirm (user was away for these)

1. **Visual direction = the `~/dms-ui` prototype** (not the older
   `DocsManager/v2` mint/cards explorations). It's the newest, most complete, and
   token-complete artifact, so I took it as the intended base.
2. **Working name "DMS", repo at `~/Projects/dms`** — placeholder; pick a real
   product name before scaffolding.
3. **Rules engine deferred to post-v1** despite the prototype screen existing.
4. **4-service compose retained** (approach A) rather than a single-container build.
5. **Card-style, thumbnail-led lists** as the primary list presentation (content
   focus), per the prototype.
6. Same role model as DocsManager (admin / user / api_user), REST API kept in v1.
