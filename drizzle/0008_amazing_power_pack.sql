ALTER TABLE "documents" ADD COLUMN "curated_at" timestamp with time zone;--> statement-breakpoint
UPDATE "documents" SET "curated_at" = "reviewed_at" WHERE "reviewed_at" IS NOT NULL;
