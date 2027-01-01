import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Anonymous player profile keyed by a random id held in the browser. */
export const profiles = pgTable("profiles", {
  id: text("id").primaryKey(),
  data: jsonb("data").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const matchResults = pgTable("match_results", {
  id: serial("id").primaryKey(),
  profileId: text("profile_id").notNull(),
  mode: text("mode").notNull(),
  map: text("map").notNull(),
  online: boolean("online").notNull().default(false),
  kills: integer("kills").notNull(),
  deaths: integer("deaths").notNull(),
  score: integer("score").notNull(),
  result: text("result").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("match_results_profile_idx").on(t.profileId)]);
