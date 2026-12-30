// One Deno process: serves the client files AND the WebSocket endpoint on the same port.
// Deno has WebSocket servers built in (Deno.upgradeWebSocket), so no `ws` package is needed.
import { Files } from './files.js';
import { Platform } from './platform.js';
import { games } from './games.js';

// The last safety net. Errors are handled where they happen; one that slips through is written down, and everybody plays on.
for (const kind of ['error', 'unhandledrejection']) {
  globalThis.addEventListener(kind, (e) => {
    e.preventDefault();
    console.error(`Unexpected ${kind}:`, e.error ?? e.reason);
  });
}

const files = new Files(new URL('../', import.meta.url));
await files.current();
const platform = new Platform(games, { version: () => files.version });
const port = Number(Deno.env.get('PORT') ?? 9001);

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
    return files.serve(url.pathname);
  },
);
