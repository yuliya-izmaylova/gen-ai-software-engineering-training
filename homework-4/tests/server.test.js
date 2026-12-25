'use strict';
// Unit tests for the request handler changes in src/server.js (bug-001 fixes D-5a/b/c/d, A1, A2, A3, M-1).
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

// Call the request handler. `body` is emitted as one data chunk followed by 'end'.
// `error` is emitted as a request 'error' instead.
async function call(server, { method = 'GET', url = '/', headers, body, error }) {
  const handler = server.listeners('request')[0];
  const req = new FakeReq({ method, url, headers });
  const res = fakeRes();
  const pending = handler(req, res);
  if (error) req.emit('error', error);
  if (body !== undefined) {
    req.emit('data', body);
    req.emit('end');
  }
  await pending;
  return {
    req,
    status: res.statusCode,
    json: res.body === undefined ? undefined : JSON.parse(res.body),
  };
}

const post = (server, payload) =>
  call(server, {
    method: 'POST',
    url: '/cart/total',
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

const exportGet = (server, query, token) =>
  call(server, {
    method: 'GET',
    url: `/admin/export${query === undefined ? '' : `?${query}`}`,
    headers: token === undefined ? {} : { 'x-admin-token': token },
  });

// ---- POST /cart/total: happy path, interaction with calculateTotal/applyDiscount

test('POST /cart/total returns the discounted total for a valid cart', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 2 }], discountPercent: 10 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 18 });
});

test('POST /cart/total without discountPercent returns the undiscounted total', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 2 }, { price: 5, quantity: 1 }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 25 });
});

test('POST /cart/total applies a 10% discount to a single-item cart (bug reports 1 and 2)', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1 }], discountPercent: 10 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 9 });
});

// ---- POST /cart/total: boundaries (accepted values)

test('POST /cart/total accepts discountPercent of exactly 100 and returns 0', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1 }], discountPercent: 100 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 0 });
});

test('POST /cart/total accepts discountPercent of exactly 0', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1 }], discountPercent: 0 });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 10 });
});

test('POST /cart/total accepts a quantity of exactly 1 and a price of exactly 0', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 0, quantity: 1 }, { price: 10, quantity: 1 }] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { total: 10 });
});

// ---- POST /cart/total: invalid input (fix D-5d)

test('POST /cart/total rejects a negative quantity with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: -5 }] });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('POST /cart/total rejects a zero quantity with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 0 }] });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects a negative price with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: -1, quantity: 1 }] });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('POST /cart/total rejects a non-integer quantity with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1.5 }] });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects a non-numeric price with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: '10', quantity: 1 }] });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects a discountPercent above 100 with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1 }], discountPercent: 101 });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('POST /cart/total rejects a negative discountPercent with 400', async () => {
  const r = await post(loadServer('t'), { items: [{ price: 10, quantity: 1 }], discountPercent: -5 });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects items that is not an array with 400', async () => {
  const r = await post(loadServer('t'), { items: 'abc' });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects an item that is null with 400', async () => {
  const r = await post(loadServer('t'), { items: [null] });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects a missing items field with 400', async () => {
  const r = await post(loadServer('t'), { discountPercent: 10 });
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects an empty body with 400', async () => {
  const r = await post(loadServer('t'), '');
  assert.equal(r.status, 400);
});

