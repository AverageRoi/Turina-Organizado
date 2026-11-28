import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import blockedWords from '../../ideas/blocked-words.json' with { type: 'json' };

// Límites de propuesta. Se aplican sin JS.
const MAX_BODY = 8192;
const MAX_STATE = 900_000;
const HOUR = 3_600_000;
const IDEA_COOLDOWN_HOURS = 24; // Espera entre propuestas por navegador y por IP.
const COOKIE = 'ideas_visitor';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
function normalize(text) {
  const substitutions = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[013457@$]/g, c => substitutions[c]).replace(/[^\p{L}\p{N}]/gu, '').replace(/(.)\1+/gu, '$1');
}
// Respetamos los límites de palabra para no bloquear «diputada» por «puta».
function containsBlockedWord(text) {
  const substitutions = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
  const cleaned = text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '')
    .replace(/[013457@$]/g, c => substitutions[c]).replace(/\p{Cf}/gu, '')
    .replace(/(.)\1+/gu, '$1');
  return blockedWords.some(word => {
    const letters = Array.from(word.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/[013457@$]/g, c => substitutions[c]).replace(/(.)\1+/gu, '$1').replace(/[^\p{L}\p{N}]/gu, ''));
    if (!letters.length) return false;
    const pattern = letters.join('[^\\p{L}\\p{N}]*');
    return new RegExp('(?<![\\p{L}\\p{N}])' + pattern + '(?![\\p{L}\\p{N}])', 'u').test(cleaned);
  });
}
function validateText(value, name, min, max) {
  if (typeof value !== 'string') fail(400, `${name} debe ser texto.`);
  const text = value.replace(/\p{Cf}/gu, '').trim().normalize('NFC');
  if (text.length < min || text.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(text))
    fail(400, `${name} debe tener entre ${min} y ${max} caracteres.`);
  return text;
}
async function readBody(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415, 'Se necesita JSON.');
  if (!request.body) fail(400, 'Faltan los datos.');
  const reader = request.body.getReader(), chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) { await reader.cancel(); fail(413, 'El envío es demasiado grande.'); }
    chunks.push(Buffer.from(value));
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
    return body;
  } catch { fail(400, 'Los datos no son válidos.'); }
}

