import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import { hasDatabaseConfig, pool } from './index.ts';

const REQUIRED_TABLES = ['users', 'tasks', 'focus_sessions', 'pomodoro_states'] as const;

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" serial PRIMARY KEY NOT NULL,
    "uid" text NOT NULL UNIQUE,
    "email" text NOT NULL,
    "display_name" text DEFAULT '' NOT NULL,
    "photo_url" text DEFAULT '' NOT NULL,
    "work_start_hour" integer DEFAULT 8 NOT NULL,
    "work_end_hour" integer DEFAULT 21 NOT NULL,
    "focus_minutes" integer DEFAULT 25 NOT NULL,
    "short_break_minutes" integer DEFAULT 5 NOT NULL,
    "long_break_minutes" integer DEFAULT 15 NOT NULL,
    "daily_goal_minutes" integer DEFAULT 150 NOT NULL,
    "created_at" timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "tasks" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "title" text NOT NULL,
    "description" text DEFAULT '' NOT NULL,
    "category" text DEFAULT 'Study' NOT NULL,
    "priority" text DEFAULT 'medium' NOT NULL,
    "status" text DEFAULT 'pending' NOT NULL,
    "estimated_minutes" integer DEFAULT 50 NOT NULL,
    "deadline" timestamp,
    "scheduled_start" timestamp,
    "scheduled_end" timestamp,
    "priority_score" integer DEFAULT 50 NOT NULL,
    "completed_at" timestamp,
    "created_at" timestamp DEFAULT now() NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "focus_sessions" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "task_id" integer REFERENCES "tasks"("id") ON DELETE SET NULL,
    "session_type" text DEFAULT 'focus' NOT NULL,
    "duration_minutes" integer NOT NULL,
    "started_at" timestamp NOT NULL,
    "completed_at" timestamp NOT NULL,
    "notes" text DEFAULT '' NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "pomodoro_states" (
    "id" serial PRIMARY KEY NOT NULL,
    "user_id" integer NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
    "mode" text DEFAULT 'focus' NOT NULL,
    "status" text DEFAULT 'idle' NOT NULL,
    "target_end_at" timestamp,
    "remaining_seconds" integer DEFAULT 1500 NOT NULL,
    "completed_cycle_count" integer DEFAULT 0 NOT NULL,
    "active_task_id" integer REFERENCES "tasks"("id") ON DELETE SET NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL
  )`,
] as const;

let schemaInitialized = false;
let initInFlight: Promise<InitializeResult> | null = null;

export interface InitializeResult {
  initialized: boolean;
  tables: string[];
  reason?: 'missing_config' | 'error';
  error?: string;
}

export function isDatabaseInitialized(): boolean {
  return schemaInitialized;
}

export async function initializeDatabase(options?: {
  force?: boolean;
}): Promise<InitializeResult> {
  if (schemaInitialized && !options?.force) {
    return { initialized: true, tables: [...REQUIRED_TABLES] };
  }

  if (!hasDatabaseConfig()) {
    console.warn(
      'Database configuration missing: set DATABASE_URL or SQL_HOST, SQL_USER, SQL_PASSWORD, and SQL_DB_NAME.',
    );
    return { initialized: false, tables: [], reason: 'missing_config' };
  }

  if (initInFlight) {
    return initInFlight;
  }

  initInFlight = (async (): Promise<InitializeResult> => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const statement of SCHEMA_STATEMENTS) {
        await client.query(statement);
      }
      await client.query('COMMIT');

      const verifyRes = await client.query<{ table_name: string }>(
        `SELECT table_name
         FROM information_schema.tables
         WHERE table_schema = 'public'
           AND table_name = ANY($1::text[])
         ORDER BY table_name`,
        [REQUIRED_TABLES],
      );

      const foundTables = verifyRes.rows.map((r) => r.table_name);
      const missingTables = REQUIRED_TABLES.filter((t) => !foundTables.includes(t));

      if (missingTables.length > 0) {
        throw new Error(`Database verification failed; missing tables: ${missingTables.join(', ')}`);
      }

      schemaInitialized = true;
      console.log(`TaskWise database schema verified (${foundTables.join(', ')}).`);
      return { initialized: true, tables: foundTables };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      const message = error instanceof Error ? error.message : 'Unknown database initialization error';
      console.error('Database initialization failed:', error);
      return { initialized: false, tables: [], reason: 'error', error: message };
    } finally {
      client.release();
      initInFlight = null;
    }
  })();

  return initInFlight;
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  initializeDatabase({ force: true })
    .then(async (result) => {
      await pool.end().catch(() => undefined);
      if (!result.initialized) {
        console.error(
          result.reason === 'missing_config'
            ? 'Cannot initialize database: missing required database environment variables.'
            : `Cannot initialize database: ${result.error}`,
        );
        process.exit(1);
      }
      console.log('TaskWise database initialization complete.');
    })
    .catch(async (error) => {
      console.error('Unexpected error during database initialization:', error);
      await pool.end().catch(() => undefined);
      process.exit(1);
    });
}
