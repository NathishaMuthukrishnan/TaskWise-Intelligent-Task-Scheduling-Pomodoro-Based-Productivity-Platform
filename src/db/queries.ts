import { and, desc, eq, gte, ne } from 'drizzle-orm';
import { db, hasDatabaseConfig } from './index.ts';
import { initializeDatabase } from './init.ts';
import { focusSessions, pomodoroStates, tasks, users } from './schema.ts';
import {
  buildReschedulePlan,
  computePriorityScore,
  findAvailableSlots,
  hasTimeOverlap,
} from '../lib/scheduler.ts';

export type DbUser = typeof users.$inferSelect;
export type DbTask = typeof tasks.$inferSelect;
export type DbFocusSession = typeof focusSessions.$inferSelect;
export type DbPomodoroState = typeof pomodoroStates.$inferSelect;

export class ConflictError extends Error {
  conflictWith: {
    id: number;
    title: string;
    scheduledStart: Date | null;
    scheduledEnd: Date | null;
  };
  suggestedSlots: ReturnType<typeof findAvailableSlots>;

  constructor(
    message: string,
    conflictWith: {
      id: number;
      title: string;
      scheduledStart: Date | null;
      scheduledEnd: Date | null;
    },
    suggestedSlots: ReturnType<typeof findAvailableSlots>,
  ) {
    super(message);
    this.name = 'ConflictError';
    this.conflictWith = conflictWith;
    this.suggestedSlots = suggestedSlots;
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

async function upsertUserAndPomodoroState(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}): Promise<DbUser> {
  const result = await db
    .insert(users)
    .values({
      uid: params.uid,
      email: params.email,
      displayName: params.displayName || params.email.split('@')[0] || 'User',
      photoUrl: params.photoUrl || '',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: {
        email: params.email,
        ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
      },
    })
    .returning();

  const user = result[0];

  // Ensure a pomodoro_states row exists for this user
  await db
    .insert(pomodoroStates)
    .values({
      userId: user.id,
      mode: 'focus',
      status: 'idle',
      remainingSeconds: user.focusMinutes * 60,
      completedCycleCount: 0,
    })
    .onConflictDoNothing({ target: pomodoroStates.userId });

  return user;
}

export async function getOrCreateUser(params: {
  uid: string;
  email: string;
  displayName?: string;
  photoUrl?: string;
}): Promise<DbUser> {
  if (!hasDatabaseConfig()) {
    console.error(
      'Database configuration missing: set DATABASE_URL or SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME.',
    );
    throw new DatabaseConfigError(
      'The workspace database is temporarily unavailable. Please try again later.',
    );
  }

  try {
    return await upsertUserAndPomodoroState(params);
  } catch (error) {
    const pgCode =
      (error as { code?: string; cause?: { code?: string } })?.code ||
      (error as { cause?: { code?: string } })?.cause?.code;
    if (pgCode === '42P01') {
      console.warn('Database schema missing (42P01); attempting automatic initialization...');
      const initResult = await initializeDatabase({ force: true });
      if (initResult.initialized) {
        try {
          return await upsertUserAndPomodoroState(params);
        } catch (retryError) {
          console.error('Database user upsert retry failed after initialization:', retryError);
          throw new Error('Database query failed. Please try again later.', { cause: retryError });
        }
      }
      console.error(
        'Database schema missing (42P01): run "npm run db:push" or "npm run db:init" against the configured PostgreSQL database.',
      );
      throw new DatabaseConfigError(
        'The workspace database is not initialized yet. Please try again later.',
      );
    }
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateUserPreferences(
  userId: number,
  prefs: {
    displayName?: string;
    workStartHour?: number;
    workEndHour?: number;
    focusMinutes?: number;
    shortBreakMinutes?: number;
    longBreakMinutes?: number;
    dailyGoalMinutes?: number;
  },
): Promise<DbUser> {
  try {
    const updated = await db
      .update(users)
      .set(prefs)
      .where(eq(users.id, userId))
      .returning();
    if (!updated[0]) {
      throw new NotFoundError('User profile not found');
    }
    return updated[0];
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to update user preferences:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listUserTasks(userId: number): Promise<DbTask[]> {
  try {
    const rows = await db
      .select()
      .from(tasks)
      .where(eq(tasks.userId, userId))
      .orderBy(desc(tasks.priorityScore), desc(tasks.createdAt));

    const now = new Date();
    return rows.map((row) => ({
      ...row,
      priorityScore: computePriorityScore(row, now),
    }));
  } catch (error) {
    console.error('Failed to list user tasks:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

async function assertNoOverlap(params: {
  user: DbUser;
  start: Date;
  end: Date;
  excludeTaskId?: number;
}) {
  const userTasks = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.userId, params.user.id), ne(tasks.status, 'completed')));

  const scheduled = userTasks.filter(
    (t) =>
      t.scheduledStart &&
      t.scheduledEnd &&
      (params.excludeTaskId === undefined || t.id !== params.excludeTaskId),
  );

  for (const existing of scheduled) {
    if (hasTimeOverlap(params.start, params.end, existing.scheduledStart!, existing.scheduledEnd!)) {
      const durationMinutes = Math.max(
        15,
        Math.round((params.end.getTime() - params.start.getTime()) / (1000 * 60)),
      );
      const suggestedSlots = findAvailableSlots({
        durationMinutes,
        existingBlocks: scheduled.map((t) => ({
          id: t.id,
          title: t.title,
          start: t.scheduledStart!,
          end: t.scheduledEnd!,
        })),
        workStartHour: params.user.workStartHour,
        workEndHour: params.user.workEndHour,
        excludeTaskId: params.excludeTaskId,
      });

      throw new ConflictError(
        `This time slot overlaps with "${existing.title}".`,
        {
          id: existing.id,
          title: existing.title,
          scheduledStart: existing.scheduledStart,
          scheduledEnd: existing.scheduledEnd,
        },
        suggestedSlots,
      );
    }
  }
}

export async function createUserTask(
  user: DbUser,
  input: {
    title: string;
    description?: string;
    category: string;
    priority: string;
    status: string;
    estimatedMinutes: number;
    deadline: Date | null;
    scheduledStart: Date | null;
    scheduledEnd: Date | null;
  },
): Promise<DbTask> {
  try {
    if (input.scheduledStart && input.scheduledEnd && input.status !== 'completed') {
      await assertNoOverlap({
        user,
        start: input.scheduledStart,
        end: input.scheduledEnd,
      });
    }

    const score = computePriorityScore({
      priority: input.priority,
      deadline: input.deadline,
      estimatedMinutes: input.estimatedMinutes,
      status: input.status,
    });

    const [created] = await db
      .insert(tasks)
      .values({
        userId: user.id,
        title: input.title,
        description: input.description ?? '',
        category: input.category,
        priority: input.priority,
        status: input.status,
        estimatedMinutes: input.estimatedMinutes,
        deadline: input.deadline,
        scheduledStart: input.scheduledStart,
        scheduledEnd: input.scheduledEnd,
        priorityScore: score,
        completedAt: input.status === 'completed' ? new Date() : null,
      })
      .returning();

    return created;
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Failed to create task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function updateUserTask(
  user: DbUser,
  taskId: number,
  patch: {
    title?: string;
    description?: string;
    category?: string;
    priority?: string;
    status?: string;
    estimatedMinutes?: number;
    deadline?: Date | null;
    scheduledStart?: Date | null;
    scheduledEnd?: Date | null;
  },
): Promise<DbTask> {
  try {
    const existingRows = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new NotFoundError('Task not found');
    }

    const nextStatus = patch.status ?? existing.status;
    const nextStart = patch.scheduledStart !== undefined ? patch.scheduledStart : existing.scheduledStart;
    const nextEnd = patch.scheduledEnd !== undefined ? patch.scheduledEnd : existing.scheduledEnd;

    if (nextStart && nextEnd && nextStatus !== 'completed') {
      await assertNoOverlap({
        user,
        start: nextStart,
        end: nextEnd,
        excludeTaskId: taskId,
      });
    }

    const nextPriority = patch.priority ?? existing.priority;
    const nextDeadline = patch.deadline !== undefined ? patch.deadline : existing.deadline;
    const nextEstimated = patch.estimatedMinutes ?? existing.estimatedMinutes;

    const nextScore = computePriorityScore({
      priority: nextPriority,
      deadline: nextDeadline,
      estimatedMinutes: nextEstimated,
      status: nextStatus,
    });

    let nextCompletedAt = existing.completedAt;
    if (patch.status === 'completed' && existing.status !== 'completed') {
      nextCompletedAt = new Date();
    } else if (patch.status && patch.status !== 'completed') {
      nextCompletedAt = null;
    }

    const [updated] = await db
      .update(tasks)
      .set({
        ...patch,
        priorityScore: nextScore,
        completedAt: nextCompletedAt,
        updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, user.id)))
      .returning();

    return updated;
  } catch (error) {
    if (error instanceof ConflictError || error instanceof NotFoundError) throw error;
    console.error('Failed to update task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function deleteUserTask(userId: number, taskId: number): Promise<void> {
  try {
    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });

    if (deleted.length === 0) {
      throw new NotFoundError('Task not found');
    }
  } catch (error) {
    if (error instanceof NotFoundError) throw error;
    console.error('Failed to delete task:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function suggestSlotsForUser(
  user: DbUser,
  params: {
    durationMinutes: number;
    priority?: string;
    deadline?: Date | null;
    excludeTaskId?: number;
  },
) {
  try {
    const userTasks = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, user.id), ne(tasks.status, 'completed')));

    const existingBlocks = userTasks
      .filter((t) => t.scheduledStart && t.scheduledEnd)
      .map((t) => ({
        id: t.id,
        title: t.title,
        start: t.scheduledStart!,
        end: t.scheduledEnd!,
      }));

    return findAvailableSlots({
      durationMinutes: params.durationMinutes,
      existingBlocks,
      workStartHour: user.workStartHour,
      workEndHour: user.workEndHour,
      priority: params.priority,
      deadline: params.deadline,
      excludeTaskId: params.excludeTaskId,
      searchDays: 7,
    });
  } catch (error) {
    console.error('Failed to suggest schedule slots:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function previewOrApplyReschedule(user: DbUser, apply: boolean) {
  try {
    const userTasks = await db.select().from(tasks).where(eq(tasks.userId, user.id));
    const proposals = buildReschedulePlan({
      tasks: userTasks,
      workStartHour: user.workStartHour,
      workEndHour: user.workEndHour,
    });

    if (!apply || proposals.length === 0) {
      return { applied: false, proposals };
    }

    const updatedTasks: DbTask[] = [];
    for (const proposal of proposals) {
      const [updated] = await db
        .update(tasks)
        .set({
          scheduledStart: new Date(proposal.newStart),
          scheduledEnd: new Date(proposal.newEnd),
          updatedAt: new Date(),
        })
        .where(and(eq(tasks.id, proposal.taskId), eq(tasks.userId, user.id)))
        .returning();
      if (updated) updatedTasks.push(updated);
    }

    return { applied: true, proposals, updatedTasks };
  } catch (error) {
    console.error('Failed to auto-reschedule tasks:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getPomodoroState(user: DbUser): Promise<DbPomodoroState> {
  try {
    const rows = await db
      .select()
      .from(pomodoroStates)
      .where(eq(pomodoroStates.userId, user.id))
      .limit(1);

    if (rows[0]) return rows[0];

    const [created] = await db
      .insert(pomodoroStates)
      .values({
        userId: user.id,
        mode: 'focus',
        status: 'idle',
        remainingSeconds: user.focusMinutes * 60,
        completedCycleCount: 0,
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Failed to fetch pomodoro state:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function savePomodoroState(
  userId: number,
  patch: {
    mode?: string;
    status?: string;
    targetEndAt?: Date | null;
    remainingSeconds?: number;
    completedCycleCount?: number;
    activeTaskId?: number | null;
  },
): Promise<DbPomodoroState> {
  try {
    if (patch.activeTaskId) {
      const ownedTask = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, patch.activeTaskId), eq(tasks.userId, userId)))
        .limit(1);
      if (!ownedTask[0]) {
        patch.activeTaskId = null;
      }
    }

    const [updated] = await db
      .insert(pomodoroStates)
      .values({
        userId,
        mode: patch.mode ?? 'focus',
        status: patch.status ?? 'idle',
        targetEndAt: patch.targetEndAt ?? null,
        remainingSeconds: patch.remainingSeconds ?? 1500,
        completedCycleCount: patch.completedCycleCount ?? 0,
        activeTaskId: patch.activeTaskId ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: pomodoroStates.userId,
        set: {
          ...patch,
          updatedAt: new Date(),
        },
      })
      .returning();

    return updated;
  } catch (error) {
    console.error('Failed to save pomodoro state:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function recordFocusSession(
  userId: number,
  input: {
    taskId?: number | null;
    sessionType: string;
    durationMinutes: number;
    startedAt: Date;
    completedAt: Date;
    notes?: string;
  },
): Promise<DbFocusSession> {
  try {
    let validTaskId: number | null = null;
    if (input.taskId) {
      const ownedTask = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, input.taskId), eq(tasks.userId, userId)))
        .limit(1);
      if (ownedTask[0]) {
        validTaskId = ownedTask[0].id;
      }
    }

    const [created] = await db
      .insert(focusSessions)
      .values({
        userId,
        taskId: validTaskId,
        sessionType: input.sessionType,
        durationMinutes: input.durationMinutes,
        startedAt: input.startedAt,
        completedAt: input.completedAt,
        notes: input.notes ?? '',
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Failed to record focus session:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listFocusSessions(userId: number, limitCount = 50) {
  try {
    const rows = await db
      .select({
        id: focusSessions.id,
        taskId: focusSessions.taskId,
        taskTitle: tasks.title,
        taskCategory: tasks.category,
        sessionType: focusSessions.sessionType,
        durationMinutes: focusSessions.durationMinutes,
        startedAt: focusSessions.startedAt,
        completedAt: focusSessions.completedAt,
        notes: focusSessions.notes,
      })
      .from(focusSessions)
      .leftJoin(tasks, eq(focusSessions.taskId, tasks.id))
      .where(eq(focusSessions.userId, userId))
      .orderBy(desc(focusSessions.completedAt))
      .limit(limitCount);

    return rows;
  } catch (error) {
    console.error('Failed to list focus sessions:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getProductivityAnalytics(user: DbUser, days: number) {
  try {
    const now = new Date();
    const startWindow = new Date(now);
    startWindow.setHours(0, 0, 0, 0);
    startWindow.setDate(startWindow.getDate() - (days - 1));

    const [allTasks, recentSessions] = await Promise.all([
      db.select().from(tasks).where(eq(tasks.userId, user.id)),
      db
        .select()
        .from(focusSessions)
        .where(and(eq(focusSessions.userId, user.id), gte(focusSessions.completedAt, startWindow)))
        .orderBy(desc(focusSessions.completedAt)),
    ]);

    const dayKey = (d: Date) => {
      const yr = d.getFullYear();
      const mo = String(d.getMonth() + 1).padStart(2, '0');
      const da = String(d.getDate()).padStart(2, '0');
      return `${yr}-${mo}-${da}`;
    };

    const dailyMap = new Map<
      string,
      { date: string; label: string; focusMinutes: number; completedTasks: number; sessions: number }
    >();

    for (let i = 0; i < days; i++) {
      const d = new Date(startWindow);
      d.setDate(startWindow.getDate() + i);
      const key = dayKey(d);
      dailyMap.set(key, {
        date: key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        focusMinutes: 0,
        completedTasks: 0,
        sessions: 0,
      });
    }

    for (const session of recentSessions) {
      if (session.sessionType !== 'focus') continue;
      const key = dayKey(new Date(session.completedAt));
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.focusMinutes += session.durationMinutes;
        bucket.sessions += 1;
      }
    }

    for (const task of allTasks) {
      if (task.status === 'completed' && task.completedAt) {
        const key = dayKey(new Date(task.completedAt));
        const bucket = dailyMap.get(key);
        if (bucket) {
          bucket.completedTasks += 1;
        }
      }
    }

    const dailySeries = Array.from(dailyMap.values());

    const categoryMap = new Map<string, { category: string; completed: number; active: number; total: number }>();
    const priorityMap = new Map<string, { priority: string; count: number; completed: number }>();

    for (const task of allTasks) {
      const cat = categoryMap.get(task.category) ?? {
        category: task.category,
        completed: 0,
        active: 0,
        total: 0,
      };
      cat.total += 1;
      if (task.status === 'completed') cat.completed += 1;
      else cat.active += 1;
      categoryMap.set(task.category, cat);

      const pri = priorityMap.get(task.priority) ?? {
        priority: task.priority,
        count: 0,
        completed: 0,
      };
      pri.count += 1;
      if (task.status === 'completed') pri.completed += 1;
      priorityMap.set(task.priority, pri);
    }

    const focusOnlySessions = recentSessions.filter((s) => s.sessionType === 'focus');
    const totalFocusMinutes = focusOnlySessions.reduce((acc, s) => acc + s.durationMinutes, 0);
    const totalCompletedTasks = allTasks.filter((t) => t.status === 'completed').length;
    const totalPendingTasks = allTasks.filter((t) => t.status !== 'completed').length;

    const todayKey = dayKey(now);
    const todayBucket = dailyMap.get(todayKey);
    const todayFocusMinutes = todayBucket?.focusMinutes ?? 0;

    // Calculate current daily streak (days with >=1 focus session or completed task going backwards from today)
    let streakDays = 0;
    for (let i = dailySeries.length - 1; i >= 0; i--) {
      const b = dailySeries[i];
      if (b.focusMinutes > 0 || b.completedTasks > 0) {
        streakDays += 1;
      } else if (b.date !== todayKey) {
        break;
      }
    }

    return {
      summary: {
        days,
        totalFocusMinutes,
        todayFocusMinutes,
        dailyGoalMinutes: user.dailyGoalMinutes,
        totalSessions: focusOnlySessions.length,
        totalCompletedTasks,
        totalPendingTasks,
        completionRate:
          allTasks.length > 0 ? Math.round((totalCompletedTasks / allTasks.length) * 100) : 0,
        streakDays,
      },
      dailySeries,
      categoryBreakdown: Array.from(categoryMap.values()),
      priorityBreakdown: Array.from(priorityMap.values()),
    };
  } catch (error) {
    console.error('Failed to compute productivity analytics:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