export async function handleRequest(request, env, clientIP, fetchGitHub = fetch) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const json = (body, status = 200) => Response.json(body, { status, headers });
  try {
    if (!['GET', 'POST'].includes(request.method)) {
      headers.Allow = 'GET, POST';
      fail(405, 'Método no permitido.');
    }
    if (!env.GITHUB_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(env.IDEAS_REPOSITORY || '') ||
        !env.IDEAS_BRANCH || env.COOKIE_SECRET?.length < 32 || !env.COOKIE_SECRET || !env.SITE_ORIGIN)
      fail(503, 'El tablón todavía no está configurado.');
    const origin = new URL(env.SITE_ORIGIN).origin;
    const hmac = value => createHmac('sha256', env.COOKIE_SECRET).update(value).digest('base64url');
    const rawCookie = request.headers.get('cookie')?.split(';').map(c => c.trim()).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1) || '';
    const [cookieID, signature] = rawCookie.split('.');
    const expected = hmac('cookie:' + cookieID);
    const validCookie = /^[a-f0-9-]{36}$/.test(cookieID || '') && /^[A-Za-z0-9_-]{43}$/.test(signature || '') && signature.length === expected.length &&
      timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (request.method === 'POST' && (request.headers.get('origin') !== origin || !validCookie))
      fail(403, 'Recarga la página y permite su cookie para participar.');
    const visitor = validCookie ? cookieID : randomUUID();
    // Solo se crea al solicitar participar; consultar las ideas no instala cookies.
    const participate = request.headers.get('X-Ideas-Participate') === '1';
    const participationOrigin = request.headers.get('Origin') ||
      (request.headers.get('Sec-Fetch-Site') === 'same-origin' ? new URL(request.url).origin : '');
    if (participate && participationOrigin !== origin) fail(403, 'Origen no permitido.');
    if (!validCookie && participate) headers['Set-Cookie'] = `${COOKIE}=${visitor}.${hmac('cookie:' + visitor)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000${origin.startsWith('https:') ? '; Secure' : ''}`;
    const voter = id => hmac(`vote:${id}:${visitor}`);
    const view = state => ({ ideas: state.ideas.map(i => ({ id: i.id, title: i.title,
      description: i.description, createdAt: i.createdAt, votes: i.voters.length, voted: i.voters.includes(voter(i.id)) })) });

    let body;
    if (request.method === 'POST') {
      if (!clientIP) fail(503, 'No se puede comprobar el límite de envíos.');
      body = await readBody(request);
      if (body.action === 'submit') {
        if (body.website) fail(400, 'No se ha podido aceptar el envío.');
        body.title = validateText(body.title, 'El título', 6, 120);
        body.description = validateText(body.description, 'La descripción', 20, 2000);
        if (containsBlockedWord(body.title) || containsBlockedWord(body.description))
          fail(400, 'El texto contiene una palabra o frase no permitida. Revísalo antes de enviarlo.');
      } else if (body.action !== 'vote' || !/^[a-f0-9-]{36}$/.test(body.id || '') || typeof body.voted !== 'boolean') {
        fail(400, 'La operación no es válida.');
      }
    }
    const url = `https://api.github.com/repos/${env.IDEAS_REPOSITORY}/contents/ideas/state.json`;
    const github = (url, options = {}) => fetchGitHub(url, {
      ...options, signal: AbortSignal.timeout(5000), headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json',
        'User-Agent': 'Turina-Ideas'
      }
    });
    // El SHA evita sobrescribir votos o borrados de otro usuario/administrador.
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await github(`${url}?ref=${encodeURIComponent(env.IDEAS_BRANCH)}`);
      if (!response.ok) fail(503, 'No se puede leer el tablón. Inténtalo más tarde.');
      const file = await response.json();
      if (file.encoding !== 'base64' || !file.content || file.content.length > MAX_STATE * 1.5)
        fail(503, 'El tablón necesita mantenimiento.');
      const state = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
      if (!Array.isArray(state.ideas) || !state.rates || typeof state.rates !== 'object') throw new Error();
      if (request.method === 'GET') return json(view(state));
      const current = state.ideas.find(i => i.id === body.id);
      if (body.action === 'vote') {
        if (!current) fail(404, 'Esta idea ya no está disponible.');
        if (current.voters.includes(voter(current.id)) === body.voted) return json(view(state));
      } else if (state.ideas.some(i => normalize(i.title) === normalize(body.title))) {
        fail(409, 'Ya existe una idea con ese título. Puedes votarla.');
      }
      const now = Date.now(), hour = Math.floor(now / HOUR);
      state.rates = Object.fromEntries(Object.entries(state.rates).filter(([, r]) => r.expires > now));
      // El plazo empieza al publicar: no se reinicia al cambiar de día ni al borrar cookies.
      if (body.action === 'submit') {
        const keys = [hmac(`proposal-browser:${visitor}`), hmac(`proposal-network:${clientIP}`)];
        const expires = Math.max(...keys.map(key => state.rates[key]?.expires || 0));
        if (expires > now) {
          headers['Retry-After'] = String(Math.ceil((expires - now) / 1000));
          fail(429, `Solo se permite una propuesta cada ${IDEA_COOLDOWN_HOURS} horas por navegador y conexión. Podrás enviar otra en ${Math.ceil((expires - now) / HOUR)} h.`);
        }
        for (const key of keys) state.rates[key] = { expires: now + IDEA_COOLDOWN_HOURS * HOUR };
      }
      // Los votos conservan límites independientes. Nunca se guarda la IP en claro.
      for (const [key, maxWrites] of [
        [hmac(`browser:${hour}:${visitor}`), 60], [hmac(`network:${hour}:${clientIP}`), 300]
      ]) {
        const rate = state.rates[key] || { count: 0, expires: (hour + 1) * HOUR };
        if (rate.count >= maxWrites) {
          headers['Retry-After'] = String(Math.ceil((rate.expires - now) / 1000));
          fail(429, 'Has enviado demasiadas acciones. Espera un poco antes de intentarlo de nuevo.');
        }
        rate.count++;
        state.rates[key] = rate;
      }
      if (body.action === 'submit') state.ideas.push({ id: randomUUID(), title: body.title,
        description: body.description, createdAt: new Date(now).toISOString(), voters: [] });
      else current.voters = body.voted ? [...current.voters, voter(current.id)] : current.voters.filter(v => v !== voter(current.id));
      const content = Buffer.from(JSON.stringify(state, null, 2));
      if (content.length > MAX_STATE) fail(503, 'El tablón está lleno. Pide a la organización que archive ideas antiguas.');
      const saved = await github(url, { method: 'PUT', body: JSON.stringify({
        message: 'Actualizar tablón de ideas [skip ci]', branch: env.IDEAS_BRANCH,
        sha: file.sha, content: content.toString('base64')
      }) });
      if (saved.ok) return json(view(state));
      if (![409, 422].includes(saved.status)) fail(503, 'No se pudo guardar el cambio. Inténtalo más tarde.');
    }
    fail(409, 'Otra persona ha actualizado el tablón. Vuelve a intentarlo.');
  } catch (error) {
    return json({ error: error.status ? error.message : 'El tablón no está disponible temporalmente.' }, error.status || 503);
  }
}

export default (request, context) => handleRequest(request, process.env, context.ip);
export const config = {
  path: '/api/ideas',
  rateLimit: { windowLimit: 90, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
