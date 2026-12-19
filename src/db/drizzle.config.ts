import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { resolveDatabaseConfig } from './config.ts';

dotenv.config();

const config = resolveDatabaseConfig({ preferAdmin: true });
const isOfflineCommand = process.argv.some(
  (arg) => arg === 'generate' || arg === 'check',
);

if (!config && !isOfflineCommand) {
  throw new Error(
    'Database configuration missing. Set DATABASE_URL or all of SQL_HOST, SQL_DB_NAME, SQL_USER (or SQL_ADMIN_USER), and SQL_PASSWORD (or SQL_ADMIN_PASSWORD).',
  );
}

const dbCredentials =
  config?.mode === 'url'
    ? {
        url: config.connectionString,
        ssl: config.ssl ? { rejectUnauthorized: false } : false,
      }
    : config?.mode === 'params'
      ? {
          host: config.host,
          ...(config.port ? { port: config.port } : {}),
          user: config.user,
          password: config.password,
          database: config.database,
          ssl: config.ssl ? { rejectUnauthorized: false } : false,
        }
      : {
          host: 'localhost',
          database: 'postgres',
          ssl: false,
        };

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
