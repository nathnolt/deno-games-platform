// TV remotes. Every brand sends its own codes, and the Back button of many TVs does not send a key at all: it goes back in the browser's
// history. Here all of that becomes: left, right, up, down, ok, back, music, full. A keyboard gives the same. Try a TV out at /check.
const NAMES = {
  left: ['ArrowLeft', 'Left', 37, 205, 29460], // the last ones: Xbox, old Samsung
  up: ['ArrowUp', 'Up', 38, 203, 29461],
  right: ['ArrowRight', 'Right', 39, 206, 29462],
  down: ['ArrowDown', 'Down', 40, 204, 29463],
  ok: ['Enter', 'Select', 'OK', 'Accept', ' ', 13, 195, 29443, 'MediaPlayPause', 'MediaPlay', 179, 415, 10252],
  back: ['Escape', 'Backspace', 'BrowserBack', 'GoBack', 'Back', 'XF86Back', 27, 8, 166, 196, 461, 10009, 88880024 /* LG, Samsung, some boxes */, 'MediaStop', 413],
  music: ['m', 'M', 'ColorF3Blue', 406],
  full: ['f', 'F', 'ColorF2Yellow', 405],
};
const MAP = new Map(Object.entries(NAMES).flatMap(([k, list]) => list.map((x) => [x, k])));
const ANDROID = { 19: 'up', 20: 'down', 21: 'left', 22: 'right', 23: 'ok', 4: 'back' }; // only when there is no name: on a keyboard these are other keys

/** Which button is this? null: none that we use. */
export function keyOf(e) {
  const nameless = !e.key || e.key === 'Unidentified';
  return MAP.get(e.key) ?? (nameless || e.key.length > 1 ? MAP.get(e.keyCode) : null) ?? (nameless ? ANDROID[e.keyCode] : null) ?? null;
}

/**
 * onKey(k, event, how) for every press; event is null when Back came through the history. Give false back for a key that is not yours.
 * k is null for an unknown key.
 */
export function onRemote(onKey) {
  let backAt = -1e9; // a Back key was pressed: some browsers go back in the history as well, and that is the same press
  // One extra step in the history, so that going back stays on this page. A browser only counts it after somebody pressed something here.
  const stay = () => { if (!history.state?.stay) history.pushState({ ...history.state, stay: true }, ''); };
  if (navigator.userActivation?.hasBeenActive) stay();
  window.addEventListener('pointerup', stay);
  window.addEventListener('keydown', (e) => {
    stay();
    const k = keyOf(e);
    if (onKey(k, e) === false || !k) return;
    e.preventDefault();
    if (k === 'back') backAt = performance.now();
  });
  const path = location.pathname;
  window.addEventListener('popstate', () => {
    if (location.pathname !== path || history.state?.stay) return;
    stay();
    const same = performance.now() - backAt < 3000; // a slow TV takes its time
    backAt = -1e9; // one key press stands for one step
    if (!same) onKey('back', null);
  });
}
