// Cloudflare Pages y Netlify comparten validación, almacenamiento y límites.
import { handleRequest } from '../../netlify/functions/ideas.mjs';

export function onRequest({ request, env }) {
  return handleRequest(request, env, request.headers.get('CF-Connecting-IP'));
}
