import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { hasDatabaseConfig } from './src/db/index.ts';
import { initializeDatabase, isDatabaseInitialized } from './src/db/init.ts';
import {
  ConflictError,
  DatabaseConfigError,
  NotFoundError,
  createUserTask,
  deleteUserTask,
  getOrCreateUser,
  getPomodoroState,
  getProductivityAnalytics,
  listFocusSessions,
  listUserTasks,
  previewOrApplyReschedule,
  recordFocusSession,
  savePomodoroState,
  suggestSlotsForUser,
  updateUserPreferences,
  updateUserTask,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_PRIORITIES = new Set(['critical', 'high', 'medium', 'low']);
const VALID_STATUSES = new Set(['pending', 'in_progress', 'completed']);
const VALID_SESSION_TYPES = new Set(['focus', 'short_break', 'long_break']);

function parseOptionalDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string') return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

async function resolveCurrentUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? '';
  const displayName = typeof req.user!.name === 'string' ? req.user!.name : '';
  const photoUrl = typeof req.user!.picture === 'string' ? req.user!.picture : '';
  return getOrCreateUser({ uid, email, displayName, photoUrl });
}

function handleServerError(res: express.Response, error: unknown, fallback: string) {
  if (error instanceof DatabaseConfigError) {
    res.status(503).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : fallback;
  res.status(500).json({ error: message });
}

async function startServer() {
  if (hasDatabaseConfig()) {
    const dbInit = await initializeDatabase();
    if (!dbInit.initialized) {
      console.warn(
        'Database was not ready during startup; TaskWise will retry initialization when requests arrive.',
      );
    }
  } else {
    console.warn(
      'Database environment variables are not configured; database-backed endpoints will return 503 until configured.',
    );
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'taskwise',
      database: {
        configured: hasDatabaseConfig(),
        initialized: isDatabaseInitialized(),
      },
    });
  });

  // Current user profile & preferences
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      res.json({ user });
    } catch (error) {
      handleServerError(res, error, 'Failed to load profile');
    }
  });

  app.patch('/api/me/preferences', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const patch: Record<string, unknown> = {};

      if (typeof body.displayName === 'string' && body.displayName.trim().length > 0) {
        patch.displayName = body.displayName.trim().slice(0, 80);
      }

      const workStartHour =
        typeof body.workStartHour === 'number' ? Math.round(body.workStartHour) : user.workStartHour;
      const workEndHour =
        typeof body.workEndHour === 'number' ? Math.round(body.workEndHour) : user.workEndHour;

      if (workStartHour < 0 || workStartHour > 22 || workEndHour < 1 || workEndHour > 23 || workEndHour <= workStartHour) {
        res.status(400).json({ error: 'Work hours must be valid with end hour after start hour.' });
        return;
      }
      patch.workStartHour = workStartHour;
      patch.workEndHour = workEndHour;

      if (typeof body.focusMinutes === 'number') {
        const val = Math.round(body.focusMinutes);
        if (val < 5 || val > 120) {
          res.status(400).json({ error: 'Focus duration must be between 5 and 120 minutes.' });
          return;
        }
        patch.focusMinutes = val;
      }
      if (typeof body.shortBreakMinutes === 'number') {
        const val = Math.round(body.shortBreakMinutes);
        if (val < 1 || val > 45) {
          res.status(400).json({ error: 'Short break duration must be between 1 and 45 minutes.' });
          return;
        }
        patch.shortBreakMinutes = val;
      }
      if (typeof body.longBreakMinutes === 'number') {
        const val = Math.round(body.longBreakMinutes);
        if (val < 5 || val > 60) {
          res.status(400).json({ error: 'Long break duration must be between 5 and 60 minutes.' });
          return;
        }
        patch.longBreakMinutes = val;
      }
      if (typeof body.dailyGoalMinutes === 'number') {
        const val = Math.round(body.dailyGoalMinutes);
        if (val < 15 || val > 720) {
          res.status(400).json({ error: 'Daily focus goal must be between 15 and 720 minutes.' });
          return;
        }
        patch.dailyGoalMinutes = val;
      }

      const updated = await updateUserPreferences(user.id, patch);
      res.json({ user: updated });
    } catch (error) {
      handleServerError(res, error, 'Failed to update preferences');
    }
  });

  // Tasks CRUD
  app.get('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const rows = await listUserTasks(user.id);
      res.json({ tasks: rows });
    } catch (error) {
      handleServerError(res, error, 'Failed to load tasks');
    }
  });

  app.post('/api/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title) {
        res.status(400).json({ error: 'Task title is required.' });
        return;
      }

      const priority = typeof body.priority === 'string' && VALID_PRIORITIES.has(body.priority) ? body.priority : 'medium';
      const status = typeof body.status === 'string' && VALID_STATUSES.has(body.status) ? body.status : 'pending';
      const category =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim().slice(0, 40)
          : 'Study';
      const estimatedMinutes =
        typeof body.estimatedMinutes === 'number'
          ? Math.min(480, Math.max(5, Math.round(body.estimatedMinutes)))
          : 50;

      const deadline = parseOptionalDate(body.deadline) ?? null;
      const scheduledStart = parseOptionalDate(body.scheduledStart) ?? null;
      const scheduledEnd = parseOptionalDate(body.scheduledEnd) ?? null;

      if ((scheduledStart && !scheduledEnd) || (!scheduledStart && scheduledEnd)) {
        res.status(400).json({ error: 'Both scheduledStart and scheduledEnd are required when scheduling a task.' });
        return;
      }
      if (scheduledStart && scheduledEnd && scheduledEnd <= scheduledStart) {
        res.status(400).json({ error: 'Scheduled end time must be after start time.' });
        return;
      }

      const task = await createUserTask(user, {
        title: title.slice(0, 160),
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '',
        category,
        priority,
        status,
        estimatedMinutes,
        deadline,
        scheduledStart,
        scheduledEnd,
      });

      res.status(201).json({ task });
    } catch (error) {
      if (error instanceof ConflictError) {
        res.status(409).json({
          error: error.message,
          conflictWith: error.conflictWith,
          suggestedSlots: error.suggestedSlots,
        });
        return;
      }
      handleServerError(res, error, 'Failed to create task');
    }
  });

  app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const taskId = Number(req.params.id);
      if (!Number.isInteger(taskId) || taskId <= 0) {
        res.status(400).json({ error: 'Invalid task ID.' });
        return;
      }

      const body = req.body ?? {};
      const patch: Record<string, unknown> = {};

      if (typeof body.title === 'string') {
        const trimmed = body.title.trim();
        if (!trimmed) {
          res.status(400).json({ error: 'Task title cannot be empty.' });
          return;
        }
        patch.title = trimmed.slice(0, 160);
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 2000);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        patch.category = body.category.trim().slice(0, 40);
      }
      if (typeof body.priority === 'string') {
        if (!VALID_PRIORITIES.has(body.priority)) {
          res.status(400).json({ error: 'Invalid priority level.' });
          return;
        }
        patch.priority = body.priority;
      }
      if (typeof body.status === 'string') {
        if (!VALID_STATUSES.has(body.status)) {
          res.status(400).json({ error: 'Invalid task status.' });
          return;
        }
        patch.status = body.status;
      }
      if (typeof body.estimatedMinutes === 'number') {
        patch.estimatedMinutes = Math.min(480, Math.max(5, Math.round(body.estimatedMinutes)));
      }
      if (body.deadline !== undefined) {
        const parsedDeadline = parseOptionalDate(body.deadline);
        if (parsedDeadline === undefined) {
          res.status(400).json({ error: 'Invalid deadline format.' });
          return;
        }
        patch.deadline = parsedDeadline;
      }
      if (body.scheduledStart !== undefined || body.scheduledEnd !== undefined) {
        const parsedStart = parseOptionalDate(body.scheduledStart);
        const parsedEnd = parseOptionalDate(body.scheduledEnd);
        if (parsedStart === undefined || parsedEnd === undefined) {
          res.status(400).json({ error: 'Invalid scheduled time format.' });
          return;
        }
        if ((parsedStart && !parsedEnd) || (!parsedStart && parsedEnd)) {
          res.status(400).json({ error: 'Both scheduledStart and scheduledEnd must be provided together.' });
          return;
        }
        if (parsedStart && parsedEnd && parsedEnd <= parsedStart) {
          res.status(400).json({ error: 'Scheduled end time must be after start time.' });
          return;
        }
        patch.scheduledStart = parsedStart;
        patch.scheduledEnd = parsedEnd;
      }

      const task = await updateUserTask(user, taskId, patch);
      res.json({ task });
    } catch (error) {
      if (error instanceof NotFoundError) {
        res.status(404).json({ error: error.message });
        return;
      }
      if (error instanceof ConflictError) {
        res.status(409).json({
          error: error.message,
          conflictWith: error.conflictWith,
          suggestedSlots: error.suggestedSlots,
        });
        return;
      }
      handleServerError(res, error, 'Failed to update task');
    }
  });

  app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const taskId = Number(req.params.id);
      if (!Number.isInteger(taskId) || taskId <= 0) {
        res.status(400).json({ error: 'Invalid task ID.' });
        return;
      }

      await deleteUserTask(user.id, taskId);
      res.json({ success: true });
    } catch (error) {
      if (error instanceof NotFoundError) {
        res.status(404).json({ error: error.message });
        return;
      }
      handleServerError(res, error, 'Failed to delete task');
    }
  });

  // Intelligent Scheduling APIs
  app.post('/api/schedule/suggest', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const durationMinutes =
        typeof body.durationMinutes === 'number'
          ? Math.min(480, Math.max(15, Math.round(body.durationMinutes)))
          : 50;
      const priority = typeof body.priority === 'string' ? body.priority : 'medium';
      const deadline = parseOptionalDate(body.deadline) ?? null;
      const excludeTaskId =
        typeof body.excludeTaskId === 'number' && Number.isInteger(body.excludeTaskId)
          ? body.excludeTaskId
          : undefined;

      const slots = await suggestSlotsForUser(user, {
        durationMinutes,
        priority,
        deadline,
        excludeTaskId,
      });

      res.json({ slots });
    } catch (error) {
      handleServerError(res, error, 'Failed to suggest schedule slots');
    }
  });

  app.post('/api/schedule/reschedule', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const apply = Boolean(req.body?.apply);
      const result = await previewOrApplyReschedule(user, apply);
      res.json(result);
    } catch (error) {
      handleServerError(res, error, 'Failed to reschedule tasks');
    }
  });

  // Pomodoro State & Focus Sessions
  app.get('/api/pomodoro/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const state = await getPomodoroState(user);
      res.json({ state });
    } catch (error) {
      handleServerError(res, error, 'Failed to load timer state');
    }
  });

  app.put('/api/pomodoro/state', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const patch: Record<string, unknown> = {};

      if (typeof body.mode === 'string' && VALID_SESSION_TYPES.has(body.mode)) {
        patch.mode = body.mode;
      }
      if (typeof body.status === 'string' && ['idle', 'running', 'paused'].includes(body.status)) {
        patch.status = body.status;
      }
      if (body.targetEndAt !== undefined) {
        patch.targetEndAt = parseOptionalDate(body.targetEndAt) ?? null;
      }
      if (typeof body.remainingSeconds === 'number') {
        patch.remainingSeconds = Math.max(0, Math.round(body.remainingSeconds));
      }
      if (typeof body.completedCycleCount === 'number') {
        patch.completedCycleCount = Math.max(0, Math.round(body.completedCycleCount));
      }
      if (body.activeTaskId !== undefined) {
        patch.activeTaskId =
          typeof body.activeTaskId === 'number' && Number.isInteger(body.activeTaskId)
            ? body.activeTaskId
            : null;
      }

      const state = await savePomodoroState(user.id, patch);
      res.json({ state });
    } catch (error) {
      handleServerError(res, error, 'Failed to save timer state');
    }
  });

  app.get('/api/focus-sessions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const limitCount = Math.min(100, Math.max(10, Number(req.query.limit) || 50));
      const sessions = await listFocusSessions(user.id, limitCount);
      res.json({ sessions });
    } catch (error) {
      handleServerError(res, error, 'Failed to load focus sessions');
    }
  });

  app.post('/api/focus-sessions', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const body = req.body ?? {};
      const sessionType =
        typeof body.sessionType === 'string' && VALID_SESSION_TYPES.has(body.sessionType)
          ? body.sessionType
          : 'focus';
      const durationMinutes =
        typeof body.durationMinutes === 'number'
          ? Math.min(240, Math.max(1, Math.round(body.durationMinutes)))
          : user.focusMinutes;

      const completedAt = parseOptionalDate(body.completedAt) ?? new Date();
      const startedAt =
        parseOptionalDate(body.startedAt) ??
        new Date(completedAt.getTime() - durationMinutes * 60 * 1000);

      const session = await recordFocusSession(user.id, {
        taskId: typeof body.taskId === 'number' ? body.taskId : null,
        sessionType,
        durationMinutes,
        startedAt,
        completedAt,
        notes: typeof body.notes === 'string' ? body.notes.trim().slice(0, 500) : '',
      });

      res.status(201).json({ session });
    } catch (error) {
      handleServerError(res, error, 'Failed to save focus session');
    }
  });

  // Productivity Analytics
  app.get('/api/analytics', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = await resolveCurrentUser(req);
      const rawDays = Number(req.query.days) || 7;
      const days = [7, 14, 30].includes(rawDays) ? rawDays : 7;
      const analytics = await getProductivityAnalytics(user, days);
      res.json(analytics);
    } catch (error) {
      handleServerError(res, error, 'Failed to load productivity analytics');
    }
  });

  // Vite dev middleware or production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`TaskWise server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TaskWise server:', err);
  process.exit(1);
});
