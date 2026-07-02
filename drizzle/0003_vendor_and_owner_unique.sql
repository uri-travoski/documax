ALTER TABLE "documents" ADD COLUMN "vendor" text;--> statement-breakpoint
ALTER TABLE "owners" ADD CONSTRAINT "owners_name_unique" UNIQUE("name");