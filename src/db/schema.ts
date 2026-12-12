import { relations } from 'drizzle-orm';
import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  workStartHour: integer('work_start_hour').notNull().default(8),
  workEndHour: integer('work_end_hour').notNull().default(21),
  focusMinutes: integer('focus_minutes').notNull().default(25),
  shortBreakMinutes: integer('short_break_minutes').notNull().default(5),
  longBreakMinutes: integer('long_break_minutes').notNull().default(15),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull().default(150),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const tasks = pgTable('tasks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull().default('Study'),
  priority: text('priority').notNull().default('medium'), // critical | high | medium | low
  status: text('status').notNull().default('pending'), // pending | in_progress | completed
  estimatedMinutes: integer('estimated_minutes').notNull().default(50),
  deadline: timestamp('deadline'),
  scheduledStart: timestamp('scheduled_start'),
  scheduledEnd: timestamp('scheduled_end'),
  priorityScore: integer('priority_score').notNull().default(50),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const focusSessions = pgTable('focus_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  taskId: integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
  sessionType: text('session_type').notNull().default('focus'), // focus | short_break | long_break
  durationMinutes: integer('duration_minutes').notNull(),
  startedAt: timestamp('started_at').notNull(),
  completedAt: timestamp('completed_at').notNull(),
  notes: text('notes').notNull().default(''),
});

export const pomodoroStates = pgTable('pomodoro_states', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  mode: text('mode').notNull().default('focus'), // focus | short_break | long_break
  status: text('status').notNull().default('idle'), // idle | running | paused
  targetEndAt: timestamp('target_end_at'),
  remainingSeconds: integer('remaining_seconds').notNull().default(1500),
  completedCycleCount: integer('completed_cycle_count').notNull().default(0),
  activeTaskId: integer('active_task_id').references(() => tasks.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  tasks: many(tasks),
  focusSessions: many(focusSessions),
  pomodoroState: one(pomodoroStates, {
    fields: [users.id],
    references: [pomodoroStates.userId],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  user: one(users, {
    fields: [tasks.userId],
    references: [users.id],
  }),
  focusSessions: many(focusSessions),
}));

export const focusSessionsRelations = relations(focusSessions, ({ one }) => ({
  user: one(users, {
    fields: [focusSessions.userId],
    references: [users.id],
  }),
  task: one(tasks, {
    fields: [focusSessions.taskId],
    references: [tasks.id],
  }),
}));

export const pomodoroStatesRelations = relations(pomodoroStates, ({ one }) => ({
  user: one(users, {
    fields: [pomodoroStates.userId],
    references: [users.id],
  }),
  activeTask: one(tasks, {
    fields: [pomodoroStates.activeTaskId],
    references: [tasks.id],
  }),
}));
