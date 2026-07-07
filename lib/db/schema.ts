import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

const EMBEDDING_DIMENSION = Number(process.env.EMBEDDING_DIMENSION ?? 1536);

// tsvector has no built-in drizzle type; the column is DB-generated and read-only
const tsvector = customType<{ data: string }>({
  dataType: () => "tsvector",
});

export const roleEnum = pgEnum("role", ["admin", "user", "api_user"]);
export const channelEnum = pgEnum("channel", ["web", "email", "telegram"]);
export const ruleMatchEnum = pgEnum("rule_match", ["all", "any"]);
export const processingStatusEnum = pgEnum("processing_status", [
  "ingesting",
  "unprocessed",
  "processing",
  "retrying",
  "failed_ingestion",
  "failed_ai",
  "ai_processed",
]);
export const lifecycleStatusEnum = pgEnum("lifecycle_status", [
  "current",
  "expired",
  "archived",
  "voided",
]);
export const extractionMethodEnum = pgEnum("extraction_method", [
  "pdf-text",
  "docx",
  "xlsx",
  "pptx",
  "vision",
  "text-sniff",
  "none",
]);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: roleEnum("role").notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // hashed session token
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const apiKeys = pgTable("api_keys", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  keyHash: text("key_hash").notNull().unique(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  enabled: boolean("enabled").notNull().default(true),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// "Document users" in the UI — people a document belongs to / is for; also the
// reminder recipients. Name is unique so it can be managed as a taxonomy list.
export const owners = pgTable("owners", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  email: text("email"),
  telegramId: text("telegram_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documentTypes = pgTable("document_types", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const tags = pgTable("tags", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Curated vendor vocabulary (managed in Settings > Taxonomy). documents.vendor
// stays a free-text value; the AI upserts each extracted vendor here so the list
// self-populates, and users can add their own.
export const vendors = pgTable("vendors", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiProviders = pgTable(
  "ai_providers",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
    name: text("name").notNull(),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    apiKeyEncrypted: text("api_key_encrypted").notNull(),
    supportsChat: boolean("supports_chat").notNull().default(false),
    supportsVision: boolean("supports_vision").notNull().default(false),
    supportsEmbeddings: boolean("supports_embeddings").notNull().default(false),
    embeddingModel: text("embedding_model"),
    embeddingDimension: integer("embedding_dimension"),
    isActiveEmbeddings: boolean("is_active_embeddings").notNull().default(false),
    priority: integer("priority").notNull().default(100),
    rpm: integer("rpm").notNull().default(60),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // at most one active embeddings provider; activation clears others in the
    // same transaction (docs/gotchas.md)
    uniqueIndex("ai_providers_active_embeddings_uq")
      .on(t.isActiveEmbeddings)
      .where(sql`is_active_embeddings`),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: serial("id").primaryKey(),
    publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
    fileHash: text("file_hash").notNull().unique(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type"),
    sourceExt: text("source_ext"),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    storageProvider: text("storage_provider").notNull(),
    storageKey: text("storage_key").notNull(),
    extractionMethod: extractionMethodEnum("extraction_method"),
    processingStatus: processingStatusEnum("processing_status")
      .notNull()
      .default("ingesting"),
    processingError: text("processing_error"),
    lifecycleStatus: lifecycleStatusEnum("lifecycle_status")
      .notNull()
      .default("current"),
    name: text("name"),
    vendor: text("vendor"), // AI-extracted, user-editable (e.g. "Woolworths")
    rulesAppliedAt: timestamp("rules_applied_at", { withTimezone: true }),
    appliedRules: jsonb("applied_rules"), // string[] snapshot of rule names that fired
    // hash of normalized extracted text — catches the same document re-arriving
    // as different bytes (re-export/re-scan). NULL for empty/too-short text;
    // Postgres UNIQUE treats NULLs as distinct so many NULLs coexist.
    textHash: text("text_hash").unique(),
    notes: text("notes"), // free-text notes, user-editable
    // per-document reminder horizons (days); NULL falls back to the global
    // reminderIntervals in Preferences
    reminderIntervals: jsonb("reminder_intervals").$type<number[]>(),
    aiSummary: text("ai_summary"),
    aiConfidence: integer("ai_confidence"),
    aiProviderId: integer("ai_provider_id").references(() => aiProviders.id, {
      onDelete: "set null",
    }),
    aiVisionProviderId: integer("ai_vision_provider_id").references(
      () => aiProviders.id,
      { onDelete: "set null" },
    ),
    documentDate: date("document_date"),
    expiryDate: date("expiry_date"),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    currency: text("currency"),
    extractedText: text("extracted_text"),
    extractedTextTsv: tsvector("extracted_text_tsv").generatedAlwaysAs(
      sql`to_tsvector('english', coalesce(extracted_text, ''))`,
    ),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSION }),
    embeddingModel: text("embedding_model"),
    embeddedAt: timestamp("embedded_at", { withTimezone: true }),
    extractedAt: timestamp("extracted_at", { withTimezone: true }),
    aiProcessedAt: timestamp("ai_processed_at", { withTimezone: true }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: integer("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    // set when a human edits metadata or approves the doc; guards against a later
    // Reprocess/Retry re-deriving AI metadata over hand-curated values
    curatedAt: timestamp("curated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("documents_tsv_idx").using("gin", t.extractedTextTsv),
    index("documents_inbox_idx").on(t.reviewedAt, t.createdAt),
    index("documents_expiry_idx").on(t.expiryDate),
    index("documents_lifecycle_idx").on(t.lifecycleStatus),
    // HNSW index on embedding is intentionally NOT in migrations; it is
    // created on demand once embeddings are enabled (docs/gotchas.md)
  ],
);

export const documentOwners = pgTable(
  "document_owners",
  {
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ownerId: integer("owner_id")
      .notNull()
      .references(() => owners.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.ownerId] })],
);

export const documentTypeLinks = pgTable(
  "document_type_links",
  {
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    typeId: integer("type_id")
      .notNull()
      .references(() => documentTypes.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.typeId] })],
);

export const documentCategories = pgTable(
  "document_categories",
  {
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.categoryId] })],
);

