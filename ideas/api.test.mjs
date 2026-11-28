import { test } from 'node:test';
import assert from 'node:assert/strict';

// Solo se sustituye GitHub: la validación, cookies y operaciones son reales.
import { handleRequest } from '../netlify/functions/ideas.mjs';
const env = { GITHUB_TOKEN: 'test-token', IDEAS_REPOSITORY: 'test/site',
  IDEAS_BRANCH: 'ideas-data', SITE_ORIGIN: 'https://site.test', COOKIE_SECRET: 'a'.repeat(64) };
function github() {
  let state = { ideas: [], rates: {} }, version = 0;
  const fetch = async (url, options = {}) => {
    if (options.method !== 'PUT') return Response.json({ sha: String(version),
      content: Buffer.from(JSON.stringify(state)).toString('base64'), encoding: 'base64' });
    const body = JSON.parse(options.body);
    if (body.sha !== String(version)) return Response.json({}, { status: 409 });
    state = JSON.parse(Buffer.from(body.content, 'base64')); version++;
    return Response.json({ content: { sha: String(version) } });
  };
  return { fetch, state: () => state };
}
async function visitor(store, ip = '192.0.2.1') {
  const get = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, ip, store.fetch);
  const cookie = get.headers.get('set-cookie')?.split(';')[0];
  return async (body, overrides = {}) => handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', {
    method: 'POST', headers: { Origin: env.SITE_ORIGIN, 'Content-Type': 'application/json', Cookie: cookie || '', ...overrides },
    body: JSON.stringify(body)
  }), env, ip, store.fetch);
}
const idea = { action: 'submit', title: 'Más espacios de estudio', description: 'Proponemos abrir una sala para estudiar después de las clases.', website: '' };

test('los dos dominios comparten propuestas y límite por IP, con cookies independientes', async () => {
  const store = github();
  const clients = [];
  for (const origin of ['https://turinaxlapublica.org', 'https://turinaxlapublica.netlify.app']) {
    const hostEnv = { ...env, SITE_ORIGIN: origin };
    const call = (headers, body) => handleRequest(new Request(origin + '/api/ideas', {
      method: body ? 'POST' : 'GET', headers,
      body: body ? JSON.stringify(body) : undefined
    }), hostEnv, '192.0.2.1', store.fetch);
    const session = await call({ Origin: origin, 'X-Ideas-Participate': '1' });
    const cookie = session.headers.get('set-cookie').split(';')[0];
    clients.push(body => call({ Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body));
  }
  const [main, backup] = clients;
  const submitted = await main(idea);
  assert.equal(submitted.status, 200);
  const id = (await submitted.json()).ideas[0].id;
  const shared = await (await backup()).json();
  assert.equal(shared.ideas[0].title, idea.title);
  assert.equal((await backup({ ...idea, title: 'Otra propuesta desde el respaldo' })).status, 429);
  assert.equal((await main({ action: 'vote', id, voted: true })).status, 200);
  const independent = await (await backup()).json();
  assert.equal(independent.ideas[0].votes, 1);
  assert.equal(independent.ideas[0].voted, false);
  assert.equal((await main({ action: 'vote', id, voted: false })).status, 200);
  assert.equal((await (await backup()).json()).ideas[0].votes, 0);
});

test('permite enviar ideas y devuelve solo los datos públicos', async () => {
  const store = github(), post = await visitor(store);
  const response = await post(idea);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.ideas[0].title, idea.title);
  assert.equal(data.ideas[0].votes, 0);
  assert.equal(data.ideas[0].voted, false);
  assert.ok(!JSON.stringify(data).includes('rates'));
});
test('un voto por navegador; repetir es idempotente y permite quitarlo', async () => {
  const store = github(), post = await visitor(store);
  const id = (await (await post(idea)).json()).ideas[0].id;
  for (let i = 0; i < 2; i++) assert.equal((await (await post({ action: 'vote', id, voted: true })).json()).ideas[0].votes, 1);
  assert.equal((await (await post({ action: 'vote', id, voted: false })).json()).ideas[0].votes, 0);
});
test('votos simultáneos de dos navegadores no se pierden', async () => {
  const store = github(), a = await visitor(store), b = await visitor(store);
  const id = (await (await a(idea)).json()).ideas[0].id;
  const results = await Promise.all([a({ action: 'vote', id, voted: true }), b({ action: 'vote', id, voted: true })]);
  assert.deepEqual(results.map(r => r.status), [200, 200]);
  assert.equal(store.state().ideas[0].voters.length, 2);
});
test('filtra mayúsculas, acentos, separadores, repeticiones y números', async () => {
  for (const title of ['CASINO ONLINE', 'cásino online', 'c.a.s.i.n.o online', 'c4s1n0 onl1ne', 'caaasino onliiine', 'c\u200basino online']) {
    const post = await visitor(github());
    assert.equal((await post({ ...idea, title })).status, 400, title);
  }
});
test('rechaza origen ajeno, cookie falsa, campos inválidos y honeypot', async () => {
  const store = github(), post = await visitor(store);
  assert.equal((await post(idea, { Origin: 'https://other.test' })).status, 403);
  assert.equal((await post(idea, { Cookie: 'ideas_visitor=forged' })).status, 403);
  for (const changes of [{ title: '' }, { description: [] }, { title: 'x'.repeat(121) }, { website: 'spam' }])
    assert.equal((await post({ ...idea, ...changes })).status, 400);
  assert.equal(store.state().ideas.length, 0);
});
test('limita envíos repetidos y no almacena IP ni cookie sin cifrar', async () => {
  const store = github(), post = await visitor(store);
  assert.equal((await post(idea)).status, 200);
  assert.equal((await post({ ...idea, title: 'Otra idea para el centro' })).status, 429);
  assert.ok(!JSON.stringify(store.state()).includes('192.0.2.1'));
});
test('fallos de GitHub no se convierten en éxito ni filtran secretos', async () => {
  const response = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, '192.0.2.1', async () => new Response(env.GITHUB_TOKEN, { status: 403 }));
  assert.equal(response.status, 503);
  assert.ok(!(await response.text()).includes(env.GITHUB_TOKEN));
});

