---
colors:
  light:
    bg-canvas: "#F7F8FA"
    bg-surface: "#FFFFFF"
    bg-subtle: "#F1F3F5"
    border-default: "#E6E8EB"
    border-strong: "#CED4DA"
    text-primary: "#16181D"
    text-secondary: "#5C636E"
    text-muted: "#868E96"
    text-on-accent: "#FFFFFF"
    accent-default: "#0C8599"
    accent-hover: "#0B7285"
    accent-subtle: "#E6F3F5"
    success-default: "#2F9E44"
    success-subtle: "#EBFBEE"
    warning-default: "#E8590C"
    warning-subtle: "#FFF4E6"
    danger-default: "#E03131"
    danger-subtle: "#FFF5F5"
    focus-ring: "#0C8599"
    header-bg: "#22303D"
    header-fg: "#EEF3F6"
    header-muted: "#93A4B1"
    header-accent: "#22B8CF"
  dark:
    bg-canvas: "#0E1116"
    bg-surface: "#161B22"
    bg-subtle: "#1C2128"
    border-default: "#2D333B"
    border-strong: "#2D333B"
    text-primary: "#E6EDF3"
    text-secondary: "#9DA7B3"
    text-muted: "#6E7681"
    text-on-accent: "#0E1116"
    accent-default: "#22B8CF"
    accent-hover: "#3BC9DB"
    accent-subtle: "#10333A"
    success-default: "#51CF66"
    success-subtle: "#123122"
    warning-default: "#FF922B"
    warning-subtle: "#3A2410"
    danger-default: "#FF6B6B"
    danger-subtle: "#3A1618"
    focus-ring: "#22B8CF"
    header-bg: "#0E1116"
typography:
  display-lg: { fontFamily: "Bricolage Grotesque", fontSize: "2rem", fontWeight: 600, lineHeight: 1.28, letterSpacing: "-0.01em" }
  display-md: { fontFamily: "Bricolage Grotesque", fontSize: "1.571rem", fontWeight: 600, lineHeight: 1.36, letterSpacing: "-0.01em" }
  display-sm: { fontFamily: "Bricolage Grotesque", fontSize: "1.286rem", fontWeight: 600, lineHeight: 1.44 }
  body-lg: { fontFamily: "Noto Sans", fontSize: "1.143rem", fontWeight: 400, lineHeight: 1.5 }
  body-md: { fontFamily: "Noto Sans", fontSize: "1rem", fontWeight: 400, lineHeight: 1.43 }
  body-medium: { fontFamily: "Noto Sans", fontSize: "1rem", fontWeight: 500, lineHeight: 1.43 }
  body-sm: { fontFamily: "Noto Sans", fontSize: "0.929rem", fontWeight: 400, lineHeight: 1.38 }
  caption: { fontFamily: "Noto Sans", fontSize: "0.857rem", fontWeight: 500, lineHeight: 1.33 }
  eyebrow: { fontFamily: "Noto Sans", fontSize: "0.786rem", fontWeight: 500, lineHeight: 1.45, letterSpacing: "0.06em", textTransform: uppercase }
  mono-md: { fontFamily: "JetBrains Mono", fontSize: "1rem", fontWeight: 400, lineHeight: 1.43 }
  mono-sm: { fontFamily: "JetBrains Mono", fontSize: "0.929rem", fontWeight: 400, lineHeight: 1.38 }
spacing: { s1: 4px, s2: 8px, s3: 12px, s4: 16px, s5: 20px, s6: 24px, s8: 32px, s10: 40px, s12: 48px, s16: 64px }
radius: { sm: 4px, md: 6px, lg: 8px, full: 999px }
elevation:
  shadow-sm: "0 1px 2px rgba(16,24,32,.06)"
  shadow-md: "0 4px 12px rgba(16,24,32,.08)"
  shadow-overlay: "0 8px 30px rgba(16,24,32,.12)"
layout: { content-max: 1200px, topbar: 63px, tabstrip: 54px, row: 56px, settings-nav: 220px, base-font: 14px }
---

