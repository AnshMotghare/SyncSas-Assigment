import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { User } from '../models/User.js';

const clientOrigin = 'https://client.example.org';
const credentials = { name: ' Ada ', email: ' Ada+Work@Example.org ', password: '🌱'.repeat(18) };

async function listen(t, mail) {
  const jwtSecret = randomBytes(32).toString('hex');
  const server = createApp({ clientOrigin, jwtSecret, mail, production: true, isReady: () => true }).listen(0, '127.0.0.1');
  t.after(() => server[Symbol.asyncDispose]());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/auth/`;
  const csrf = await fetch(base + 'csrf-token', { headers: { origin: clientOrigin } });
  assert.equal(csrf.status, 200);
  const cookie = csrf.headers.get('set-cookie').split(';')[0];
  const headers = { cookie, origin: clientOrigin, 'content-type': 'application/json',
    'x-csrf-token': (await csrf.json()).data.csrfToken };
  return {
    jwtSecret, cookie,
    mail,
    post: (path, body, override) => fetch(base + path, {
      method: 'POST', headers: { ...headers, ...override }, body: JSON.stringify(body),
    }),
    me: cookie => fetch(base + 'me', { headers: { cookie } }),
  };
}

test('origin, CSRF binding, validation and shared credential limit', async t => {
  const { post } = await listen(t);
  for (const override of [{ origin: '' }, { origin: 'https://other.example.org' }]) {
    assert.equal((await post('login', {}, override)).status, 403);
  }
  for (const invalid of [{ name: ' ' }, { email: { $ne: null } }, { password: 'short' },
    { password: credentials.password + 'a' }, { email: 'bad' }]) {
    assert.equal((await post('register', { ...credentials, ...invalid })).status, 400);
  }
  for (let i = 0; i < 5; i++) assert.equal((await post('login', {})).status, 400);
  assert.equal((await post('login', {})).status, 429);
});

test('signup enforces email syntax and length at the route and model', async t => {
  const { post } = await listen(t);
  const label = 'a'.repeat(63);
  const longest = `${label}a@${label}.${label}.${'a'.repeat(61)}`;
  const validate = email => new User({ name: 'Ada', email, passwordHash: 'hash' }).validate();
  await validate(longest);
  for (const email of ['a@bad_host.org', 'a@-host.org', 'a@host-.org', 'a@example.c', 'a@example.123',
    'a,b@example.org', 'a..b@example.org', `${label}aa@example.org`, `a@${label}a.org`, longest + 'a']) {
    assert.equal((await post('register', { ...credentials, email })).status, 400, email);
    await assert.rejects(validate(email), /email/);
  }
});

test('normalized registration, safe errors, JWT expiry and server-side logout', async t => {
  // Stub only the collection so real Mongoose validation and query casting run offline.
  let row;
  t.mock.method(User.collection, 'insertOne', async doc => {
    if (row?.email === doc.email) throw Object.assign(new Error('duplicate'), { code: 11000 });
    row = doc;
    return { insertedId: doc._id };
  });
  const matches = filter => Object.entries(filter).every(([key, value]) => String(row[key]) === String(value));
  t.mock.method(User.collection, 'findOne', async filter => matches(filter) ? { ...row } : null);
  t.mock.method(User.collection, 'updateOne', async (filter, update) => {
    if (!matches(filter)) return { matchedCount: 0 };
    row.sessionVersion += update.$inc.sessionVersion;
    return { matchedCount: 1 };
  });

  const sent = [];
  let failMail = false;
  const { post, me, cookie, jwtSecret } = await listen(t, {
    apiKey: 'fake',
    transport: async (url, options) => {
      if (failMail) throw new Error('provider unavailable');
      sent.push({ url, ...options, body: JSON.parse(options.body) });
      return Response.json({ id: 'welcome' });
    },
  });
  const registered = await post('register', credentials);
  assert.equal(registered.status, 201);
  assert.ok(row.passwordHash.startsWith('$2'));
  const user = { id: String(row._id), name: 'Ada', email: 'ada+work@example.org' };
  const expected = { success: true, data: { user } };
  assert.deepEqual(await registered.json(), expected);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.subject, 'Welcome to Sprout');
  assert.ok(sent[0].body.text.includes('Ada'));
  assert.ok(sent[0].body.html.includes('Ada'));
  assert.ok(!sent[0].body.text.includes(credentials.password));
  assert.ok(!sent[0].body.html.includes(credentials.password));
  const duplicate = await post('register', { ...credentials, email: user.email });
  assert.equal(duplicate.status, 409);
  assert.equal((await duplicate.json()).error.message, 'An account with this email already exists. Please log in instead.');
  assert.equal(sent.length, 1);
  const bad = await post('login', { ...credentials, password: 'incorrect' });
  const missing = await post('login', { ...credentials, email: 'missing@example.org' });
  assert.equal(bad.status, 401);
  assert.equal(missing.status, 401);
  assert.deepEqual(await bad.json(), await missing.json());
  const login = await post('login', credentials);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), expected);
  const setCookie = login.headers.get('set-cookie');
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=None', 'Max-Age=3600']) assert.ok(setCookie.includes(flag));
  const session = setCookie.split(';')[0];
  const [key, token] = session.split('=');
  const { exp, iat, sub, version } = jwt.verify(token, jwtSecret);
  assert.equal(exp - iat, 3600);
  assert.deepEqual(await (await me(session)).json(), expected);
  const expired = jwt.sign({ sub, version }, jwtSecret, { expiresIn: -1 });
  for (const invalid of ['', session + 'x', `${key}=${expired}`]) assert.equal((await me(invalid)).status, 401);
  const logout = await post('logout', {}, { cookie: `${cookie}; ${session}` });
  assert.equal(logout.status, 200);
  assert.ok(logout.headers.get('set-cookie').startsWith(`${key}=;`));
  assert.equal((await me(session)).status, 401);
  row.email = 'ada@legacy_host.org';
  assert.equal((await post('login', { email: row.email, password: credentials.password })).status, 200);
  failMail = true;
  assert.equal((await post('register', { name: 'New User', email: 'new@example.org', password: credentials.password })).status, 201);
});