test('rechaza JSON roto, cuerpos enormes, acciones desconocidas y votos sobre ideas borradas', async () => {
  const store = github(), post = await visitor(store);
  assert.equal((await post({ action: 'delete', id: 'x' })).status, 400);
  assert.equal((await post({ ...idea, description: 'x'.repeat(9000) })).status, 413);
  assert.equal((await post({ action: 'vote', id: 'a'.repeat(36), voted: 'true' })).status, 400);
  assert.equal((await post({ action: 'vote', id: 'a'.repeat(36), voted: true })).status, 404);
  const get = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, '192.0.2.1', store.fetch);
  const response = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { method: 'POST',
    headers: { Origin: env.SITE_ORIGIN, Cookie: get.headers.get('set-cookie').split(';')[0], 'Content-Type': 'application/json' }, body: '{' }), env, '192.0.2.1', store.fetch);
  assert.equal(response.status, 400);
  assert.equal(store.state().ideas.length, 0);
});
test('recargar conserva el voto y otro navegador no puede retirarlo', async () => {
  const store = github();
  const get = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, '192.0.2.1', store.fetch);
  const cookie = get.headers.get('set-cookie').split(';')[0];
  const post = async body => handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { method: 'POST', headers: {
    Origin: env.SITE_ORIGIN, Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env, '192.0.2.1', store.fetch);
  const id = (await (await post(idea)).json()).ideas[0].id;
  await post({ action: 'vote', id, voted: true });
  const other = await visitor(store);
  assert.equal((await (await other({ action: 'vote', id, voted: false })).json()).ideas[0].votes, 1);
  const reload = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { Cookie: cookie } }), env, '192.0.2.1', store.fetch);
  const data = await reload.json();
  assert.equal(data.ideas[0].voted, true);
  assert.equal(data.ideas[0].votes, 1);
  assert.ok(!JSON.stringify(data).includes(cookie.split('=')[1].split('.')[0]));
  assert.ok(!JSON.stringify(data).includes(store.state().ideas[0].voters[0]));
});
test('la conexión limita envíos incluso regenerando la cookie', async () => {
  const store = github();
  for (let i = 0; i < 21; i++) {
    const post = await visitor(store);
    const response = await post({ ...idea, title: `Propuesta número ${String.fromCharCode(97+i)}` });
    assert.equal(response.status, i < 1 ? 200 : 429);
  }
  assert.equal(store.state().ideas.length, 1);
});
test('un borrado del administrador gana frente a un voto concurrente', async () => {
  const store = github(), post = await visitor(store);
  const id = (await (await post(idea)).json()).ideas[0].id;
  let conflict = false;
  const fetch = async (url, options) => {
    if (options.method === 'PUT' && !conflict) {
      conflict = true; store.state().ideas = [];
      return Response.json({}, { status: 409 });
    }
    return store.fetch(url, options);
  };
  const visitorGet = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, '192.0.2.2', fetch);
  const response = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { method: 'POST', headers: {
    Origin: env.SITE_ORIGIN, Cookie: visitorGet.headers.get('set-cookie').split(';')[0], 'Content-Type': 'application/json'
  }, body: JSON.stringify({ action: 'vote', id, voted: true }) }), env, '192.0.2.2', fetch);
  assert.equal(response.status, 404);
  assert.equal(store.state().ideas.length, 0);
});

