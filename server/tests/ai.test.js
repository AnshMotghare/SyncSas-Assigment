import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import jwt from 'jsonwebtoken';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { suggest } from '../services/ai.js';

test('OpenRouter migrates retired free settings and preserves explicit models', async t => {
  const env = { ...process.env, OPENROUTER_API_KEY: 'test-only' };
  const previous = process.env;
  process.env = env;
  t.after(() => { process.env = previous; });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_, request) => {
    calls.push(JSON.parse(request.body));
    return Response.json({ choices: [{ message: { content: '{"description":"Book club"}' } }] });
  });
  for (const model of ['', 'meta/muse-ember-1.1:free', 'example/custom', 'z-ai/glm-5.3:free']) {
    process.env.OPENROUTER_MODEL = model;
    assert.equal((await suggest('description', task)).description, 'Book club');
  }
  const order = ['z-ai/glm-5.3:free', 'nvidia/nemotron-3.5-super-vl:free', 'openrouter/free'];
  assert.deepEqual(calls.map(c => c.model), [order[0], order[0], 'example/custom', order[0]]);
  assert.equal(calls[0].provider.require_parameters, true);
  assert.equal(calls[0].reasoning, undefined);
  assert.equal(calls[2].reasoning, undefined);
  const attempted = [];
  globalThis.fetch.mock.mockImplementation(async (_, request) => {
    attempted.push(JSON.parse(request.body).model);
    if (attempted.length === 1) return new Response(null, { status:404 });
    if (attempted.length === 2) return Response.json({error:{message:'Provider returned error'}}, {status:429});
    return Response.json({ choices: [{message:{content:'{"description":"Book club"}'}}] });
  });
  assert.equal((await suggest('description', task)).description, 'Book club');
  assert.deepEqual(attempted, order);
});

const task = { title: 'Organize a book swap', description: 'Invite five neighbors.' };

test('an OpenRouter quota response does not trigger extra requests', async t => {
  const previous = process.env;
  process.env = { ...previous, OPENROUTER_API_KEY: 'test-only', OPENROUTER_MODEL: 'z-ai/glm-5.3:free' };
  t.after(() => { process.env = previous; });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(null, {status:429}));
  await assert.rejects(suggest('breakdown', task), { routerStatus:429 });
  assert.equal(fetchMock.mock.callCount(), 1);
});
const mock = generateContent => ({ apiKey: 'fake-secret', model: '', client: { models: { generateContent } } });

async function setup(t, ai) {
  const clientOrigin = 'http://localhost:5173';
  const jwtSecret = 'isolated-test-only';
  t.mock.method(User, 'findOne', async ({ _id }) => ({ id: _id }));
  const server = createApp({ clientOrigin, jwtSecret, ai }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const csrf = await fetch(`${base}/auth/csrf-token`);
  const cookie = csrf.headers.get('set-cookie').split(';')[0];
  const token = (await csrf.json()).data.csrfToken;
  return async (kind, status, body = task, headers = {}, sub = 'a'.repeat(24)) => {
    const session = sub && jwt.sign({ sub, version: 0 }, jwtSecret, { expiresIn: 60 });
    const response = await fetch(`${base}/ai/${kind}`, {
      method: 'POST', body: JSON.stringify(body), headers: {
        origin: clientOrigin, 'content-type': 'application/json', 'x-csrf-token': token,
        cookie: sub ? `${cookie}; sprout_session=${session}` : cookie, ...headers,
      },
    });
    assert.equal(response.status, status, kind);
    const result = await response.json();
    assert.equal(result.success, status === 200);
    return result;
  };
}

test('both routes require origin, CSRF and session; invalid fields never reach Gemini', async t => {
  const generate = t.mock.fn();
  const post = await setup(t, mock(generate));
  for (const kind of ['description', 'breakdown']) {
    await post(kind, 403, task, { origin: 'https://other.example' });
    await post(kind, 403, task, { 'x-csrf-token': '' });
    await post(kind, 401, task, {}, null);
  }
  for (const body of [[], {}, { title: ' ' }, { title: 42 }, { title: 'a'.repeat(201) },
    { ...task, description: null }, { ...task, description: 'a'.repeat(2001) }, { ...task, userId: 'x' }]) {
    await post('description', 400, body);
  }
  assert.equal(generate.mock.callCount(), 0);
});

test('missing key labels mock suggestions; both routes share a per-user budget', async t => {
  const post = await setup(t, { apiKey: '' });
  const { data } = await post('breakdown', 200, { title: task.title });
  assert.equal(data.provider, 'Mock AI');
  assert.ok(data.steps.length && data.steps.every(s => s.title && s.done === false));
  for (let i = 0; i < 9; i++) assert.equal((await post('description', 200)).data.provider, 'Mock AI');
  await post('breakdown', 429);
  await post('description', 200, task, {}, 'b'.repeat(24));
});

test('structured requests send only task data and return validated, incomplete suggestions', async t => {
  const generate = t.mock.fn(({ config }) => ({ text: JSON.stringify(config.responseJsonSchema.properties.steps
    ? { steps: [{ title: ' Invite readers ' }] } : { description: ' Meet readers ' }) }));
  const post = await setup(t, mock(generate));
  assert.deepEqual((await post('description', 200)).data, { provider: 'Gemini', description: 'Meet readers' });
  assert.deepEqual((await post('breakdown', 200)).data, { provider: 'Gemini', steps: [{ title: 'Invite readers', done: false }] });
  for (const call of generate.mock.calls) {
    const [request] = call.arguments;
    assert.equal(request.model, 'gemini-3.5-flash-lite');
    assert.equal(request.config.responseMimeType, 'application/json');
    assert.deepEqual(JSON.parse(request.contents), task);
  }
});

test('errors, malformed output and hung calls never leak or fall back', async t => {
  let signal;
  const replies = ['not JSON', '{"description":" "}', '{"steps":[]}', '{"steps":[{"title":"x","done":true}]}'];
  const post = await setup(t, { ...mock(({ config }) => {
    if (replies.length) return { text: replies.shift() };
    if (!signal) {
      signal = config.abortSignal;
      return new Promise(() => {});
    }
    throw new Error('fake-secret');
  }), timeoutMs: 25 });
  for (const kind of ['description', 'description', 'breakdown', 'breakdown', 'description', 'breakdown']) {
    assert.deepEqual(await post(kind, 502), { success: false, error: { code: 'AI_UNAVAILABLE', message: 'Try again.' } });
  }
  assert.ok(signal.aborted);
});

test('LIVE_AI: Gemini description and breakdown for a synthetic task', { skip: process.env.LIVE_AI !== '1' }, async t => {
  assert.ok(Boolean(process.env.GEMINI_API_KEY?.trim()), 'Gemini key required');
  const post = await setup(t);
  for (const kind of ['description', 'breakdown']) {
    await t.test(kind, async () => {
      const { data } = await post(kind, 200);
      assert.ok(data.provider === 'Gemini');
      assert.ok(kind === 'description' ? data.description?.trim() :
        data.steps?.length && data.steps.every(step => step.title.trim() && step.done === false));
    });
  }
});
