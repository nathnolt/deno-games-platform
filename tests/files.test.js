// Versions of files: a changed file always gets a new address. Run with: deno run --allow-read --allow-write --allow-env tests/files.test.js
import { Files } from '../server/files.js';

const ok = (c, m) => { if (!c) throw new Error(`FAILED: ${m}`); console.log(`ok  - ${m}`); };
const project = new URL('../', import.meta.url);
const get = async (files, path) => { const r = await files.serve(path); return { status: r.status, cache: r.headers.get('cache-control'), body: await r.text() }; };

// ── this project: nothing may be loaded without a version ──
const files = new Files(project);
const v = await files.current();
ok(/^[0-9a-f]{10}$/.test(v), `version ${v}`);
const todo = [];
for (const page of ['/', '/pc', '/tv', '/play', '/check']) {
  const r = await get(files, page);
  if (r.status !== 200 || r.cache !== 'no-store') throw new Error(`FAILED: ${page}: ${r.status} ${r.cache}`);
  const loose = r.body.match(/["'(]\/(client|games|shared)\/[^"')]*/g);
  if (loose) throw new Error(`FAILED: ${page} loads ${loose[0]} without a version`);
  todo.push(...[...r.body.matchAll(/["'](\/v\/[^"']+)["']/g)].map((m) => m[1]));
}
ok(todo.every((a) => a.startsWith(`/v/${v}/`)), 'pages are never kept, and name every file with its version');
const done = new Set();
const missing = [];
while (todo.length) { // follow everything from there
  const at = todo.pop();
  if (done.has(at)) continue;
  done.add(at);
  const r = await get(files, at);
  if (r.status !== 200) { missing.push(at); continue; }
  if (!r.cache.includes('immutable')) throw new Error(`FAILED: ${at} is not kept`);
  if (!/\.(js|css)$/.test(at)) continue;
  const code = r.body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const add = (rel) => todo.push(new URL(rel, `http://x${at}`).pathname);
  for (const m of code.matchAll(/(?:from\s*|import\s*\(?\s*)['"](\.[^'"]+)['"]/g)) add(m[1]);
  for (const m of code.matchAll(/new URL\(['"](\.[^'"$]+\.\w+)['"], import\.meta\.url\)/g)) add(m[1]);
  for (const m of code.matchAll(/\b(?:file|load)\(['"](\/[^'"]+)['"]\)/g)) todo.push(`/v/${v}${m[1]}`);
  if (at.endsWith('.css')) for (const m of code.matchAll(/url\(['"]?(?!data:|#|https?:)([^)'"]+)/g)) add(m[1]);
  const loose = /(?:from\s*|import\(\s*|fetch\(\s*|src: |href: |url\()['"`]?\/(client|games|shared)\/[^'"`)]*/.exec(code);
  if (loose) throw new Error(`FAILED: ${at} loads something without a version: ${loose[0]}`);
}
ok(done.size > 60 && [...done].every((a) => a.startsWith(`/v/${v}/`)), `${done.size} files followed from the pages, all with the version`);
ok(!missing.length, `and all of them exist ${missing.join(' ')}`);

const old = await get(files, '/v/0123456789/client/tv.js');
ok(old.status === 200 && old.cache === 'no-cache', 'an address with an old version still works, but is not kept');
ok((await get(files, '/client/tv.js')).cache === 'no-cache', 'so does one without a version');
for (const bad of [`/v/${v}/games/golf/server.js`, `/v/${v}/server/main.js`, `/v/${v}/client/../deno.json`, `/v/${v}/client/%2e%2e/deno.json`, '/deno.json', '/v/', `/v/${v}/`, '/client/nothing.js', '/%']) {
  const r = await get(files, bad);
  if (r.status < 400 || r.cache !== 'no-store') throw new Error(`FAILED: ${bad}: ${r.status} ${r.cache}`);
}
ok(true, 'private files stay private, also with a version');

// ── a change ──
const dir = await Deno.makeTempDir();
try {
  for (const d of ['client', 'games/a', 'shared']) await Deno.mkdir(`${dir}/${d}`, { recursive: true });
  await Deno.writeTextFile(`${dir}/client/a.js`, 'one');
  await Deno.writeTextFile(`${dir}/games/a/server.js`, 'x');
  const open = () => new Files(new URL(`file://${dir}/`));
  const f = open();
  const first = await f.current();
  ok((await open().current()) === first, 'the same files give the same version, also after a restart');
  await Deno.writeTextFile(`${dir}/games/a/server.js`, 'y');
  ok((await open().current()) === first, 'a change on the server only makes nobody load anything again');
  await Deno.writeTextFile(`${dir}/client/a.js`, 'two');
  await Deno.utime(`${dir}/client/a.js`, new Date(), new Date(Date.now() + 5000));
  await new Promise((r) => setTimeout(r, 1100));
  const second = await f.current();
  ok(second !== first, 'a changed file: a new version, without a restart');
  ok((await get(f, `/v/${second}/client/a.js`)).body === 'two' && (await get(f, `/v/${first}/client/a.js`)).cache === 'no-cache', 'the new address has the new file');
} finally {
  await Deno.remove(dir, { recursive: true });
}
console.log('files tests passed');