test('dos peticiones simultáneas del mismo voto solo suman una vez', async () => {
  const store = github(), post = await visitor(store);
  const id = (await (await post(idea)).json()).ideas[0].id;
  const responses = await Promise.all([post({ action: 'vote', id, voted: true }), post({ action: 'vote', id, voted: true })]);
  assert.deepEqual(responses.map(r => r.status), [200, 200]);
  assert.equal(store.state().ideas[0].voters.length, 1);
});
test('filtra también la descripción y no acepta títulos invisibles', async () => {
  const post = await visitor(github());
  assert.equal((await post({ ...idea, description: 'Queremos promocionar c4s1n0 online para todo el mundo.' })).status, 400);
  assert.equal((await post({ ...idea, title: '\u200b'.repeat(20) })).status, 400);
});
test('sin configuración no escribe y no publica credenciales', async () => {
  const response = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), {}, '192.0.2.1', () => { throw new Error('No debe llamar a GitHub'); });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

 test('bloquea insultos y sus evasiones sin rechazar palabras normales', async () => {
  for (const title of ['Esto es una PUTA mierda', 'Esto es una p.u.t.a idea', 'Esto es una p u t a idea', 'Menudo c4brón', 'Menudo gilipoooollas']) {
    const post = await visitor(github());
    assert.equal((await post({ ...idea, title })).status, 400, title);
  }
  for (const title of ['Invitar a una diputada', 'Computadoras para estudiar', 'Organizar una disputa deportiva']) {
    const post = await visitor(github());
    assert.equal((await post({ ...idea, title })).status, 200, title);
  }
});

test('el plazo dura 24 horas completas y permite votar durante la espera', async () => {
  const originalNow = Date.now;
  let now = Date.UTC(2026, 10, 24, 23, 59);
  Date.now = () => now;
  try {
    const store = github(), post = await visitor(store);
    const id = (await (await post(idea)).json()).ideas[0].id;
    now += 2 * 60_000;
    const fresh = await visitor(store);
    let response = await fresh({ ...idea, title: 'Otra propuesta diferente' });
    assert.equal(response.status, 429);
    assert.equal(Number(response.headers.get('retry-after')), 24 * 3600 - 120);
    assert.equal((await post({ action: 'vote', id, voted: true })).status, 200);
    assert.equal((await post({ action: 'vote', id, voted: false })).status, 200);
    now += 24 * 3600_000 - 120_000;
    assert.equal((await fresh({ ...idea, title: 'Otra propuesta diferente' })).status, 200);
  } finally { Date.now = originalNow; }
});
test('dos envíos simultáneos desde la misma IP solo publican una propuesta', async () => {
  const store = github(), a = await visitor(store), b = await visitor(store);
  const responses = await Promise.all([a(idea), b({ ...idea, title: 'Otra propuesta concurrente' })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 429]);
  assert.equal(store.state().ideas.length, 1);
});
test('otro navegador en otra IP puede publicar, pero la misma cookie sigue limitada', async () => {
  const store = github(), post = await visitor(store);
  assert.equal((await post(idea)).status, 200);
  const other = await visitor(store, '192.0.2.2');
  assert.equal((await other({ ...idea, title: 'Otra propuesta independiente' })).status, 200);
  const get = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: { 'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN } }), env, '192.0.2.3', store.fetch);
  const cookie = get.headers.get('set-cookie').split(';')[0];
  const send = ip => handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { method: 'POST', headers: {
    Origin: env.SITE_ORIGIN, Cookie: cookie, 'Content-Type': 'application/json'
  }, body: JSON.stringify({ ...idea, title: ip }) }), env, ip, store.fetch);
  assert.equal((await send('192.0.2.3')).status, 200);
  assert.equal((await send('192.0.2.4')).status, 429);
});

test('leer no instala cookies; participar exige el origen propio', async () => {
  const store = github();
  const read = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas'), env, '192.0.2.1', store.fetch);
  assert.equal(read.status, 200);
  assert.equal(read.headers.get('set-cookie'), null);
  const foreign = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: {
    'X-Ideas-Participate': '1', Origin: 'https://otro.test'
  } }), env, '192.0.2.1', store.fetch);
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers.get('set-cookie'), null);
  const participate = await handleRequest(new Request(env.SITE_ORIGIN + '/api/ideas', { headers: {
    'X-Ideas-Participate': '1', Origin: env.SITE_ORIGIN
  } }), env, '192.0.2.1', store.fetch);
  assert.match(participate.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  assert.match(participate.headers.get('set-cookie'), /Secure/);
});
