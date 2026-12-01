import {
  boolean, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid, varchar,
} from "drizzle-orm/pg-core";
import type { Answers, Step, TemplateKind } from "../../lib/workspace/model";
import type { EnglishWording } from "../../lib/workspace/handoff";
import type { RegistrationMode } from "../../lib/workspace/draft-start";
import type { DocumentLanguage, DocumentUse, FileInspection } from "../../lib/workspace/document-checks";

export const usersTable = pgTable("users", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: varchar({ length: 255 }).notNull(),
  age: integer().notNull(),
  email: varchar({ length: 255 }).notNull().unique(),
});

export const realtimeProbes = pgTable("lexvia_realtime_probes", {
  id: uuid().primaryKey(),
  marker: text().notNull(),
});

export type SavedTemplate = {
  body: string; fingerprint: string; source?: "openai" | "local"; edited?: boolean;
  mandarin?: string; mandarinFingerprint?: string; mandarinSource?: "openai" | "local"; mandarinEdited?: boolean;
};
export type EssayGeneration = { token: string; fingerprint: string; until: number; failed?: boolean };
const time = (name: string) => timestamp(name, { withTimezone: true });

export const applications = pgTable("applications", {
  id: uuid().primaryKey().defaultRandom(),
  ownerId: text("owner_id").notNull(),
  age: integer(),
  travellerCount: integer("traveller_count"),
  guideVersion: text("guide_version").notNull(),
  lastStep: text("last_step").$type<Step>().notNull().default("identity"),
  revision: integer().notNull().default(1),
  templates: jsonb().$type<Partial<Record<TemplateKind, SavedTemplate>>>().notNull().default({}),
  essayGeneration: jsonb("essay_generation").$type<EssayGeneration>(),
  createdAt: time("created_at").notNull().defaultNow(),
  updatedAt: time("updated_at").notNull().defaultNow(),
  expiresAt: time("access_expires_at").notNull(),
}, table => [
  index("applications_owner_idx").on(table.ownerId, table.updatedAt),
  index("applications_expiry_idx").on(table.expiresAt),
]);

// A single account slot survives deletion of its current application.
export const applicationAccounts = pgTable("application_accounts", {
  ownerId: text("owner_id").primaryKey(),
  accountType: text("account_type").$type<RegistrationMode>().notNull(),
  applicationId: uuid("application_id").unique().references(() => applications.id, { onDelete: "set null" }),
});

export const applicantDetails = pgTable("applicant_details", {
  applicationId: uuid("application_id").primaryKey().references(() => applications.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  answers: jsonb().$type<Answers>().notNull(),
  englishWording: jsonb("english_wording").$type<EnglishWording>().notNull().default({}),
});

export const evidenceItems = pgTable("evidence_items", {
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  evidenceKey: text("evidence_key").notNull(),
  note: text().notNull().default(""),
  notApplicable: boolean("not_applicable").notNull().default(false),
}, table => [primaryKey({ columns: [table.applicationId, table.evidenceKey] })]);

export const documents = pgTable("documents", {
  id: uuid().primaryKey().defaultRandom(),
  requestId: uuid("request_id").notNull(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  ownerId: text("owner_id").notNull(),
  evidenceKey: text("evidence_key").notNull(),
  kind: text().$type<"original" | "translation">().notNull(),
  originalId: uuid("original_id"),
  fileName: text("file_name").notNull(),
  mediaType: text("media_type").notNull(),
  size: integer().notNull(),
  language: text().$type<DocumentLanguage>().notNull().default("unknown"),
  intendedUse: text("intended_use").$type<DocumentUse>().notNull().default("unknown"),
  fileInspection: text("file_inspection").$type<FileInspection>().notNull().default("unknown"),
  referenceOnly: boolean("reference_only").notNull().default(false),
  state: text().$type<"pending" | "ready">().notNull().default("pending"),
  createdAt: time("created_at").notNull().defaultNow(),
}, table => [
  unique("documents_request_id").on(table.applicationId, table.requestId),
  index("documents_state_created_idx").on(table.state, table.createdAt),
]);

// Cleanup outlives a draft. Only opaque object identifiers survive deletion.
export const storageCleanup = pgTable("storage_cleanup", {
  documentId: uuid("document_id").notNull(),
  kind: text().$type<"staging" | "final">().notNull(),
  dueAt: time("due_at").notNull(),
  attempts: integer().notNull().default(0),
}, table => [
  primaryKey({ columns: [table.documentId, table.kind] }),
  index("storage_cleanup_due_idx").on(table.dueAt),
]);

// UTC-day counters for providers, guest pseudonyms and signed-in accounts.
export const assistantUsage = pgTable("assistant_usage", {
  ownerId: text("owner_id").primaryKey(),
  day: text().notNull(),
  attempts: integer().notNull(),
});
