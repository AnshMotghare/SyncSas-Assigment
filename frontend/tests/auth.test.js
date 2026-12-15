import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'vite';
import { signIn, restoreSession, logout, validateCredentials } from '../src/auth.js';
import { onSessionExpired, request } from '../src/services/api.js';

const user = { id: '1', name: 'Ada Lane', email: 'ada@example.com' };
const login = { email: user.email, password: ' pass123 ' };
const ok = data => Response.json({ success: true, data });

test('cookie session and fresh CSRF header for each mutation', async t => {
  const replies = [ok({ user }), ok({ csrfToken: 'a' }), ok({ user }),
    ok({ csrfToken: 'b' }), ok({ user }), ok({ csrfToken: 'c' }), ok(null)];
  const fetch = t.mock.method(globalThis, 'fetch', async () => replies.shift());
  const registration = { ...login, name: user.name };
  assert.deepEqual(await restoreSession(), user);
  assert.deepEqual(await signIn({ ...registration, confirmPassword: login.password }), user);
  assert.deepEqual(await signIn(login), user);
  assert.equal(await logout(), null);
  const calls = fetch.mock.calls.map(({ arguments: [url, options] }) => {
    assert.equal(options.credentials, 'include');
    assert.ok(url.startsWith('/api/auth/'));
    if (options.method === 'POST') assert.equal(options.headers['Content-Type'], 'application/json');
    return [url.split('/').pop(), options.method ?? 'GET', options.headers?.['X-CSRF-Token'], options.body];
  });
  const csrf = ['csrf-token', 'GET', undefined, undefined];
  assert.deepEqual(calls, [
    ['me', 'GET', undefined, undefined],
    csrf, ['register', 'POST', 'a', JSON.stringify(registration)],
    csrf, ['login', 'POST', 'b', JSON.stringify(login)],
    csrf, ['logout', 'POST', 'c', undefined],
  ]);
});

test('expired session is distinct from bad credentials, missing CSRF and network errors', async t => {
  const denied = () => Response.json({ success: false, error: { message: 'Invalid credentials.' } }, { status: 401 });
  const replies = [denied(), ok({ csrfToken: 'a' }), denied(), ok({ csrfToken: 'b' }), denied(), ok({})];
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (!replies.length) throw new TypeError('offline');
    return replies.shift();
  });
  assert.equal(await restoreSession(), null);
  await assert.rejects(signIn(login), /Invalid credentials/);
  assert.equal(await logout(), null);
  await assert.rejects(signIn(login), /security token/);
  assert.equal(fetch.mock.callCount(), 6);
  await assert.rejects(restoreSession(), /Cannot reach Sprout/);
});

test('only protected 401s from the current session trigger expiration', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  const expired = t.mock.fn();
  const unsubscribe = onSessionExpired(expired);
  const stale = request('tasks');
  unsubscribe();
  t.after(onSessionExpired(() => expired()));
  await assert.rejects(stale, { status: 401 });
  await assert.rejects(request('auth/login'), { status: 401 });
  assert.equal(expired.mock.callCount(), 0);
  await assert.rejects(request('tasks'), { status: 401 });
  assert.equal(expired.mock.callCount(), 1);
});

test('validation counts code points and limits UTF-8 bytes', () => {
  assert.deepEqual(validateCredentials(login), {});
  assert.deepEqual(validateCredentials({ ...login, password: '🌱'.repeat(18) }), {});
  assert.ok(validateCredentials({ ...login, password: '🌱'.repeat(19) }).password);
  assert.deepEqual(Object.keys(validateCredentials({ name: '', email: 'a..b@example.org', password: '🌱'.repeat(7) })), ['name', 'email', 'password', 'confirmPassword']);
});

test('only signup requires exact confirmation and stricter email syntax', () => {
  const signup = { ...login, name: user.name, email: 'ada.lane+work@my-team.example.org' };
  assert.ok(validateCredentials(signup).confirmPassword);
  assert.match(validateCredentials({ ...signup, confirmPassword: login.password.trim() }).confirmPassword, /not match/);
  signup.confirmPassword = login.password;
  assert.deepEqual(validateCredentials(signup), {});
  const label = 'a'.repeat(63);
  const longest = `${label}a@${label}.${label}.${'a'.repeat(61)}`;
  assert.deepEqual(validateCredentials({ ...signup, email: longest }), {});
  for (const email of ['a@bad_host.org', 'a@-host.org', 'a@host-.org', 'a@example.c', 'a@example.123',
    'a,b@example.org', `${label}aa@example.org`, `a@${label}a.org`, longest + 'a']) {
    assert.ok(validateCredentials({ ...signup, email }).email, email);
  }
  assert.deepEqual(validateCredentials({ ...login, email: 'a@bad_host.org' }), {});
});

test('Vite compiles the React app in memory', async () => {
  await build({ logLevel: 'silent', build: { write: false } });
});
