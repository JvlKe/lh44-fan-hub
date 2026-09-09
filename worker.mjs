import { handleApi } from './lib/feeds.mjs';
import html from './index.html?raw';
import css from './style.css?raw';
import script from './script.js?raw';
import shared from './shared.js?raw';
import icon from './favicon.svg?raw';
const assets = new Map([['/', [html,'text/html']], ['/index.html', [html,'text/html']], ['/style.css', [css,'text/css']], ['/script.js', [script,'text/javascript']], ['/shared.js', [shared,'text/javascript']], ['/favicon.svg', [icon,'image/svg+xml']]]);
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method !== 'GET') return handleApi(request);
      // Cache only the two known endpoints, with queries removed, to bound cache keys.
      if (!['/api/updates','/api/schedule'].includes(url.pathname)) return handleApi(request);
      const key = new Request(`${url.origin}${url.pathname}`);
      const cache = globalThis.caches?.default;
      const cached = cache ? await cache.match(key) : null;
      if (cached) return cached;
      const response = await handleApi(request);
      if (cache && response.ok) ctx.waitUntil(cache.put(key, response.clone()));
      return response;
    }
    if (!['GET','HEAD'].includes(request.method)) return new Response('Method not allowed', {status:405});
    const asset = assets.get(url.pathname);
    if (!asset) return new Response('Not found', {status:404});
    return new Response(request.method === 'HEAD' ? null : asset[0], { headers: { 'Content-Type': `${asset[1]}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' } });
  }
};
