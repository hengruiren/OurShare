import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

try {
  process.loadEnvFile('.env');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const apiPort = process.env.PORT || '3001';
const apiTarget = process.env.API_TARGET || `http://127.0.0.1:${apiPort}`;
const api = spawn(process.execPath, ['--watch', 'server/index.mjs'], { stdio: 'inherit', env: { ...process.env, PORT: apiPort } });
let web;
let closing = false;
function stop(code = 0) {
  if (closing) return;
  closing = true;
  api.kill('SIGTERM');
  web?.kill('SIGTERM');
  process.exitCode = code;
}
api.on('error', (error) => { console.error(error.message); stop(1); });
api.on('exit', (code) => stop(code || 0));
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());

let ready = false;
for (let attempt = 0; attempt < 100 && !closing; attempt += 1) {
  try {
    const response = await fetch(`${apiTarget}/api/health`, { signal: AbortSignal.timeout(1000) });
    if (response.ok) { ready = true; break; }
  } catch {}
  await delay(200);
}
if (!ready) {
  if (!closing) console.error('The API did not become ready. Check the database configuration and API port.');
  stop(closing ? 0 : 1);
} else if (!closing) {
  web = spawn(process.execPath, ['node_modules/vite/bin/vite.js', ...process.argv.slice(2)], { stdio: 'inherit', env: { ...process.env, API_TARGET: apiTarget } });
  web.on('error', (error) => { console.error(error.message); stop(1); });
  web.on('exit', (code) => stop(code || 0));
}