test('POST /cart/total rejects malformed JSON with 400', async () => {
  const r = await post(loadServer('t'), '{bad json');
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

// ---- POST /cart/total: body handling (fix A2)

test('POST /cart/total rejects a body over 1 MiB with 400 and destroys the request', async () => {
  const padded = '{"items":[{"price":1,"quantity":1}],"pad":"' + 'a'.repeat(1024 * 1024) + '"}';
  const r = await post(loadServer('t'), padded);
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
  assert.equal(r.req.destroyed, true);
});

test('POST /cart/total returns 400 when the request stream emits an error', async () => {
  const r = await call(loadServer('t'), {
    method: 'POST',
    url: '/cart/total',
    error: new Error('socket hang up'),
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

// ---- GET /admin/export: authentication (fix D-5b, D-5c)

test('GET /admin/export returns 401 when no token header is sent', async () => {
  const r = await exportGet(loadServer('test-token'), 'file=a.csv');
  assert.equal(r.status, 401);
  assert.deepEqual(r.json, { error: 'Unauthorized' });
});

test('GET /admin/export rejects the old hardcoded token when ADMIN_TOKEN is unset (fail closed)', async () => {
  // Old code accepted 'sk-admin-12345-secret' unconditionally.
  const r = await exportGet(loadServer(undefined), 'file=a.csv', 'sk-admin-12345-secret');
  assert.equal(r.status, 401);
});

test('GET /admin/export fails closed when ADMIN_TOKEN is unset, even for an empty token', async () => {
  const r = await exportGet(loadServer(undefined), 'file=a.csv', '');
  assert.equal(r.status, 401);
});

test('GET /admin/export rejects a wrong token of the same length with 401', async () => {
  const r = await exportGet(loadServer('test-token-1'), 'file=a.csv', 'test-token-2');
  assert.equal(r.status, 401);
});

test('GET /admin/export rejects a token of a different length with 401', async () => {
  const r = await exportGet(loadServer('test-token'), 'file=a.csv', 'x');
  assert.equal(r.status, 401);
});

test('GET /admin/export accepts the configured token and moves on to file validation', async () => {
  // No file parameter: the request passes auth and fails validation with 400, not 401.
  const r = await exportGet(loadServer('test-token'), undefined, 'test-token');
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

// ---- GET /admin/export: file validation (fix D-5a, A1, A3)

test('GET /admin/export rejects a path traversal outside the export directory with 400', async () => {
  // Old code read ../src/server.js. The new code refuses before any read.
  const r = await exportGet(loadServer('test-token'), 'file=' + encodeURIComponent('../src/server.js'), 'test-token');
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('GET /admin/export rejects an absolute path outside the export directory with 400', async () => {
  const r = await exportGet(loadServer('test-token'), 'file=' + encodeURIComponent('/no-such-dir/secret.txt'), 'test-token');
  assert.equal(r.status, 400);
});

test('GET /admin/export rejects an empty file parameter with 400', async () => {
  const r = await exportGet(loadServer('test-token'), 'file=', 'test-token');
  assert.equal(r.status, 400);
});

test('GET /admin/export rejects a file name containing a NUL byte with 400', async () => {
  const r = await exportGet(loadServer('test-token'), 'file=a%00b.csv', 'test-token');
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});

test('GET /admin/export accepts a traversal that stays inside the export directory (boundary)', async () => {
  // 'sub/../no-such-export.csv' resolves inside the export directory, so it is not refused by validation.
  // The file does not exist, so the response is the generic 404.
  const r = await exportGet(loadServer('test-token'), 'file=' + encodeURIComponent('sub/../no-such-export-7f3a.csv'), 'test-token');
  assert.equal(r.status, 404);
});

test('GET /admin/export returns a generic 404 body for a missing file, without the OS error text', async () => {
  // Old code returned e.message, which contains the resolved path.
  const r = await exportGet(loadServer('test-token'), 'file=no-such-export-7f3a.csv', 'test-token');
  assert.equal(r.status, 404);
  assert.deepEqual(r.json, { error: 'Not found' });
});

// ---- Malformed request URL (fix M-1)

test('a request whose URL cannot be parsed returns 400 instead of crashing the handler', async () => {
  // '//' is an invalid URL for new URL(req.url, base). Old code threw.
  const r = await call(loadServer('t'), { method: 'GET', url: '//' });
  assert.equal(r.status, 400);
  assert.deepEqual(r.json, { error: 'Invalid request' });
});
