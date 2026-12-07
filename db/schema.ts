import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import type { UIMessage } from "ai"

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Clerk organization id (`auth().orgId`), not a foreign key.
    orgId: text("org_id").notNull(),
    title: text("title").notNull(),
    // The game's chat thread, stored whole as AI SDK UI messages.
    messages: jsonb("messages").$type<UIMessage[]>().notNull().default([]),
    // Set once the game's Trigger.dev chat session exists, so the page knows it
    // can reconnect to the reply stream instead of starting a new one.
    chatSessionStarted: boolean("chat_session_started")
      .notNull()
      .default(false),
    // The chat stream's resume cursor, written with `messages` in one update so
    // a reload never replays a reply that is already stored.
    lastEventId: text("last_event_id"),
    // The game's Daytona sandbox, created when its chat starts.
    sandboxId: text("sandbox_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`)
      .$onUpdate(() => new Date()),
  },
  (table) => [
    // Games are always read scoped to an org, usually newest first. The
    // leading org_id also serves plain `where org_id = ?` lookups.
    index("games_org_id_created_at_idx").on(
      table.orgId,
      table.createdAt.desc()
    ),
  ]
)

export type Game = typeof games.$inferSelect
export type NewGame = typeof games.$inferInsert

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Clerk organization id (`auth().orgId`), not a foreign key.
    orgId: text("org_id").notNull(),
    // What the row is for, e.g. `step:<responseId>`. Unique per org, so
    // recording the same entry twice is a no-op rather than a double charge.
    entryKey: text("entry_key").notNull(),
    // Billionths of a dollar; negative for spend, positive for credit.
    amount: bigint("amount", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    // The leading org_id also serves plain `where org_id = ?` lookups.
    unique("credit_ledger_org_id_entry_key_unique").on(
      table.orgId,
      table.entryKey
    ),
  ]
)

export type CreditLedgerEntry = typeof creditLedger.$inferSelect
export type NewCreditLedgerEntry = typeof creditLedger.$inferInsert
