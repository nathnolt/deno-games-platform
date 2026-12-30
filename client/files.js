// The loader: every file gets its address from here, with the version of this very file in it (/v/<version>/client/files.js).
// See server/files.js for how that works. Files next to each other can simply use './name.js' or new URL('./name', import.meta.url).
const root = new URL('../', import.meta.url).href;

/** The version this page runs, or null when it was loaded without one. */
export const version = /\/v\/([^/]+)\/$/.exec(root)?.[1] ?? null;
/** file('/games/golf/cover.webp') -> the address with the version in it */
export const file = (path) => root + path.replace(/^\//, '');
/** load('/games/golf/client.js') -> the module */
export const load = (path) => import(file(path));

// An address that no cache can know, for when the page itself turns out to be an old copy. It is only needed for a moment.
const here = new URL(location.href);
const tried = here.searchParams.get('v');
if (tried) {
  here.searchParams.delete('v');
  history.replaceState(history.state, '', here);
}
/** The server says which version it has. Another one than ours: load the page again, once. */
export function newest(v) {
  if (!v || !version || v === version || v === tried) return;
  const url = new URL(location.href);
  url.searchParams.set('v', v);
  location.replace(url);
}