export const documentTags = pgTable(
  "document_tags",
  {
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.tagId] })],
);

export const ingestionEvents = pgTable(
  "ingestion_events",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    channel: channelEnum("channel").notNull(),
    senderEmail: text("sender_email"),
    senderTelegramId: text("sender_telegram_id"),
    senderTelegramUsername: text("sender_telegram_username"),
    subject: text("subject"),
    ip: text("ip"),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    apiKeyId: integer("api_key_id").references(() => apiKeys.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ingestion_events_document_idx").on(t.documentId)],
);

export const settings = pgTable("settings", {
  section: text("section").primaryKey(),
  data: jsonb("data").notNull().default(sql`'{}'::jsonb`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Post-AI automation. conditions/actions are validated JSON shapes (lib/rules).
export const rules = pgTable("rules", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  matchLogic: ruleMatchEnum("match_logic").notNull().default("all"),
  conditions: jsonb("conditions").notNull().default(sql`'[]'::jsonb`),
  actions: jsonb("actions").notNull().default(sql`'[]'::jsonb`),
  hitCount: integer("hit_count").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sentReminders = pgTable(
  "sent_reminders",
  {
    id: serial("id").primaryKey(),
    documentId: integer("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    horizonDays: integer("horizon_days").notNull(),
    channel: text("channel").notNull(), // 'email' | 'telegram'
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sent_reminders_once_uq").on(t.documentId, t.horizonDays, t.channel),
  ],
);

export const telegramSenders = pgTable("telegram_senders", {
  id: serial("id").primaryKey(),
  publicId: uuid("public_id").notNull().unique().default(sql`gen_random_uuid()`),
  telegramId: text("telegram_id").notNull().unique(),
  username: text("username"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
