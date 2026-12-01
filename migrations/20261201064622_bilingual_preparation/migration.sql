ALTER TABLE "applications" ADD COLUMN "essay_generation" jsonb;--> statement-breakpoint
ALTER TABLE "evidence_items" ADD COLUMN "not_applicable" boolean DEFAULT false NOT NULL;