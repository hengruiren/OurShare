import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';

export async function migrate(db, directory = new URL('./migrations/', import.meta.url)) {
  const names = (await readdir(directory)).filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name)).sort();
  await db.transaction(async (tx) => {
    if (db.kind === 'postgresql') await tx.query('SELECT pg_advisory_xact_lock(70409001)');
    await tx.query('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)');
    const applied = new Map((await tx.query('SELECT version, checksum FROM schema_migrations')).rows.map((row) => [row.version, row.checksum]));
    for (const name of names) {
      const sql = await readFile(new URL(name, directory), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      if (applied.has(name)) {
        if (applied.get(name) !== checksum) throw new Error(`Applied migration ${name} has changed. Add a new migration instead.`);
        continue;
      }
      if (db.kind === 'postgresql') await tx.query(sql);
      else await tx.exec(sql);
      await tx.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [name, checksum]);
    }
  });
}