# DocuMax — Design

Date: 2026-07-02 · Status: authoritative (supersedes the 2026-07-02 superpowers draft)
Working name: **DocuMax** (already the brand word in the prototype; renaming later is a find-replace).

## Overview

DocuMax is a self-hosted document management system for a small trusted group — a
household, a small business, or both on one instance. Documents arrive continuously by
email, Telegram, or in-app upload; every file is kept regardless of format; configurable
cloud AI reads each one and pre-fills its metadata (title, type, tags, expiry date); a
human approves it out of an Inbox into a searchable library; reminders make sure nothing
with an expiry date is ever missed.

It is the successor to DocsManager (`~/Projects/DocsManager`) — new repo, new UI, the
proven backend architecture carried over. The delta that makes it a much better product:

1. **A step change in UI/UX.** Content-focused, calm, and visibly reliable — built on the
   `~/dms-ui` design system (Figma `JAv1InMh2cz9fiQn3IYWeb`), not a restyled admin panel.
2. **Never reject a file.** Word, Excel, PowerPoint, PDF, PNG/JPG, and unknown formats
   all become documents; extraction is best-effort per type, storage is unconditional.
3. **Multiple AI providers, first-class.** A prioritized provider list with failover and
   per-document provenance, plus a separate embeddings provider with its own API key.
4. **Self-host polish.** Onboarding wizard, sane defaults, honest error states, and docs
   good enough that strangers can run it.

**Users.** *Admin* configures providers, storage, channels, taxonomy, and users; a power
user comfortable with settings depth. *Users* capture and approve documents — light,
occasional, not technical; they live in the Inbox. *API users* are headless agents on a
scoped REST API. Volume assumption: tens of documents a day, ~10k/year, on a 2–4 GB VPS.

**Brand personality.** Calm, dependable, unfussy. The interface should feel like a
utility that has been running for years and will keep running: quiet neutrals, color only
where it carries signal (status, confidence, expiry urgency), no AI-marketing styling, no
gradients, no glassmorphism. Errors are plain, honest, and actionable. AI is plumbing,
not a brand flex.

**Anti-references.** Heavy enterprise DMS chrome (ribbons, nested toolbars, grey-on-grey
density); generic AI-SaaS gradient heroes; consumer cloud-storage folder grids; ERP form
walls with no hierarchy.

## Experience

### The triage loop is the product

The core human job is: glance at an AI-suggested document, fix anything wrong, approve.
Every list and layout decision optimizes that arrive → review → approve rhythm. The Inbox
count, the confidence flag, and one-click Approve are the spine of the app. The AI never
auto-approves — `reviewed_at` is the single gate between Inbox and library, and the human
is always that gate.

### Content-focused means

1. **File-type icons everywhere.** Every list row and card leads with a colour-coded
   file-type icon (keyed on the extension), so documents are recognizable at a glance
   without reading filenames. (Rasterized thumbnails were dropped in favour of typed icons —
   no canvas or LibreOffice dependency, nothing to generate or store.)
2. **The detail page is metadata-first with preview on demand.** Editable metadata leads; a
   **Preview** button opens the file in a modal (inline for images and PDFs, download-to-view
   otherwise) and **Download** saves it, with the AI summary and extracted text below.
3. **A pipeline you can see.** The detail page shows the processing timeline — received →
   stored → text extracted → classified → embedded → ready for review — with per-stage
   status and the actual error message on failure. Reliability is shown, not implied by a
   spinner.
4. **Search from anywhere.** Cmd-K opens instant search; results show file-type icons and
   matched snippets, plus recent documents when the query is empty.

### Structure and screens

Top-level chrome is a constant dark-slate header band (both themes) with brand, upload
action, and menu; below it a tab strip: **Inbox** (with count badge) · **All Documents** ·
**Expiring Soon** (with count badge), plus inline search and a Filter button. No sidebar.
Content is centered at `content-max` (1200px).

All screens exist in the prototype (`~/dms-ui/screens/`) in light and dark, desktop and
390px mobile:

