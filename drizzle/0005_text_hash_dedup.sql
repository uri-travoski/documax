ALTER TABLE "documents" ADD COLUMN "text_hash" text;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_text_hash_unique" UNIQUE("text_hash");