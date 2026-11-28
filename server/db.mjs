import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { databaseConfig } from './database-config.mjs';
import { migrate } from './migrations.mjs';

export async function openDatabase({ databaseUrl = process.env.DATABASE_URL, dataDir = process.env.DATA_DIR || '.data/postgres' } = {}) {
  let db;
  const config = await databaseConfig(process.env, databaseUrl);
  if (config) {
    const pool = new pg.Pool(config);
    pool.on('error', (error) => console.error('Idle database connection failed:', error.code || 'unknown'));
    db = {
      kind: 'postgresql',
      query: (sql, params) => pool.query(sql, params),
      exec: (sql) => pool.query(sql),
      close: () => pool.end(),
      async transaction(run) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const value = await run(client);
          await client.query('COMMIT');
          return value;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      },
    };
  } else {
    if (dataDir !== 'memory://') await mkdir(resolve(dataDir), { recursive: true });
    const local = await PGlite.create(dataDir === 'memory://' ? dataDir : resolve(dataDir));
    db = {
      kind: 'pglite',
      query: (sql, params) => local.query(sql, params),
      exec: (sql) => local.exec(sql),
      close: () => local.close(),
      transaction: (run) => local.transaction(run),
    };
  }
  try {
    await migrate(db);
  } catch (error) {
    await db.close();
    throw error;
  }
  return db;
}
