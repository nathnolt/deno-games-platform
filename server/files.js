// Serves the client files. Every file is asked for under an address with a version in it: /v/3f9a0c1b22/client/tv.js
//
// The version is a fingerprint of all public files together. Change one and every address changes, so no browser, TV or cache in between
// can show an old file: it has never seen the new address. As long as nothing changes, everything comes out of the cache at once.
// Only the pages themselves have a fixed address; those are never kept. They name the version, and because all other files refer to each
// other relative to themselves (`./dom.js`, `../../shared/x.js`, `new URL('./a.png', import.meta.url)`), the version follows by itself.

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
// Short addresses: people type these.
const PAGES = { '/': '/client/start.html', '/pc': '/client/index.html', '/tv': '/client/tv.html', '/play': '/client/play.html', '/check': '/client/check.html' };
const PUBLIC_DIRS = ['client', 'shared', 'games'];
const KEEP = 'public, max-age=31536000, immutable'; // a year, without asking again
const FRESH_FOR = 1000; // ms: the files are looked at again at most once a second

const hex = async (data) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
const text = (body, status) => new Response(body, { status, headers: { 'cache-control': 'no-store' } });

export class Files {
  /** The version as it was last seen. */
  version = null;
  #prints = new Map(); // path -> { stamp, print }
  #checked = -Infinity;
  #busy = null;

  /** root: URL of the project folder, ending in a slash */
  constructor(root) {
    this.root = root;
  }

  /** Looks whether files changed and gives the version. Only files with another size or date are read again. */
  current() {
    if (this.version && performance.now() - this.#checked < FRESH_FOR) return Promise.resolve(this.version);
    return (this.#busy ??= this.#look().finally(() => (this.#busy = null)));
  }

  async #look() {
    const seen = new Map();
    const walk = async (dir) => {
      const jobs = [];
      for await (const e of Deno.readDir(new URL(dir, this.root))) {
        if (e.name.startsWith('.') || e.name === 'server.js') continue; // never sent, so of no influence
        if (e.isDirectory) jobs.push(walk(`${dir}${e.name}/`));
        else jobs.push(this.#print(`${dir}${e.name}`).then((p) => p && seen.set(`${dir}${e.name}`, p)));
      }
      await Promise.all(jobs);
    };
    await Promise.all(PUBLIC_DIRS.map((d) => walk(`${d}/`)));
    this.#prints = seen;
    const list = [...seen].map(([path, p]) => `${path} ${p.print}`).sort().join('\n');
    this.version = (await hex(new TextEncoder().encode(list))).slice(0, 10);
    this.#checked = performance.now();
    return this.version;
  }

  async #print(path) {
    try {
      const url = new URL(path.split('/').map(encodeURIComponent).join('/'), this.root);
      const s = await Deno.stat(url);
      const stamp = `${s.size} ${s.mtime?.getTime()}`;
      const old = this.#prints.get(path);
      return old?.stamp === stamp ? old : { stamp, print: await hex(await Deno.readFile(url)) };
    } catch {
      return null; // just removed
    }
  }

  async serve(pathname) {
    try {
      pathname = decodeURIComponent(pathname);
    } catch {
      return text('Bad request', 400);
    }
    const asked = /^\/v\/([^/]+)(\/.*)$/.exec(pathname);
    pathname = asked ? asked[2] : PAGES[pathname] ?? pathname;
    const allowed = PUBLIC_DIRS.some((d) => pathname.startsWith(`/${d}/`)) && !pathname.includes('..') && !pathname.includes('\\') && !pathname.endsWith('/server.js');
    if (!allowed) return text('Not found', 404);
    try {
      let data = await Deno.readFile(new URL(`.${pathname.split('/').map(encodeURIComponent).join('/')}`, this.root));
      const ext = pathname.slice(pathname.lastIndexOf('.'));
      const version = await this.current();
      if (ext === '.html') data = new TextDecoder().decode(data).replace(/(["'])\/(client|shared|games)\//g, `$1/v/${version}/$2/`);
      // An address with an older version still gets the file (somebody is in the middle of a game), but nobody may keep it under that name.
      const cache = ext === '.html' ? 'no-store' : asked?.[1] === version ? KEEP : 'no-cache';
      return new Response(data, { headers: { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': cache } });
    } catch {
      return text('Not found', 404);
    }
  }
}
