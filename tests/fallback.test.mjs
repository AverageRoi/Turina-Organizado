import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';

const project = fileURLToPath(new URL('../', import.meta.url));
test('fallback solo en navegación, con ruta fija y sin reenviar datos', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'turina-fallback-test-'));
  try {
    writeFileSync(join(temp, 'override.toml'), '[params.hosting]\nenableFallback = true\n');
    const build = spawnSync('hugo', ['--source', project, '--config', `${join(project, 'hugo.toml')},${join(temp, 'override.toml')}`, '--destination', join(temp, 'site'), '--cacheDir', join(temp, 'cache'), '--noBuildLock'], { encoding: 'utf8' });
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const source = readFileSync(join(temp, 'site/sw.js'), 'utf8');
    const listeners = {};
    let network = () => Promise.resolve(new Response('principal'));
    runInNewContext(source, { URL, Response, AbortController, setTimeout, clearTimeout,
      fetch: (...args) => network(...args), self: { location: { origin: 'https://turinaxlapublica.org' },
        addEventListener: (name, fn) => { listeners[name] = fn; } } });
    const request = { url: 'https://turinaxlapublica.org/ideas/?privado=no-enviar', mode: 'navigate', method: 'GET' };
    function dispatch(changes = {}) {
      let promise;
      listeners.fetch({ request: { ...request, ...changes }, respondWith: value => { promise = value; } });
      return promise;
    }
    assert.equal(await (await dispatch()).text(), 'principal');
    for (const status of [403, 451, 500, 503]) {
      network = async () => new Response('', { status });
      const response = await dispatch();
      assert.equal(response.status, 302);
      assert.equal(response.headers.get('location'), 'https://turinaxlapublica.netlify.app/ideas/');
    }
    network = async () => { throw new TypeError('Red bloqueada'); };
    assert.equal((await dispatch()).status, 302);
    assert.equal(dispatch({ method: 'POST' }), undefined);
    assert.equal(dispatch({ mode: 'cors', url: 'https://turinaxlapublica.org/api/ideas' }), undefined);
    assert.equal(dispatch({ url: 'https://otro.test/' }), undefined);
    network = async () => new Response('No existe', { status: 404 });
    assert.equal((await dispatch()).status, 404);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});
