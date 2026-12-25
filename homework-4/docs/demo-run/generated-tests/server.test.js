'use strict';
// Tests for the request handler in src/server.js changed by bug 001.
// No port is opened: the handler is called directly with in-memory request/response stand-ins.
// ADMIN_TOKEN is read at module load, so each group loads a fresh copy of the module with a fake token.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PassThrough } = require('node:stream');

const FAKE_TOKEN = 'test-token-fake';
const EXPORT_DIR = path.join(__dirname, '..', 'exports');

// Load src/server.js fresh with ADMIN_TOKEN set to `token` (undefined = unset). Restores the env afterwards.
function loadHandler(token) {
  const saved = process.env.ADMIN_TOKEN;
  if (token === undefined) delete process.env.ADMIN_TOKEN;
  else process.env.ADMIN_TOKEN = token;
  const file = require.resolve('../src/server');
  delete require.cache[file];
  try {
    const { server } = require(file);
    // The 'request' listener is the handler. Calling it does not open a port.
    return server.listeners('request')[0];
  } finally {
    if (saved === undefined) delete process.env.ADMIN_TOKEN;
    else process.env.ADMIN_TOKEN = saved;
  }
}

function fakeRes() {
  const res = { statusCode: undefined, headers: {}, raw: undefined };
  res.done = new Promise((resolve) => {
    res.finish = resolve;
  });
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = String(value); };
  res.writeHead = (status, headers = {}) => {
    res.statusCode = status;
    for (const [k, v] of Object.entries(headers)) res.headers[k.toLowerCase()] = String(v);
  };
  res.end = (chunk) => {
    res.raw = chunk;
    res.finish();
  };
  return res;
}

// Send one request through the handler and resolve with { status, body, headers }.
async function call(handler, { method = 'GET', url = '/', headers = {}, body } = {}) {
  const req = new PassThrough();
  req.method = method;
  req.url = url;
  req.headers = headers;
  const res = fakeRes();
  handler(req, res);
  if (body === undefined) req.end();
  else req.end(body);
  await res.done;
  return { status: res.statusCode, body: JSON.parse(res.raw), headers: res.headers };
}

const exportUrl = (query) => `/admin/export?${query}`;

// ---- POST /cart/total (applyDiscount, calculateTotal) ----

test('POST /cart/total returns the total of a single-item cart (D-1 regression)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    method: 'POST', url: '/cart/total',
    body: JSON.stringify({ items: [{ price: 5, quantity: 2 }] }),
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { total: 10 });
});

test('POST /cart/total applies a 10 percent discount to the full cart (D-2 and D-1 regression)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    method: 'POST', url: '/cart/total',
    body: JSON.stringify({ items: [{ price: 5, quantity: 1 }, { price: 10, quantity: 2 }], discountPercent: 10 }),
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { total: 22.5 });
});

test('POST /cart/total with a negative price gives 400 Invalid request (D-7 end to end)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    method: 'POST', url: '/cart/total',
    body: JSON.stringify({ items: [{ price: -50, quantity: 1 }] }),
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid request' });
});

test('POST /cart/total with discountPercent 150 gives 400 (D-7 end to end)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    method: 'POST', url: '/cart/total',
    body: JSON.stringify({ items: [{ price: 5, quantity: 1 }], discountPercent: 150 }),
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid request' });
});

test('POST /cart/total with discountPercent as a string gives 400 (D-7 end to end)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    method: 'POST', url: '/cart/total',
    body: JSON.stringify({ items: [{ price: 5, quantity: 1 }], discountPercent: '10' }),
  });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid request' });
});

test('POST /cart/total with an empty body gives 400 (invalid input)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { method: 'POST', url: '/cart/total' });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid request' });
});

test('POST /cart/total with a body over 1,000,000 characters gives 400 (A-1 body limit)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  // Valid JSON, so only the size limit can reject it. Without the limit this would return 200 with total 0.
  const big = JSON.stringify({ items: [], pad: 'x'.repeat(1_000_000) });
  assert.ok(big.length > 1_000_000);
  const r = await call(handler, { method: 'POST', url: '/cart/total', body: big });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid request' });
});

