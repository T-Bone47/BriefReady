import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import app from '../../api/[route].js';

test('The built Vercel entry point serves the health endpoint', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/health', {
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.equal(body.status, 'ok');
  assert.equal(body.service, 'briefready-api');
  assert.equal(typeof body.geminiConfigured, 'boolean');
});
