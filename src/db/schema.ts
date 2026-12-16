import { boolean, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import type { GraphBoard, StudyProgress } from "@web/lib/schema";
import type { Syllabus } from "@web/lib/schema";

export const demoBoards = pgTable("sketchguru_boards", {
  id: text("id").primaryKey(),
  topic: text("topic").notNull(),
  graph: jsonb("graph").$type<GraphBoard>().notNull(),
  parentBoardId: text("parent_board_id"),
  syllabusId: text("syllabus_id"),
  topicId: text("topic_id"),
  unitNumber: integer("unit_number"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const demoSyllabi = pgTable("sketchguru_syllabi", {
  id: text("id").primaryKey(),
  courseTitle: text("course_title").notNull(),
  units: jsonb("units").$type<Syllabus["units"]>().notNull(),
  excerpts: jsonb("excerpts").$type<Record<string, string>>().default({}).notNull(),
  fileSha256: text("file_sha256").notNull().unique(),
  originalFilename: text("original_filename"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const demoProgress = pgTable("sketchguru_progress", {
  boardId: text("board_id").primaryKey(),
  lastStep: integer("last_step").default(1).notNull(),
  language: text("language").$type<StudyProgress["language"]>().default("en").notNull(),
  completed: boolean("completed").default(false).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
