import { sql } from "drizzle-orm";
import {
  char, check, index, integer, pgTable, text, timestamp,
  uniqueIndex, uuid, varchar,
} from "drizzle-orm/pg-core";

export const sourceSyncs = pgTable(
  "source_syncs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: varchar("source_id", { length: 64 }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    addedCount: integer("added_count").notNull().default(0),
    updatedCount: integer("updated_count").notNull().default(0),
    deletedCount: integer("deleted_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("source_syncs_running_unique")
      .on(t.sourceId)
      .where(sql`${t.status} = 'running'`),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: varchar("source_id", { length: 64 }).notNull(),
    relativePath: text("relative_path").notNull(),
    collection: varchar("collection", { length: 32 }).notNull(),
    fileType: varchar("file_type", { length: 16 }).notNull(),
    language: varchar("language", { length: 16 }).notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    problemId: varchar("problem_id", { length: 64 }),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    filePath: text("file_path"),
    contentHash: char("content_hash", { length: 64 }).notNull(),
    status: varchar("status", { length: 16 }).notNull(),
    chunkCount: integer("chunk_count").notNull().default(0),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("documents_source_path_unique").on(t.sourceId, t.relativePath),
    uniqueIndex("documents_upload_hash_unique")
      .on(t.contentHash)
      .where(sql`${t.sourceId} = 'upload'`),
    index("documents_collection_idx").on(t.collection),
    index("documents_status_idx").on(t.status),
    index("documents_created_at_idx").on(t.createdAt.desc()),
    check("documents_chunk_count_check", sql`${t.chunkCount} >= 0`),
  ],
);