- **Auth** — login, signup (first-run only), forgot password.
- **Onboarding wizard** (first run, stepper): admin account → basics (instance name,
  timezone) → AI provider + key with live Test → embeddings provider + separate key
  (skippable) → storage (local default, S3 optional) → email/Telegram ingestion
  (skippable) → done. Everything after the admin account is skippable; the app is usable
  with just one AI provider.
- **Inbox** — the triage spine. Date-grouped rows, icon-led, with a datastrip of the
  two most useful extracted values (expiry, amount…), source channel, owner, and a status
  chip. One-click Approve; bulk select via the bulkbar.
- **All Documents** — the library. Same row anatomy plus filters (type, category, owner,
  tag, channel, lifecycle, date range) and list/grid toggle. Lists paginate at 100/page
  with a numbered pager and an honest "Showing X–Y of N" count (Inbox and Expiring Soon
  page the same way); when a filter is active an **Export CSV** action downloads the full
  filtered set — every matching row across all pages, not just the visible page —
  also exposed as `GET /api/documents/export`.
- **Expiring Soon** — approved documents ordered by urgency; expiry chips step through
  warning → danger as the date nears.
- **Upload** — drag-drop modal, multi-file, per-file progress and per-file failure.
- **Document detail** — a Preview action (opens the file in a modal) + Download, editable
  metadata fields + pipeline timeline + provenance (channel, sender, receiving AI provider) +
  extracted text. Approve is the primary action for unreviewed documents.
- **Settings** — sectioned nav (220px): AI Setup, Mail Setup, Telegram Setup, Taxonomy,
  Users, Preferences, Account. The prototype's Rules screen ships post-v1 (§Scope). The
  Users screen is not in the prototype — build it from the settings-panel pattern.
- **System states** — designed empty, loading (skeleton), and error states for every
  list; toasts for transient results.

One deliberate deviation from the prototype: **Settings → AI Setup is a provider list**
(cards in priority order), not the prototype's single provider dropdown — required for
multiple AI providers (§AI providers). The separate embeddings section with its own key
stays exactly as designed.

### Responsive and accessible

Desktop-first for triage throughput; the 390px mobile layout (cards, FAB upload) is a
first-class design, not a fallback. WCAG AA contrast throughout; visible focus rings
(`focus-ring`, 2px, offset 2px); `prefers-reduced-motion` disables all animation
including the processing-dot pulse; status colors always carry a text label; toasts
announce via `aria-live` (polite for success, assertive for errors). Dark mode is
first-class from day one (`data-theme="dark"`, fully tokenized).

## Colors

Near-neutral gray surfaces do the structural work; teal (`accent`) appears only on
primary actions, active states, links, and focus. Status hues are reserved for genuine
signal: green = valid/success, orange = expiring/warning, red = failed/expired/danger,
teal = processing/informational. Subtle (`*-subtle`) fills back status chips and banners;
default hues are for text/icons on those fills.

The header band is constant dark slate (`header-bg #22303D`) in light mode — it anchors
the app and makes the theme toggle feel stable rather than jarring. In dark mode the
header blends into the canvas. Tokens are two-layer (primitives → semantic); components
reference only semantic tokens, so themes swap cleanly.

## Typography

Four families, each with one job:

- **Bricolage Grotesque** (display) — page titles, section headings, empty-state
  headlines. Its slight character is the only visual flourish in the app.
- **Noto Sans** (UI) — everything else. Preferences offers Inter as an alternative
  (`data-font="inter"`).
- **JetBrains Mono** — technical values only: dates, amounts, hashes, API keys, the
  datastrip. Tabular numerals (`tnum`) keep columns aligned.
- Base size is a user preference (10–20px, default 14px); the whole scale is rem-based so
  it tracks the preference.

The levels are in the frontmatter. Body text stays at `body-md`; don't invent sizes.

## Layout

