import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { hashPassword, verifyPassword, createSession, tokenHash } from './auth.mjs';
import { HttpError, ensure, text, emailAddress, householdFor, snapshot, log, initializeDemo, resetDemo, addRecord, cancelItem, updatePayment, proposeTransfer, approveTransfer } from './service.mjs';

const COLORS = ['#1f6f5c', '#c4622d', '#4b55c4', '#a8336f', '#6c7f1f', '#2d7fb0'];

export async function createApp(db, { demoEnabled = process.env.DEMO_ENABLED !== 'false' && process.env.NODE_ENV !== 'production', staticDir = resolve('dist') } = {}) {
  if (demoEnabled) await initializeDemo(db);
  const dummyHash = await hashPassword(randomBytes(32).toString('hex'));
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '128kb' }));
  app.use('/api', (req, res, next) => {
    req.body ??= {};
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.get('/api/health', async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: db.kind });
  });
  app.get('/api/config', (req, res) => res.json({ demoEnabled }));
  app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 100, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Please try again later.' } }));

  async function authResponse(tx, user) {
    return { token: await createSession(tx, user.id), ...await snapshot(tx, user) };
  }

  app.post('/api/auth/register', async (req, res) => {
    const name = text(req.body.name, 'name', 80);
    const email = emailAddress(req.body.email);
    const password = req.body.password;
    ensure(typeof password === 'string' && password.length >= 8 && password.length <= 128, 'Use a password between 8 and 128 characters.');
    const passwordHash = await hashPassword(password);
    const result = await db.transaction(async (tx) => {
      const user = { id: randomUUID(), name, email, color: COLORS[randomBytes(1)[0] % COLORS.length] };
      await tx.query('INSERT INTO users (id, name, email, password_hash, color) VALUES ($1, $2, $3, $4, $5)', [user.id, name, email, passwordHash, user.color]);
      return authResponse(tx, user);
    });
    res.status(201).json(result);
  });
  app.post('/api/auth/login', async (req, res) => {
    const email = emailAddress(req.body.email);
    const password = req.body.password;
    ensure(typeof password === 'string' && password.length > 0 && password.length <= 128, 'Enter your password.');
    const user = (await db.query('SELECT * FROM users WHERE email = $1', [email])).rows[0];
    const valid = await verifyPassword(password, user?.password_hash || dummyHash);
    ensure(user && valid, 'Email or password is incorrect.', 401);
    if (!demoEnabled) ensure(!['m1', 'm2', 'm3'].includes(user.id), 'Demo accounts are disabled.', 403);
    res.json(await db.transaction((tx) => authResponse(tx, user)));
  });
  app.use('/api', async (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    ensure(token, 'Sign in to continue.', 401);
    const user = (await db.query('SELECT u.id, u.name, u.email, u.color FROM users u JOIN sessions s ON s.user_id = u.id WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP', [tokenHash(token)])).rows[0];
    ensure(user, 'Your session has expired. Please sign in again.', 401);
    if (!demoEnabled) ensure(!['m1', 'm2', 'm3'].includes(user.id), 'Demo accounts are disabled.', 403);
    req.user = user;
    req.token = token;
    next();
  });
  app.delete('/api/auth/session', async (req, res) => {
    await db.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash(req.token)]);
    res.status(204).end();
  });
  app.post('/api/auth/session', async (req, res) => res.status(201).json(await db.transaction((tx) => authResponse(tx, req.user))));
  app.get('/api/session', async (req, res) => res.json(await db.transaction((tx) => snapshot(tx, req.user))));

  app.post('/api/households', async (req, res) => {
    const name = text(req.body.name, 'household name', 80);
    const result = await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
      ensure(!(await householdFor(tx, req.user.id)), 'You already belong to a household.', 409);
      const id = randomUUID();
      const code = `${name.replace(/[^A-Za-z0-9]/g, '').slice(0, 5).toUpperCase() || 'HOME'}-${randomBytes(5).toString('hex').toUpperCase()}`;
      await tx.query('INSERT INTO households (id, name, invite_code) VALUES ($1, $2, $3)', [id, name, code]);
      await tx.query('UPDATE users SET color = $2 WHERE id = $1', [req.user.id, COLORS[0]]);
      await tx.query('INSERT INTO memberships (user_id, household_id) VALUES ($1, $2)', [req.user.id, id]);
      await log(tx, id, `${req.user.name} created ${name}`);
      return snapshot(tx, req.user);
    });
    res.status(201).json(result);
  });
  app.post('/api/household-memberships', async (req, res) => {
    const code = text(req.body.inviteCode, 'invite code', 80).toUpperCase();
    const result = await db.transaction(async (tx) => {
      await tx.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [req.user.id]);
      ensure(!(await householdFor(tx, req.user.id)), 'You already belong to a household.', 409);
      const household = (await tx.query('SELECT * FROM households WHERE invite_code = $1 FOR UPDATE', [code])).rows[0];
      ensure(household && (demoEnabled || !household.is_demo), 'This invite code does not match a household. Ask your roommate to check it.');
      const colors = (await tx.query('SELECT u.color FROM users u JOIN memberships m ON m.user_id = u.id WHERE m.household_id = $1', [household.id])).rows.map((member) => member.color);
      await tx.query('UPDATE users SET color = $2 WHERE id = $1', [req.user.id, COLORS.find((color) => !colors.includes(color)) || COLORS[colors.length % COLORS.length]]);
      await tx.query('INSERT INTO memberships (user_id, household_id) VALUES ($1, $2)', [req.user.id, household.id]);
      await tx.query('DELETE FROM invitations WHERE household_id = $1 AND email = $2', [household.id, req.user.email]);
      await tx.query('UPDATE households SET revision = revision + 1 WHERE id = $1', [household.id]);
      await log(tx, household.id, `${req.user.name} joined ${household.name}`);
      return snapshot(tx, req.user);
    });
    res.status(201).json(result);
  });

  const mutate = (run, status = 200) => async (req, res) => {
    const result = await db.transaction(async (tx) => {
      const household = await householdFor(tx, req.user.id, true);
      ensure(household, 'Join or create a household first.', 403);
      const current = await snapshot(tx, req.user);
      const output = await run(tx, current.state, req.user, req);
      await tx.query('UPDATE households SET revision = revision + 1 WHERE id = $1', [household.id]);
      return { ...await snapshot(tx, req.user), ...output };
    });
    res.status(status).json(result);
  };

  app.post('/api/household/invitations', mutate(async (tx, state, user, req) => {
    const email = emailAddress(req.body.email);
    ensure(!state.members.some((m) => m.email === email), 'This person is already in the household.', 409);
    ensure(!state.household.invites.includes(email), 'This email is already invited.', 409);
    await tx.query('INSERT INTO invitations (household_id, email) VALUES ($1, $2)', [state.household.id, email]);
    await log(tx, state.household.id, `${user.name} invited ${email}`);
  }, 201));
  app.post('/api/records', mutate((tx, state, user, req) => addRecord(tx, state, user, req.body), 201));
  app.patch('/api/records/:id', mutate((tx, state, user, req) => {
    ensure(req.body.status === 'cancelled', 'Only item cancellation is supported here.');
    return cancelItem(tx, state, user, req.params.id);
  }));
  app.patch('/api/payments/:id', mutate((tx, state, user, req) => updatePayment(tx, state, user, req.params.id, req.body.status)));
  app.post('/api/transfers', mutate((tx, state, user, req) => proposeTransfer(tx, state, user, req.body), 201));
  app.put('/api/transfers/:id/approval', mutate((tx, state, user, req) => approveTransfer(tx, state, user, req.params.id, req.body.approved)));
  app.post('/api/demo/reset', mutate((tx, state, user) => {
    ensure(demoEnabled, 'Demo mode is disabled.', 403);
    return resetDemo(tx, state, user);
  }));
  const read = (select) => async (req, res) => {
    const result = await db.transaction((tx) => snapshot(tx, req.user));
    ensure(result.state.currentUserId, 'Join or create a household first.', 403);
    res.json(select(result.state, req));
  };
  app.get('/api/household', read((state) => ({ ...state.household, members: state.members })));
  app.get('/api/records', read((state) => state.records));
  app.get('/api/records/:id', read((state, req) => {
    const record = state.records.find((r) => r.id === req.params.id);
    ensure(record, 'Record not found.', 404);
    return record;
  }));
  app.get('/api/payments', read((state) => state.obligations));
  app.get('/api/transfers', read((state) => state.transfers));
  app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));

  if (staticDir && existsSync(resolve(staticDir, 'index.html'))) {
    app.use(express.static(staticDir, { index: false }));
    app.use((req, res, next) => {
      if (req.method === 'GET' && req.accepts('html')) res.sendFile(resolve(staticDir, 'index.html'));
      else next();
    });
  }
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === '23505') return res.status(409).json({ error: 'This email or record already exists.' });
    const status = error instanceof HttpError ? error.status : error.type === 'entity.parse.failed' ? 400 : error.type === 'entity.too.large' ? 413 : 500;
    if (status === 500) console.error('Request failed:', error.message);
    res.status(status).json({ error: status === 500 ? 'The server could not complete this request. Please try again.' : status === 400 && !(error instanceof HttpError) ? 'Enter valid JSON data.' : error.message });
  });
  return app;
}
