// Vista previa local: usa la API real con datos de ejemplo en memoria, sin GitHub.
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { handleRequest } from '../netlify/functions/ideas.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const output = mkdtempSync(join(tmpdir(), 'turina-preview-'));
const origin = 'http://127.0.0.1:8771';
const build = spawnSync('hugo', ['--destination', output, '--baseURL', origin, '--noBuildLock'], { cwd: project, stdio: 'inherit' });
if (build.status !== 0) { rmSync(output, { recursive: true, force: true }); process.exit(1); }
let state = { ideas: [
  { id: '11111111-1111-4111-8111-111111111111', title: 'Más libros en la biblioteca', description: 'Ampliar los recursos disponibles para estudiar en la biblioteca.', createdAt: '2026-11-20T10:00:00Z', voters: ['ejemplo1', 'ejemplo2'] },
  { id: '22222222-2222-4222-8222-222222222222', title: 'Un patio con más sombra', description: 'Instalar zonas de sombra y bancos para disfrutar del patio durante los recreos.', createdAt: '2026-11-21T10:00:00Z', voters: [] }
], rates: {} }, version = 0;
const env = { GITHUB_TOKEN: 'solo-preview', IDEAS_REPOSITORY: 'local/preview', IDEAS_BRANCH: 'preview', SITE_ORIGIN: origin, COOKIE_SECRET: randomBytes(32).toString('hex') };
const localStorage = async (_url, options = {}) => {
  if (options.method !== 'PUT') return Response.json({ sha: String(version), encoding: 'base64', content: Buffer.from(JSON.stringify(state)).toString('base64') });
  const body = JSON.parse(options.body);
  if (body.sha !== String(version)) return Response.json({}, { status: 409 });
  state = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'));
  version++;
  return Response.json({});
};
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (url.pathname === '/api/ideas') {
      const request = new Request(url, { method: req.method, headers: req.headers,
        ...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}) });
      const response = await handleRequest(request, env, req.socket.remoteAddress, localStorage);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let file = resolve(output, '.' + decodeURIComponent(url.pathname));
    if (file !== output && !file.startsWith(output + sep)) { res.writeHead(403); res.end(); return; }
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    let content = readFileSync(file);
    if (extname(file) === '.html') content = content.toString().replace(/(<body[^>]*>)/, '$1<aside style="padding:8px;text-align:center;background:#fff4cc;color:#202020;font:14px sans-serif">Vista previa local · datos de ejemplo, se borran al reiniciar</aside>');
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(content);
  } catch {
    res.writeHead(404); res.end('No encontrado');
  }
});
server.listen(8771, '127.0.0.1', () => console.log(`Vista previa: ${origin}/ideas/\nLos cambios solo se guardan en memoria. Ctrl+C para cerrar.`));
function stop() { server.close(); rmSync(output, { recursive: true, force: true }); process.exit(0); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