4px spacing base, steps in the frontmatter. Chrome metrics: topbar 63px, tabstrip 54px,
list row 56px, settings nav 220px, content max 1200px. Lists are edge-to-edge cards with
internal row separators, not floating card grids. Density serves triage on desktop
(scannable 56px rows); mobile switches to stacked cards sized for touch.

## Elevation & Depth

Three shadows only: `shadow-sm` for cards and rows, `shadow-md` for raised elements
(menus, popovers, the preview frame), `shadow-overlay` for modals and the Cmd-K palette.
Borders (`border-default`) do most separation work; shadows are reinforcement, never
decoration. Dark mode deepens shadows rather than lightening surfaces.

## Shapes

Radii: 4px (inputs, chips, small controls), 6px (buttons, menu items), 8px (cards,
modals), full (pills, avatars, count badges). Nothing sharp, nothing bubbly —
the form language matches the calm personality.

## Components

The prototype's component vocabulary is the contract (`~/dms-ui/assets/components.css`);
shadcn/ui primitives get restyled to it, not the other way around. Key pieces:

- **Buttons** — primary (teal fill), secondary (surface + border), ghost, danger, icon;
  sm variant for chrome. One primary action per view.
- **Doc row / doc card** — checkbox target, 40px file-type icon, title + sub-line
  (type · owner-avatar · source-channel icon), datastrip (desktop only: two labeled mono
  values), status chip, chevron. The card variant re-stacks the same anatomy for
  mobile/grid.
- **Status chips** — `valid`, `new` (needs review), `processing` (pulsing dot),
  `expiring`, `failed`. Chip color + label move together; never color alone.
- **Pipeline timeline** — vertical stage list on the detail page; each stage shows
  check / spinner / error icon, timestamp, and on failure the actual error text with a
  Retry action.
- **Datastrip** — the "what would a human want at a glance" slot: eyebrow key + mono
  value pairs, chosen per document type (expiry for identity docs, amount for receipts).
- **Fields** — key/value rows on the detail page, editable in place (pencil affordance);
  form inputs with labels above, help text below, `input--mono` for keys/URLs.
- **Confidence flag** — classification confidence below 70 renders a "Needs review"
  emphasis on the affected fields; it's a functional signal, not a score badge.
- **Provider card** (AI Setup) — name, base URL, model, masked key (`key set` boolean),
  capability tags (chat/vision), priority handle, RPM, enabled toggle, and a live **Test**
  button showing round-trip latency in a chip.
- **Bulkbar** — floats above lists when rows are selected: count, Approve, tag, owner,
  delete (role-gated).
- **Overlays** — modal (upload, confirmations), menu, filter panel, toast stack, Cmd-K
  palette. All use `shadow-overlay` + `radius-lg`.
- **Empty/skeleton/error states** — every list has all three designed; empty states
  teach (e.g. Inbox empty state points at the three ingestion channels).

## Do's and Don'ts

- Do lead every document representation with its file-type icon.
- Do show real error messages in the UI; "something went wrong" is banned.
- Do use mono for every date, amount, hash, and key — nowhere else.
- Do keep color = signal; a screen with nothing wrong should be nearly monochrome.
- Don't add a sidebar; navigation is the tab strip.
- Don't auto-approve, auto-archive unreviewed documents, or hide failed states.
- Don't introduce new tokens, sizes, or radii without updating this file first.
- Don't animate anything that `prefers-reduced-motion` can't turn off.

## System design

### Architecture

Deliberately the DocsManager skeleton — the gap being closed is product quality, not
architecture, and the skeleton carries ~30 hard-won gotchas (§Reliability).

| Layer | Choice |
|---|---|
| Web + REST API | Next.js (latest, App Router); route handlers under `app/api/**` are the API |
| UI | shadcn/ui + Tailwind CSS v4; tokens as CSS variables in `@theme` |
| DB | PostgreSQL 18 (`pgvector/pgvector:pg18`), Drizzle ORM; `tsvector` FTS + `pgvector` |
| Queue | BullMQ on Redis 7 |
| Worker | Standalone Node process (CommonJS), shares `lib/` |
| Storage | `StorageDriver`: local FS + S3-compatible (R2/MinIO/AWS); per-document backend |
| Auth | Session cookies (UI) + hashed Bearer API keys; roles admin / user / api_user |
| Deploy | 4-service `docker-compose.yml` (app, worker, postgres, redis); GHCR images |

