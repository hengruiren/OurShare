import { readFile } from 'node:fs/promises';

export async function databaseConfig(env = process.env, databaseUrl = env.DATABASE_URL) {
  const remote = Boolean(databaseUrl || env.PGHOST);
  if (!remote) {
    if (env.NODE_ENV === 'production') throw new Error('Production requires DATABASE_URL or PGHOST.');
    return null;
  }
  const config = { max: 10, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 };
  if (databaseUrl) config.connectionString = databaseUrl;
  else {
    for (const key of ['PGDATABASE', 'PGUSER', 'PGPASSWORD']) {
      if (!env[key]) throw new Error(`PGHOST requires ${key}.`);
    }
    Object.assign(config, { host: env.PGHOST, port: Number(env.PGPORT || 5432), database: env.PGDATABASE, user: env.PGUSER, password: env.PGPASSWORD });
  }
  if (env.DATABASE_SSL_CA_FILE) {
    if (databaseUrl && [...new URL(databaseUrl).searchParams.keys()].some((key) => ['sslmode', 'sslrootcert', 'sslcert', 'sslkey'].includes(key))) {
      throw new Error('Use DATABASE_SSL_CA_FILE without SSL query parameters in DATABASE_URL.');
    }
    config.ssl = { ca: await readFile(env.DATABASE_SSL_CA_FILE, 'utf8'), rejectUnauthorized: true };
  }
  return config;
}
