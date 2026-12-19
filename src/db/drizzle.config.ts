import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const sqlHost = process.env['SQL_HOST'];
const sqlDbName = process.env['SQL_DB_NAME'];
const user = process.env['SQL_ADMIN_USER'] || process.env['SQL_USER'];
const password = process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD'];
const isUnixSocket = Boolean(sqlHost && sqlHost.startsWith('/'));
const rawPort = process.env['SQL_PORT'];
const port = !isUnixSocket && rawPort ? Number(rawPort) : undefined;
const sslEnv = process.env['SQL_SSL']?.toLowerCase();
const isLocalHost = sqlHost === 'localhost' || sqlHost === '127.0.0.1';
const useSsl =
  sslEnv === 'true' ||
  (sslEnv !== 'false' && !isUnixSocket && Boolean(sqlHost) && !isLocalHost);

if (!sqlHost) throw new Error('SQL_HOST must be set in environment variables.');
if (!sqlDbName) throw new Error('SQL_DB_NAME must be set in environment variables.');
if (!user) throw new Error('SQL_ADMIN_USER or SQL_USER must be set in environment variables.');
if (!password) throw new Error('SQL_ADMIN_PASSWORD or SQL_PASSWORD must be set in environment variables.');

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: {
    host: sqlHost,
    ...(port && Number.isInteger(port) ? { port } : {}),
    user,
    password,
    database: sqlDbName,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
  },
  verbose: true,
});
