import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export async function openDatabase({ databaseUrl = process.env.DATABASE_URL, dataDir = process.env.DATA_DIR || '.data/postgres' } = {}) {
  let db;
  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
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
  await db.exec(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
  return db;
}
