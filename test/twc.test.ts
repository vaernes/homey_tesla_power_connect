import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { TWC } from '../lib/twc';

test('stores network errors returned by fetch', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw Object.assign(new Error('fetch failed'), {
      cause: Object.assign(new Error('connect ECONNREFUSED'), {
        code: 'ECONNREFUSED',
      }),
    });
  };

  try {
    const api = new TWC('192.0.2.10');
    assert.equal(await api.getVersion(), null);
    assert.equal(
      api.getLastError(),
      '[getVersion]: fetch failed (ECONNREFUSED: connect ECONNREFUSED)',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('formats IPv4, IPv6 and addresses with ports correctly', async () => {
  const originalFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return new Response('{"serial_number":"test"}');
  };

  try {
    for (const address of ['192.0.2.10', '192.0.2.10:8080', 'charger.local:8080', '2001:db8::10', '[2001:db8::10]', '[2001:db8::10]:8080']) {
      assert.ok(await new TWC(address).getVersion());
    }
    assert.deepEqual(urls, [
      'http://192.0.2.10/api/1/version',
      'http://192.0.2.10:8080/api/1/version',
      'http://charger.local:8080/api/1/version',
      'http://[2001:db8::10]/api/1/version',
      'http://[2001:db8::10]/api/1/version',
      'http://[2001:db8::10]:8080/api/1/version',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fetches the version through an explicit port', async () => {
  const server = createServer((_request, response) => {
    response.end('{"serial_number":"test"}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const version = await new TWC(`127.0.0.1:${address.port}`).getVersion();
    assert.equal(version?.getSerialNumber(), 'test');
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('reports timeout duration for aborted requests', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      reject(new DOMException('This operation was aborted', 'AbortError'));
    });
  });

  try {
    const api = new TWC('192.0.2.10', 25);
    assert.equal(await api.getVitals(), null);
    assert.equal(
      api.getLastError(),
      '[getVitals]: Request timed out after 25 ms (AbortError: This operation was aborted)',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
