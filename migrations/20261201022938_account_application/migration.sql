-- Deploy the new cleanup worker first. It also runs on the previous schema.
-- Apply this migration in one transaction, then switch web traffic to the new app.
-- The deadline rename stops old workers from deleting applications at their new deadline
-- and stops old web instances from extending access or creating unlinked applications.
CREATE TABLE "application_accounts" (
	"owner_id" text PRIMARY KEY,
	"account_type" text NOT NULL,
	"application_id" uuid UNIQUE
);
--> statement-breakpoint
ALTER TABLE "applications" RENAME COLUMN "expires_at" TO "access_expires_at";--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "age" integer;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "traveller_count" integer;--> statement-breakpoint
ALTER TABLE "application_accounts" ADD CONSTRAINT "application_accounts_application_id_applications_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE SET NULL;
--> statement-breakpoint
-- Keep every legacy row and file. The previous workflow served individual applicants.
INSERT INTO "application_accounts" ("owner_id", "account_type", "application_id")
SELECT DISTINCT ON ("owner_id") "owner_id", 'individual', "id"
FROM "applications"
ORDER BY "owner_id", "updated_at" DESC, "created_at" DESC, "id" DESC;
--> statement-breakpoint
UPDATE "applications" SET "access_expires_at" = "created_at" + INTERVAL '720 hours';
