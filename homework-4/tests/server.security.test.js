'use strict';
// Unit tests for the SEC-1 repair in src/server.js (context/bugs/001/security-report.md, fix-summary.md "Repair").
// The admin token check now compares SHA-256 digests (fixed 32-byte buffers), so a non-ASCII header whose
// JS string length matches the token can no longer make crypto.timingSafeEqual throw inside the async handler.
// The handler is taken from the http.Server and called directly with fake request/response objects.
// No port is opened, no timers are used, and ADMIN_TOKEN is set per test via loadServer().
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');

const SERVER_FILE = path.join(__dirname, '..', 'src', 'server.js');

// Load a fresh copy of src/server.js with ADMIN_TOKEN set to `token` (undefined = unset).
// The previous environment value is restored straight away.
function loadServer(token) {
  const saved = process.env.ADMIN_TOKEN;
  if (token === undefined) delete process.env.ADMIN_TOKEN;
  else process.env.ADMIN_TOKEN = token;
  delete require.cache[SERVER_FILE];
  try {
    return require(SERVER_FILE).server;
  } finally {
    if (saved === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = saved;
  }
}

class FakeReq extends EventEmitter {
  constructor({ method, url, headers }) {
    super();
    this.method = method;
    this.url = url;
    this.headers = headers || {};
    this.destroyed = false;
  }
  destroy() {
    this.destroyed = true;
  }
}

function fakeRes() {
  const res = { statusCode: undefined, body: undefined, headers: {} };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.writeHead = (status, headers = {}) => { res.statusCode = status; Object.assign(res.headers, headers); };
  res.end = (data) => { res.body = data; };
  return res;
}

// Call the request handler. A throw inside the handler makes this helper reject.
async function call(server, { method = 'GET', url = '/', headers, body }) {
  const handler = server.listeners('request')[0];
  const req = new FakeReq({ method, url, headers });
  const res = fakeRes();
  const pending = handler(req, res);
  if (body !== undefined) {
    req.emit('data', body);
    req.emit('end');
  }
  await pending;
  return {
    status: res.statusCode,
    json: res.body === undefined ? undefined : JSON.parse(res.body),
  };
}

const exportGet = (server, query, token) =>
  call(server, {
    method: 'GET',
    url: `/admin/export${query === undefined ? '' : `?${query}`}`,
    headers: token === undefined ? {} : { 'x-admin-token': token },
  });

// ---- SEC-1 regression: non-ASCII header with the same JS string length as the token

test('GET /admin/export returns 401 and does not throw for six latin1 bytes against a 6-char token (SEC-1)', async () => {
  // Exact input from the security report: six 0xE9 bytes, decoded by Node as six 'é' code units.
  // Old code: lengths match (6 === 6), Buffer.from gives 12 bytes vs 6, timingSafeEqual threw.
  const r = await exportGet(loadServer('secret'), 'file=a', '\u00e9'.repeat(6));
  assert.equal(r.status, 401);
  assert.deepEqual(r.json, { error: 'Unauthorized' });
});

test('GET /admin/export returns 401 and does not throw for a multi-byte token vs ASCII of equal length (SEC-1)', async () => {
  // Configured token 'éé' has JS length 2 but 4 UTF-8 bytes. Supplied 'ab' has length 2 and 2 bytes.
  const r = await exportGet(loadServer('\u00e9\u00e9'), 'file=a', 'ab');
  assert.equal(r.status, 401);
  assert.deepEqual(r.json, { error: 'Unauthorized' });
});

test('after a non-ASCII token attempt the handler still serves valid requests (SEC-1, server keeps working)', async () => {
  const server = loadServer('secret');
  const attack = await exportGet(server, 'file=a', '\u00e9'.repeat(6));
  assert.equal(attack.status, 401);
  // Correct token, no file parameter: auth passes and validation returns 400.
  const ok = await exportGet(server, 'file=', 'secret');
  assert.equal(ok.status, 400);
  assert.deepEqual(ok.json, { error: 'Invalid request' });
});

// ---- SEC-1 boundaries: authentication still accepts exactly the configured token

test('GET /admin/export accepts a non-ASCII configured token when the same characters are sent (boundary)', async () => {
  const r = await exportGet(loadServer('\u00e9'), 'file=', '\u00e9');
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('GET /admin/export rejects a non-ASCII token that differs from an ASCII token of the same length', async () => {
  const r = await exportGet(loadServer('abcdef'), 'file=a', '\u00e9bcde');
  assert.equal(r.status, 401);
});

test('GET /admin/export rejects a token that is a prefix of the configured token (invalid input)', async () => {
  const r = await exportGet(loadServer('secret'), 'file=a', 'secre');
  assert.equal(r.status, 401);
});

test('GET /admin/export rejects a token with one extra trailing character (off-by-one)', async () => {
  const r = await exportGet(loadServer('secret'), 'file=a', 'secretx');
  assert.equal(r.status, 401);
});

test('GET /admin/export rejects an empty supplied token when ADMIN_TOKEN is set (invalid input)', async () => {
  const r = await exportGet(loadServer('secret'), 'file=a', '');
  assert.equal(r.status, 401);
});

test('GET /admin/export accepts a one-character token and rejects a different one-character token (boundary)', async () => {
  const accepted = await exportGet(loadServer('a'), 'file=', 'a');
  assert.equal(accepted.status, 400);
  const rejected = await exportGet(loadServer('a'), 'file=', 'b');
  assert.equal(rejected.status, 401);
});

test('GET /admin/export accepts a 4096-character token when it matches exactly (boundary)', async () => {
  const token = 'x'.repeat(4096);
  const r = await exportGet(loadServer(token), 'file=', token);
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});
