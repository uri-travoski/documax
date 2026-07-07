CREATE TABLE "vendors" (
	"id" serial PRIMARY KEY NOT NULL,
	"public_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vendors_public_id_unique" UNIQUE("public_id"),
	CONSTRAINT "vendors_name_unique" UNIQUE("name")
);
--> statement-breakpoint
INSERT INTO "vendors" ("name") SELECT DISTINCT "vendor" FROM "documents" WHERE "vendor" IS NOT NULL AND "vendor" <> '' ON CONFLICT ("name") DO NOTHING;
