export type ResolvedDatabaseConfig =
  | {
      mode: 'params';
      host: string;
      port?: number;
      user: string;
      password: string;
      database: string;
      ssl: boolean;
    }
  | {
      mode: 'url';
      connectionString: string;
      ssl: boolean;
    };

function parseSslSetting(options: {
  sqlSslEnv?: string;
  sslModeParam?: string | null;
  host: string;
  isUnixSocket: boolean;
}): boolean {
  const sslEnv = options.sqlSslEnv?.trim().toLowerCase();
  const sslMode = options.sslModeParam?.trim().toLowerCase();
  const isLocalHost =
    options.host === 'localhost' ||
    options.host === '127.0.0.1' ||
    options.host === '::1';

  if (sslEnv === 'false' || sslEnv === 'disable' || sslMode === 'disable') {
    return false;
  }
  if (
    sslEnv === 'true' ||
    sslEnv === 'require' ||
    sslMode === 'require' ||
    sslMode === 'verify-ca' ||
    sslMode === 'verify-full'
  ) {
    return true;
  }
  return !options.isUnixSocket && Boolean(options.host) && !isLocalHost;
}

export function resolveDatabaseConfig(options?: {
  preferAdmin?: boolean;
}): ResolvedDatabaseConfig | null {
  const preferAdmin = options?.preferAdmin ?? false;
  const sqlHost = process.env['SQL_HOST']?.trim();
  const sqlDbName = process.env['SQL_DB_NAME']?.trim();
  const user = (
    preferAdmin
      ? process.env['SQL_ADMIN_USER'] || process.env['SQL_USER']
      : process.env['SQL_USER']
  )?.trim();
  const password = preferAdmin
    ? process.env['SQL_ADMIN_PASSWORD'] || process.env['SQL_PASSWORD']
    : process.env['SQL_PASSWORD'];

  if (sqlHost && sqlDbName && user && password) {
    const isUnixSocket = sqlHost.startsWith('/');
    const rawPort = process.env['SQL_PORT']?.trim();
    const parsedPort = !isUnixSocket && rawPort ? Number(rawPort) : undefined;
    const port =
      parsedPort !== undefined && Number.isInteger(parsedPort) && parsedPort > 0
        ? parsedPort
        : undefined;
    const ssl = parseSslSetting({
      sqlSslEnv: process.env['SQL_SSL'],
      host: sqlHost,
      isUnixSocket,
    });

    return {
      mode: 'params',
      host: sqlHost,
      ...(port ? { port } : {}),
      user,
      password,
      database: sqlDbName,
      ssl,
    };
  }

  const databaseUrl = process.env['DATABASE_URL']?.trim();
  if (databaseUrl) {
    try {
      const parsed = new URL(databaseUrl);
      const sslMode = parsed.searchParams.get('sslmode');
      const ssl = parseSslSetting({
        sqlSslEnv: process.env['SQL_SSL'],
        sslModeParam: sslMode,
        host: parsed.hostname,
        isUnixSocket: parsed.hostname === '',
      });

      // Avoid pg-connection-string sslmode overriding explicit Pool ssl config.
      if (parsed.searchParams.has('sslmode')) {
        parsed.searchParams.delete('sslmode');
      }

      return {
        mode: 'url',
        connectionString: parsed.toString(),
        ssl,
      };
    } catch {
      return {
        mode: 'url',
        connectionString: databaseUrl,
        ssl: process.env['SQL_SSL']?.trim().toLowerCase() !== 'false',
      };
    }
  }

  return null;
}