Repo layout mirrors DocsManager: `app/`, `components/`,
`lib/{db,auth,storage,ai,ingest,queue,crypto}`, `worker/`, `drizzle/`. One image, two
entrypoints. TypeScript only; cloud OpenAI-compatible LLM APIs only, never self-hosted.

**Invariants (non-negotiable, proven in DocsManager):**

- One shared ingestion entry `ingestFile()` for all channels: junk-filter → SHA-256 →
  dedup (one document per `file_hash`; re-arrival appends an `ingestion_event`, never a
  new document) → store → enqueue with `jobId = doc-<id>` (hyphen; BullMQ forbids `:`).
- Worker claim is a guarded UPDATE (`WHERE processing_status IN ('unprocessed','retrying')`).
- Two orthogonal status axes, never merged: `processing_status` (pipeline) and
  `lifecycle_status` (current / expired / archived / voided).
- `reviewed_at` is the single approval gate; Inbox = `reviewed_at IS NULL`.
- Per-document `storage_provider` + `storage_key`; changing the global storage setting
  affects only new uploads.
- Secrets (AI keys, SMTP/IMAP, Telegram token, S3) AES-256-GCM encrypted with
  `APP_ENCRYPTION_KEY`; write-only in the API (GET returns `key_set` booleans; blank
  submit keeps stored ciphertext; settings PUTs merge sections, never replace).
- IDs in URLs are `public_id` (uuid), never integer ids. Money is NUMERIC; currency
  stored separately.

### Ingestion channels

- **In-app upload** — `POST /api/documents` multipart; drag-drop multi-file modal;
  provenance = user/API key + IP.
- **Email (IMAP)** — poller in the worker; each usable attachment becomes a document; if
  none, the HTML body renders to PDF (pdfmake 0.2 server path) and that is ingested.
  Subject + sender recorded on the ingestion event; `\\Seen` flagged only after all of a
  message's ingests succeed, so failures retry next poll (dedup makes replay safe).
- **Telegram (bot, webhook mode)** — grammY `std/http` adapter, secret-token verified.
  Sender whitelist is an app-level filter: non-whitelisted senders get a polite reply and
  a 200, never 4xx (4xx makes Telegram redeliver forever). Saving settings auto-registers
  the webhook; Settings → Telegram shows registered/not-registered status with a
  re-register button.

### Format matrix — never reject

Every file is stored and hashed first; extraction is best-effort per type. A file that
cannot be extracted still becomes an Inbox document with AI-suggested metadata from
filename + sender context, flagged for manual fill-in.

| Input | Text extraction |
|---|---|
| PDF (text layer) | `unpdf` |
| PDF (scanned) | vision LLM (provider-dependent PDF input; failover) |
| DOCX | `mammoth` |
| XLSX / XLS | SheetJS → per-sheet rows as TSV (cap 500 rows/sheet) |
| PPTX | JSZip + slide-XML text |
| PNG / JPG / WEBP | vision LLM (base64 data URL) |
| Unknown | UTF-8 sniff on first 256 KB → text if plausible, else none |

- Lists and cards lead with a **colour-coded file-type icon** keyed on the extension — no
  rasterized thumbnails are generated or stored (dropped to avoid a canvas/LibreOffice
  dependency; a Gotenberg sidecar for real office previews stays post-v1). On the detail
  page, images and PDFs get an inline modal preview on demand; other types download to view.
- The junk filter becomes configurable (min size, extension blocklist; defaults block
  `.ics`, `.vcf`, tiny inline images) since unknown formats are otherwise accepted.
- New columns vs DocsManager: `source_ext`, `extraction_method`
  (`pdf-text|docx|xlsx|pptx|vision|text-sniff|none`).

