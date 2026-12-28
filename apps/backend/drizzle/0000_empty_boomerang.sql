CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" varchar(64) NOT NULL,
	"relative_path" text NOT NULL,
	"collection" varchar(32) NOT NULL,
	"file_type" varchar(16) NOT NULL,
	"language" varchar(16) NOT NULL,
	"title" varchar(255) NOT NULL,
	"problem_id" varchar(64),
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"file_path" text,
	"content_hash" char(64) NOT NULL,
	"status" varchar(16) NOT NULL,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_chunk_count_check" CHECK ("documents"."chunk_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "source_syncs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" varchar(64) NOT NULL,
	"status" varchar(16) NOT NULL,
	"added_count" integer DEFAULT 0 NOT NULL,
	"updated_count" integer DEFAULT 0 NOT NULL,
	"deleted_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "documents_source_path_unique" ON "documents" USING btree ("source_id","relative_path");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_upload_hash_unique" ON "documents" USING btree ("content_hash") WHERE "documents"."source_id" = 'upload';--> statement-breakpoint
CREATE INDEX "documents_collection_idx" ON "documents" USING btree ("collection");--> statement-breakpoint
CREATE INDEX "documents_status_idx" ON "documents" USING btree ("status");--> statement-breakpoint
CREATE INDEX "documents_created_at_idx" ON "documents" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "source_syncs_running_unique" ON "source_syncs" USING btree ("source_id") WHERE "source_syncs"."status" = 'running';