test('POST /cart/total with a body that is aborted mid-stream gives 400 (A-1 error handler)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const req = new PassThrough();
  req.method = 'POST';
  req.url = '/cart/total';
  req.headers = {};
  const res = fakeRes();
  handler(req, res);
  req.destroy(new Error('client aborted'));
  await res.done;
  assert.equal(res.statusCode, 400);
  assert.deepEqual(JSON.parse(res.raw), { error: 'Invalid request' });
});

// ---- X-Request-Id (A-2) ----

test('every response carries an 8-character lowercase hex X-Request-Id (A-2)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: '/unknown' });
  assert.equal(r.status, 404);
  assert.match(r.headers['x-request-id'], /^[0-9a-f]{8}$/);
});

// ---- Unknown route ----

test('an unknown route gives 404 with a generic error', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: '/nope' });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: 'Not found' });
});

// ---- GET /admin/export: authentication (D-6) ----

test('admin export with no token header gives 401 (D-6)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=a.txt') });
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: 'Unauthorized' });
});

test('admin export with a wrong token of the same length gives 401 (D-6)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const wrong = 'x'.repeat(FAKE_TOKEN.length);
  const r = await call(handler, { url: exportUrl('file=a.txt'), headers: { 'x-admin-token': wrong } });
  assert.equal(r.status, 401);
});

test('admin export with a wrong token of a different length gives 401, not a crash (D-6)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=a.txt'), headers: { 'x-admin-token': 'short' } });
  assert.equal(r.status, 401);
});

test('admin export with an empty token header gives 401 (D-6 invalid input)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=a.txt'), headers: { 'x-admin-token': '' } });
  assert.equal(r.status, 401);
});

test('admin export with the old hard-coded token gives 401 when ADMIN_TOKEN is set (D-6)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=a.txt'), headers: { 'x-admin-token': 'sk-admin-12345-secret' } });
  assert.equal(r.status, 401);
});

test('admin export fails closed when ADMIN_TOKEN is unset, even with the old literal (D-6)', async () => {
  const handler = loadHandler(undefined);
  const r = await call(handler, { url: exportUrl('file=a.txt'), headers: { 'x-admin-token': 'sk-admin-12345-secret' } });
  assert.equal(r.status, 401);
  assert.deepEqual(r.body, { error: 'Unauthorized' });
});

test('admin export with the right token passes auth (D-6 happy path)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=missing-fixture-file.txt'), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.notEqual(r.status, 401);
});

// ---- GET /admin/export: path handling (D-4, A-3) ----

test('admin export rejects a ../ traversal to package.json with 400 (D-4 regression)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=..%2Fpackage.json'), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

test('admin export rejects an absolute path to /etc/passwd with 400 (D-4)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=%2Fetc%2Fpasswd'), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

test('admin export rejects a sibling directory that shares the exports prefix with 400 (D-4)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=..%2Fexports-evil%2Fx'), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

test('admin export rejects a name that resolves to the exports directory itself with 400 (D-4 boundary)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file=.'), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

test('admin export with a missing file parameter gives 400 (A-3 invalid input)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: '/admin/export', headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

test('admin export with an empty file parameter gives 400 (A-3 boundary)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, { url: exportUrl('file='), headers: { 'x-admin-token': FAKE_TOKEN } });
  assert.equal(r.status, 400);
  assert.deepEqual(r.body, { error: 'Invalid file' });
});

// ---- GET /admin/export: error leak (D-8) ----

test('admin export for a file that does not exist gives 404 with a generic message and no server path (D-8 regression)', async () => {
  const handler = loadHandler(FAKE_TOKEN);
  const r = await call(handler, {
    url: exportUrl('file=no-such-export-0001.txt'),
    headers: { 'x-admin-token': FAKE_TOKEN },
  });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body, { error: 'Not found' });
  assert.ok(!JSON.stringify(r.body).includes(EXPORT_DIR), 'response must not contain the server path');
});