### AI providers

**Settings → AI Setup is a prioritized provider list** — the "multiple AIs":

- Each provider: name, base URL (OpenAI-compatible), model, encrypted write-only API key,
  capability flags (chat, vision), priority, RPM limit, enabled, live Test.
- `pickProviders(capability)` orders enabled providers by priority; `withProvider` tries
  each up to 2 attempts, then fails over to the next. The succeeding provider id is
  recorded per document (`ai_provider_id` for classification, `ai_vision_provider_id`
  for vision) so provider quality can be compared later.
- Per-provider RPM token bucket in Redis (BullMQ's limiter is global — insufficient).
- All calls use the OpenAI Chat Completions / Embeddings shape against `base_url`.

**Embeddings are a separate provider entry by design** — its own API key, model, and
pinned dimension, configured in a dedicated section. Exactly one active embeddings
provider (partial unique index; activation clears others in the same transaction).
Changing provider or model triggers a re-embed backfill job whose progress and last
outcome surface in Settings → AI.

**Classification output** (structured JSON): `document_name`, `document_type`,
`category`, `tags[]`, `document_date`, `expiry_date`, `amount`, `currency`,
`owner_hint`, `summary`, and overall confidence. Confidence < 70 sets the needs-review
flag. A missing `document_date` falls back to today in the configured timezone. Taxonomy
mapping: match existing; else create (tags) or leave unmapped for review
(types/categories).

### Processing pipeline (worker)

claim → extract (format matrix) → classify (chat provider, structured output) → persist
metadata + FTS (`extracted_text_tsv` generated column) → embed
(non-fatal, after persist, own try/catch — an embedding failure never fails an extracted
document; the vector backfills via re-embed) → finalize `ai_processed`, schedule
reminders if an expiry date exists.

Failures set `failed_ai` / `failed_ingestion`; retry moves through `retrying` with
backoff. Every state, and the real error message, is visible in the detail page's
pipeline timeline.

### Search

- **Keyword:** GIN index on `extracted_text_tsv`, `websearch_to_tsquery`, matched-snippet
  highlighting in results.
- **Semantic (when embeddings are active):** HNSW index on `embedding`; hybrid ranking
  (FTS + vector). "Find similar" on the document detail page.
- **Cmd-K palette:** search-as-you-type over both, file-type-icon + snippet results, recent
  documents on empty query.

### Reminders & lifecycle

Ported intact from DocsManager — subtle and proven:

- **Reminders** (daily cron, timezone-anchored): due horizon = tightest configured
  interval covering days remaining (`min{H : H ≥ daysUntilExpiry}`), so gaps and outages
  never skip a reminder. Dispatch to all document owners via SMTP and Telegram (raw
  `fetch`, not grammY — the worker is CJS). A `sent_reminders` row is written only after
  a successful send; `UNIQUE(document_id, horizon_days, channel)` makes delivery
  exactly-once.
- **Lifecycle** (daily cron): archive-prior-expired → archive-old-receipts → expire, in
  that order ("expire now, archive later"). "Today" is computed in the configured
  timezone, never SQL `CURRENT_DATE`.
- **Weekly orphan-tag cleanup** (AI creates tags freely; unreferenced ones get pruned).

### Data model (summary)

`documents` (public_id, file_hash UNIQUE, storage_provider/key,
source_ext, extraction_method, processing_status, lifecycle_status, reviewed_at,
extracted_text + generated tsv, embedding vector(N) + embedding_model + embedded_at,
ai_confidence, ai_provider_id, ai_vision_provider_id, ai_summary, document_date,
expiry_date, amount NUMERIC, currency, timestamps) · `ingestion_events` (channel, sender
identity, subject, IP) · taxonomy `document_types` / `categories` / `tags` / `vendors` + multi-value
link tables (`document_owners`, `document_categories`, `document_type_links`,
`document_tags`) · `owners` (name, email, telegram_id) · `ai_providers` (capabilities,
priority, rpm, encrypted key, is_active_embeddings partial-unique) · `settings`
(per-section JSON; PUTs merge) · `users`, `sessions`, `api_keys` (hashed) ·
`sent_reminders` · `telegram_senders`. Full schema doc lands with implementation.

### Auth & API

First run: signup creates the admin, then registration closes. Sessions (HTTP-only
cookie) for the UI; Bearer keys (hashed, shown once) for API users. Three fixed roles
enforced by one guard shared by route handlers and server components; api_user = user
permissions minus settings/users/delete. No self-service password reset in v1 (the
forgot-password screen posts to an admin-notify flow).

### Deployment

Four services in `docker-compose.yml`: `app`, `worker`, `postgres`
(`pgvector/pgvector:pg18`, bind-mount `/var/lib/postgresql` — the PG18 path), `redis:7`.
Both app and worker carry the IPv4-first `NODE_OPTIONS` (Telegram/undici IPv6
black-hole). Images built once, pushed to GHCR; entrypoint chowns the document store then
drops root. Reverse proxy terminates TLS; the Telegram webhook needs the public HTTPS
URL. Idle footprint under ~1 GB.

## Scope

**v1:** three ingestion channels · full format matrix + typed file icons · multi-provider AI +
separate embeddings provider · Inbox / All Documents / Expiring Soon · document detail
with preview + pipeline timeline · Cmd-K search (FTS always, semantic when embeddings
on) · reminders + lifecycle · onboarding wizard · settings (AI, Mail, Telegram, Taxonomy,
Users, Preferences, Account) · dark mode · REST API + api_user role · docker-compose +
GHCR + self-host README.

**Post-v1 (explicitly out):** PWA /
offline, Gotenberg office previews, chat-with-documents, auto-approve thresholds,
multi-tenancy, billing. (The rules engine, listed here at design time, has since been
built and shipped — see Settings → Rules.)

## Reliability & verification

- **Honest states rule:** "done" is never implied when something failed or was skipped;
  every failure carries its message into the UI.
- **Deterministic harnesses** ported from DocsManager: GreenMail for SMTP/IMAP
  (`--network host`, plaintext IMAP in tests), a fake Telegram Bot API server
  (`TELEGRAM_API_ROOT` override), reminders/lifecycle scripts that save and restore
  settings rows.
- **Unit tests:** one fixture per format-matrix row (including a binary unknown), dedup,
  reminder-horizon math, provider failover order.
- **E2E smoke:** upload → pipeline completes → approve → search finds it.
- **Gotchas inherited wholesale:** copy `DocsManager/docs/gotchas.md` into this repo at
  scaffold time and treat it as binding — IPv4-first NODE_OPTIONS, PG18 mount path,
  pgvector image, worker CJS constraints (unpdf dynamic import, grammY app-only, jose
  ban), BullMQ v5 job-id and scheduler APIs, bcrypt 72-byte truncation, Drizzle error
  `.cause`, settings-merge, embeddings-activation transaction, hydration timezone
  pinning, and the rest.

## Decisions

Calls made in this design (previously open in the draft):

1. **Working name: DocuMax** — taken from the prototype's own topbar; renaming before
   launch is trivial.
2. **Visual base: the `~/dms-ui` prototype**, verbatim tokens (this file's frontmatter
   mirrors `assets/tokens.css`). The older DocsManager v2 explorations are dead.
3. **Architecture: reuse the DocsManager skeleton** (approach A). The product gap is
   UI/UX and intake breadth, not architecture; a rewrite would re-purchase solved
   problems. Single-container SQLite build rejected (weaker search, unproven
   concurrency); AI-first feature expansion rejected for v1 (scope).
4. **Rules engine deferred at v1** even though the prototype screen exists — it was
   the least-used DocsManager feature and competes with triage for attention. (Built and
   shipped post-v1 since; see Settings → Rules and the user manual.)
5. **4-service compose retained** — normal for self-hosters (Paperless-ngx, Immich).
6. **Same role model** (admin / user / api_user) and REST API in v1.
