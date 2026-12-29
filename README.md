# DocuMax

Self-hosted document management with AI-assisted triage. Documents arrive by
**upload, email, or Telegram**; every file is kept regardless of format
(PDF, Word, Excel, PowerPoint, photos, unknown); configurable cloud AI reads
each one and suggests title, type, tags, dates and amounts; **you approve it**
into a searchable library. Expiry reminders go out by email and Telegram so
nothing renews late.

Design and architecture: [`DESIGN.md`](DESIGN.md) · build history:
[`docs/BUILD_PLAN.md`](docs/BUILD_PLAN.md) · hard-won traps:
[`docs/gotchas.md`](docs/gotchas.md).

## Self-hosting

Requirements: Docker with Compose, ~2 GB RAM, and an API key for at least one
OpenAI-compatible AI provider (OpenAI, Gemini, Anthropic-compatible gateways,
OpenRouter, …). Cloud APIs only — nothing runs locally.

```sh
mkdir documax && cd documax
curl -fsLO https://raw.githubusercontent.com/uri-travoski/documax/main/docker-compose.yml
curl -fsL -o .env https://raw.githubusercontent.com/uri-travoski/documax/main/.env.example

# edit .env — required:
#   POSTGRES_PASSWORD  any strong password (also update it inside DATABASE_URL)
#   APP_ENCRYPTION_KEY openssl rand -base64 32
#   APP_SESSION_SECRET openssl rand -hex 32
#   APP_BASE_URL       your public https URL (Telegram needs a real domain)

docker compose up -d
```

Open the app, create the admin account (registration closes after it), and the
setup wizard walks you through: timezone → AI provider (with a live
connectivity test) → optional separate embeddings key for semantic search →
storage (local disk by default, S3/R2/MinIO optional) → email/Telegram
capture. Every step is skippable and lives under Settings afterwards.

Building the image yourself instead of pulling:

```sh
docker build -t documax:local .
echo "DOCUMAX_IMAGE=documax:local" >> .env
docker compose up -d
```

### Publishing the image to GHCR

The default `docker compose up -d` above pulls `ghcr.io/uri-travoski/documax`, so the
image has to be on GHCR. Pushing a version tag builds and pushes it automatically
via `.github/workflows/publish-image.yml`
(`v1.2.3` → `ghcr.io/<owner>/documax:1.2.3` + `:1.2` + `:latest`):

```sh
git tag v0.28.5 && git push origin v0.28.5
```

Or publish by hand from a machine with the source:

```sh
docker build -t ghcr.io/uri-travoski/documax:latest .
echo "$GHCR_TOKEN" | docker login ghcr.io -u uri-travoski --password-stdin
docker push ghcr.io/uri-travoski/documax:latest
```

### Channels

- **Email**: point Settings → Mail at a dedicated IMAP mailbox. Attachments
  become documents; mails without attachments are captured as PDFs of the
  body. The worker polls on an interval (IMAP changes need
  `docker compose restart worker`). Gmail needs an **App Password** (not your
  normal password) — see the in-app manual's Email section for the steps.
- **Telegram**: create a bot with @BotFather, paste the token in Settings →
  Telegram (the webhook registers automatically — `APP_BASE_URL` must be your
  real public https domain), then whitelist each sender's numeric user id.
- **API**: create a key under Settings (admin) and call the REST API with
  `Authorization: Bearer <key>` — e.g. `POST /api/documents` (multipart) to
  upload, `GET /api/search?q=…`, `GET /api/documents/export?types=…` for a
  filtered CSV of the library.

### Operations

- Everything persistent lives under `/srv/docker/documax/` (override with
  `*_PATH` in `.env`): Postgres, Redis, and the document store. Back those up.
- Secrets (AI keys, mail passwords, bot token, S3 keys) are AES-256-GCM
  encrypted with `APP_ENCRYPTION_KEY` — losing that key means re-entering them.
- Reminders run daily at 08:00, lifecycle at 01:00, tag cleanup weekly — all
  in the instance timezone.
- Semantic search: after enabling an embeddings provider, create the vector
  index once: `docker compose exec app npx --yes tsx@latest -e` is NOT needed —
  run `docker compose exec postgres psql -U documax -c "CREATE INDEX IF NOT
  EXISTS documents_embedding_hnsw ON documents USING hnsw (embedding
  vector_cosine_ops)"`.
- Admin locked out: `docker compose exec postgres psql -U documax -c
  "UPDATE settings SET data = data - 'registrationClosed' WHERE
  section='general'"` reopens signup for one new admin account.

## Development

```sh
npm install
# services: pgvector/pgvector:pg18 + redis:7 (any ports; set env accordingly)
export DATABASE_URL=postgres://documax:devpass@localhost:5440/documax
export REDIS_URL=redis://localhost:6390
export APP_ENCRYPTION_KEY=$(openssl rand -base64 32)
export APP_SESSION_SECRET=$(openssl rand -hex 32)
export STORAGE_LOCAL_PATH=/tmp/documax-docs
npm run db:migrate
npm run dev          # app
npm run worker:dev   # pipeline worker
```

Deterministic test harnesses (no live accounts needed): `scripts/db-smoke.ts`,
`storage-smoke.ts` (MinIO), `extract-smoke.ts`, `ai-smoke.ts` (fake OpenAI
server), `pipeline-smoke.ts`, `email-test.ts` (GreenMail), `telegram-test.ts`
(fake Bot API), `reminders-test.ts`, `lifecycle-test.ts`. Each file's header
documents its env and companion containers.

## Stack

Next.js App Router + Tailwind (design tokens from `DESIGN.md`) · PostgreSQL 18
with pgvector (FTS + semantic hybrid search) · BullMQ on Redis · a standalone
Node worker for the pipeline (extract → classify → embed),
ingestion polling and daily jobs · local-disk or S3-compatible storage with
per-document backends.

### Password-protected email PDFs and classification notes

Set these optional worker environment variables in your private deployment .env, then run
`docker compose up -d --force-recreate worker`. Replace the examples with your own values.

```dotenv
DOCUMAX_PDF_PASSWORDS='{"statements@bank.example":["current-password","previous-password"],"@otherbank.example":["another-password"]}'
DOCUMAX_AI_NOTES='Classify monthly bank statements as Bank Statement. Use the statement closing date as the document date.'
```

The worker opens PDFs normally first. For locked attachments it uses the latest ingestion
sender, matching an exact address before an exact @domain, ignoring case. Each list
accepts up to ten supplied passwords in order. An empty address list disables domain
fallback. Sender headers can be spoofed. Use trusted filtered mailboxes and dedicated
PDF passwords. Protect .env and container access (Compose shares .env across services).
Passwords stay out of model prompts. The original remains encrypted, while extracted
text is stored normally and text or rendered scans may reach configured AI providers.
Retry failed documents after updating passwords.

Notes go to the chat provider as system instructions for every new classification.
Keep secrets out of notes. Model compliance can vary. Use rules for deterministic
overrides. Reprocessing preserves manually curated and approved metadata.
