import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
export const entries = sqliteTable(
  "entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    occurredAt: text("occurred_at").notNull(),
    photoId: text("photo_id"),
    notes: text("notes").notNull().default(""),
    details: text("details").notNull().default("{}"),
    conversation: text("conversation").notNull().default("[]"),
    aiReview: text("ai_review"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("entries_user_time").on(t.userId, t.occurredAt)],
);
export const photos = sqliteTable("photos", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  objectKey: text("object_key").notNull(),
  contentType: text("content_type").notNull(),
  createdAt: text("created_at").notNull(),
});
export const preferences = sqliteTable("preferences", {
  userId: text("user_id").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const reports = sqliteTable("reports", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  observations: text("observations").notNull().default("[]"),
  sources: text("sources").notNull().default("[]"),
  createdAt: text("created_at").notNull(),
});
export const measurements = sqliteTable(
  "measurements",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    date: text("date").notNull(),
    source: text("source").notNull(),
    metric: text("metric").notNull(),
    value: text("value").notNull(),
    unit: text("unit").notNull(),
    importedAt: text("imported_at").notNull(),
  },
  (t) => [index("measurements_user_date").on(t.userId, t.date)],
);
export const aiSessions = sqliteTable("ai_sessions", {
  entryId: text("entry_id").primaryKey(),
  userId: text("user_id").notNull(),
  conversation: text("conversation").notNull(),
  review: text("review").notNull(),
  updatedAt: text("updated_at").notNull(),
});
export const aiBudgets = sqliteTable("ai_budgets", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  month: text("month").notNull(),
  reservedCents: integer("reserved_cents").notNull().default(0),
});
export const aiAttempts = sqliteTable("ai_attempts", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  entryId: text("entry_id").notNull(),
  status: text("status").notNull(),
  result: text("result"),
  createdAt: text("created_at").notNull(),
});
export const substances = sqliteTable(
  "substances",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    value: text("value").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("substances_user").on(t.userId)],
);
export const foods = sqliteTable(
  "foods",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    identityKey: text("identity_key").notNull(),
    value: text("value").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("foods_user").on(t.userId), index("foods_identity").on(t.userId, t.identityKey)],
);
