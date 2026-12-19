import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function hasDatabaseConfig(): boolean {
  return Boolean(
    process.env['SQL_HOST'] &&
      process.env['SQL_USER'] &&
      process.env['SQL_PASSWORD'] &&
      process.env['SQL_DB_NAME'],
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const sqlHost = process.env['SQL_HOST'];
    const isUnixSocket = Boolean(sqlHost && sqlHost.startsWith('/'));
    const rawPort = process.env['SQL_PORT'];
    const port = !isUnixSocket && rawPort ? Number(rawPort) : undefined;
    const sslEnv = process.env['SQL_SSL']?.toLowerCase();
    const isLocalHost = sqlHost === 'localhost' || sqlHost === '127.0.0.1';
    const useSsl =
      sslEnv === 'true' ||
      (sslEnv !== 'false' && !isUnixSocket && Boolean(sqlHost) && !isLocalHost);

    global._postgresPool = new Pool({
      host: sqlHost,
      ...(port && Number.isInteger(port) ? { port } : {}),
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
