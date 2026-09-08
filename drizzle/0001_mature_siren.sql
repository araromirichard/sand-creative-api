DROP INDEX "admin_users_email_key";--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "invoice_url" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "invoice_public_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_users_email_key" ON "admin_users" USING btree (lower(
    "email"
    ));