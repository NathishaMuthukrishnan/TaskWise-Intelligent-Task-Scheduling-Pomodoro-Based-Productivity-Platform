import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import { resolveDatabaseConfig } from './config.ts';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function hasDatabaseConfig(): boolean {
  return resolveDatabaseConfig() !== null;
}

function buildPoolConfig(): PoolConfig {
  const config = resolveDatabaseConfig();
  const base: PoolConfig = {
    max: 10,
    connectionTimeoutMillis: 15000,
  };

  if (!config) {
    return base;
  }

  if (config.mode === 'url') {
    return {
      ...base,
      connectionString: config.connectionString,
      ...(config.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
    };
  }

  return {
    ...base,
    host: config.host,
    ...(config.port ? { port: config.port } : {}),
    user: config.user,
    password: config.password,
    database: config.database,
    ...(config.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });
