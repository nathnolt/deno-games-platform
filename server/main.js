// One Deno process: serves the client files AND the WebSocket endpoint on the same port.
// Deno has WebSocket servers built in (Deno.upgradeWebSocket), so no `ws` package is needed.
import { Platform } from './platform.js';
import { games } from './games.js';

// The last safety net. Errors are handled where they happen; one that slips through is written down, and everybody plays on.
for (const kind of ['error', 'unhandledrejection']) {
  globalThis.addEventListener(kind, (e) => {
    e.preventDefault();
    console.error(`Unexpected ${kind}:`, e.error ?? e.reason);
  });
}

const platform = new Platform(games);
const port = Number(Deno.env.get('PORT') ?? 9001);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wav': 'audio/wav', // sound effects: put files in games/<id>/sounds/
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
};
// Short addresses for TV mode: people type these.
const PAGES = { '/': '/client/start.html', '/pc': '/client/index.html', '/tv': '/client/tv.html', '/play': '/client/play.html' };
const PUBLIC_DIRS = ['/client/', '/shared/', '/games/'];

async function serveStatic(pathname) {
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return new Response('Bad request', { status: 400 });
  }
  pathname = PAGES[pathname] ?? pathname;
  const allowed =
    PUBLIC_DIRS.some((d) => pathname.startsWith(d)) && !pathname.includes('..') && !pathname.endsWith('/server.js');
  if (!allowed) return new Response('Not found', { status: 404 });
  try {
    const data = await Deno.readFile(new URL(`..${pathname}`, import.meta.url));
    const ext = pathname.slice(pathname.lastIndexOf('.'));
    return new Response(data, {
      headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

/**
 * When the TV page is opened as http://localhost, a QR code with "localhost" in it is useless to a phone.
 * This gives the page this computer's address on the home network instead.
 */
function lanAddress() {
  try {
    const v4 = Deno.networkInterfaces().filter((i) => i.family === 'IPv4' && !i.address.startsWith('127.') && !i.address.startsWith('169.254.'));
    const home = v4.find((i) => i.address.startsWith('192.168.')) ?? v4.find((i) => i.address.startsWith('10.')) ?? v4[0];
    return home?.address ?? null;
  } catch {
    return null; // no --allow-sys permission, or a host that does not support it
  }
}

Deno.serve(
  { port, onListen: ({ port }) => console.log(`Games platform on http://localhost:${port}  (games: ${[...games.keys()].join(', ')})`) },
  (req) => {
    const url = new URL(req.url);
    if (url.pathname === '/ws' && req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
      const { socket, response } = Deno.upgradeWebSocket(req, { idleTimeout: 30 });
      platform.connect(socket);
      return response;
    }
    if (url.pathname === '/lan.json' && ['localhost', '127.0.0.1'].includes(url.hostname)) return Response.json({ address: lanAddress() });
    return serveStatic(url.pathname);
  },
);
