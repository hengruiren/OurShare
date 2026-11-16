import { openDatabase } from './db.mjs';
import { createApp } from './app.mjs';

const db = await openDatabase();
const app = await createApp(db);
const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => console.log(`OurShare API: http://${host}:${port} (${db.kind})`));

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
server.on('error', async (error) => {
  console.error(error.message);
  await db.close();
  process.exitCode = 1;
});
