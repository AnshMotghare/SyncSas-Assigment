import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../app.js';
import { readConfig } from '../config/env.js';

const clientOrigin = 'http://localhost:5173';
const env = { CLIENT_ORIGIN: clientOrigin, MONGODB_URI: 'mongodb://127.0.0.1/sprout' };

test('config parses ports and accepts MongoDB and SRV URIs', () => {
  assert.deepEqual(readConfig(env), { clientOrigin, mongoUri: env.MONGODB_URI, port: 5000 });
  assert.equal(readConfig({ ...env, PORT: '65535', MONGODB_URI: 'mongodb+srv://db.example.org/sprout' }).port, 65535);
});

test('config rejects missing or malformed values without printing secrets', () => {
  for (const [key, values] of Object.entries({
    PORT: ['', '0', '65536', '3.5', '80abc'],
    MONGODB_URI: [undefined, 'mongodb://', 'mongodb:///db', 'https://secret@host'],
    CLIENT_ORIGIN: [undefined, '*', 'https://*.example.org', 'ftp://host', 'https://secret@host', `${clientOrigin}/path`],
  })) {
    for (const value of values) {
      assert.throws(() => readConfig({ ...env, [key]: value }),
        err => err.message.includes(key) && !err.message.includes('secret'));
    }
  }
});

async function listen(t, isReady = () => true, production = false) {
  const server = createApp({ clientOrigin, isReady, production }).listen(0, '127.0.0.1');
  t.after(() => server[Symbol.asyncDispose]());
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}/api/health`;
}

async function checkError(response, status, code, message) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), { success: false, error: { code, message } });
}

test('development API logs omit path values, query, credentials and body', async t => {
  const logs = t.mock.method(console, 'info', () => {});
  const url = await listen(t);
  await fetch(new URL('tasks/stats?token=query-secret', url));
  await fetch(new URL('tasks/private-id', url), {
    method: 'PATCH',
    headers: { authorization: 'Bearer private-token', cookie: 'session=private', 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'body-secret' }),
  });
  await fetch(new URL('private-path', url));
  await fetch(await listen(t, undefined, true));
  assert.deepEqual(logs.mock.calls.map(call => call.arguments.map(line => line.replace(/ \d+ms$/, ''))), [
    ['GET /api/tasks/stats 404'],
    ['PATCH /api/tasks/:id 404'],
    ['GET /api/unknown 404'],
  ]);
  assert.match(logs.mock.calls[0].arguments[0], / \d+ms$/);
});

test('health reflects current readiness and sets security headers', async t => {
  let ready = true;
  const url = await listen(t, () => ready);
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.deepEqual(await response.json(), { success: true, data: { status: 'ok' } });
  ready = false;
  await checkError(await fetch(url), 503, 'NOT_READY', 'Service unavailable.');
});

test('credentialed preflight permits only the configured origin', async t => {
  const url = await listen(t);
  const preflight = origin => fetch(url, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET' } });
  const allowed = await preflight(clientOrigin);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), clientOrigin);
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true');
  const denied = await preflight('http://localhost:5174');
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
});

test('routing and bounded JSON failures return safe envelopes', async t => {
  const url = await listen(t);
  const post = body => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  await checkError(await post('{}'), 404, 'NOT_FOUND', 'Route not found.');
  await checkError(await post('{secret'), 400, 'BAD_REQUEST', 'Invalid request body.');
  await checkError(await post(JSON.stringify(['x'.repeat(102400)])), 413, 'PAYLOAD_TOO_LARGE', 'Request body too large.');
});

test('unexpected failures never expose exception details', async t => {
  const url = await listen(t, () => { throw new Error('secret'); });
  await checkError(await fetch(url), 500, 'INTERNAL_ERROR', 'Internal server error.');
});
