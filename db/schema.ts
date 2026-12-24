import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const hazards = sqliteTable('hazards',{id:text('id').primaryKey(),data:text('data').notNull(),version:integer('version').notNull().default(1)});
export const officers = sqliteTable('officers',{email:text('email').primaryKey(),name:text('name').notNull(),addedBy:text('added_by').notNull()});
