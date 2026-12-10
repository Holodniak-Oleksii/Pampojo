ALTER TABLE "exercise" DROP CONSTRAINT "exercise_owner_id_user_id_fk";
--> statement-breakpoint
ALTER TABLE "exercise" ADD COLUMN "is_public" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise" ADD COLUMN "published_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exercise_public_idx" ON "exercise" USING btree ("id") WHERE "exercise"."is_public" and "exercise"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "exercise" ADD CONSTRAINT "exercise_public_published" CHECK (not "exercise"."is_public" or "exercise"."published_at" is not null);