// /check: does this TV do everything the games need? Its remote, sound, 3D pictures, and the connection.
import { el } from './dom.js';
import { version } from './files.js';
import { nowPlaying, playMusic } from './music.js';
import { Connection } from './net.js';
import { onRemote } from './remote.js';
import { audio, play } from './sfx.js';

const root = document.getElementById('check');
if (HTMLScriptElement.supports?.('importmap')) {
  const pad = Object.fromEntries([['up', '▲'], ['left', '◀'], ['ok', 'OK'], ['right', '▶'], ['down', '▼'], ['back', 'Back']].map(([k, t]) => [k, el('span', { class: `rk ${k}` }, t)]));
  const LIST = [
    ['arrows', 'Arrow buttons', 'press all four'],
    ['ok', 'OK button', 'press it: you should hear a tune'],
    ['sound', 'Sound', 'starts with the first button you press'],
    ['music', 'Music', 'fades in after the tune'],
    ['back', 'Back button', 'press it once'],
    ['net', 'Connection', 'connecting'],
    ['draw', '3D pictures', 'measuring'],
  ];
  const rows = Object.fromEntries(LIST.map(([id, name, note]) => [id, { name, state: '', note }]));
  const list = el('ul', { class: 'res' });
  const verdict = el('p', { class: 'verdict' });
  const lastKey = el('p', { class: 'last' }, 'Last button: none yet');
  const remote = el('div', { class: 'rem' }, ...Object.values(pad));
  root.replaceChildren(el('div', {}, el('h1', {}, 'Check this TV'), el('p', {}, 'Press every button that lights up here on your remote.'), remote, lastKey), el('div', {}, list, verdict, el('a', { class: 'corner', href: '/' }, 'Back to the start')));

  const seen = new Set();
  let pointer = false;
  const set = (id, state, note) => { Object.assign(rows[id], { state, note }); draw(); };
  const draw = () => {
    list.replaceChildren(...Object.values(rows).map((r) => el('li', { class: r.state }, el('i', {}, { yes: '✓', no: '✕' }[r.state] ?? '…'), el('b', {}, r.name), el('span', {}, r.note))));
    const need = ['sound', 'music', 'net', 'draw'];
    const keys = ['arrows', 'ok', 'back'];
    const bad = [...need, ...keys].filter((id) => rows[id].state === 'no').map((id) => rows[id].name.toLowerCase());
    const rest = need.concat(pointer ? [] : keys).filter((id) => !rows[id].state);
    verdict.className = `verdict ${bad.length ? 'no' : rest.length ? '' : 'yes'}`;
    verdict.textContent = bad.length ? `Not good yet: ${bad.join(', ')}.`
      : rest.length ? `Still to do: ${rest.map((id) => rows[id].name.toLowerCase()).join(', ')}.`
      : `This TV can do everything${pointer && keys.some((id) => !rows[id].state) ? ', with the pointer of its remote' : ''}. Did you hear the music as well? Then you are ready to play. If not, turn up the TV.`;
  };
  draw();

  // the remote
  onRemote((k, e, more) => {
    lastKey.textContent = e ? `Last button: ${e.key || 'no name'}, code ${e.keyCode}${k ? '' : '. This one is not used'}` : 'Last button: Back, through the browser';
    if (!pad[k]) return k === null ? false : undefined;
    if (k === 'back' && seen.has('back') && !e?.repeat) { location.href = '/'; return; }
    seen.add(k);
    pad[k].classList.add('seen');
    pad[k].classList.remove('hit');
    void pad[k].offsetWidth; // starts the animation again
    pad[k].classList.add('hit');
    const left = ['up', 'down', 'left', 'right'].filter((a) => !seen.has(a));
    if (left.length < 4) set('arrows', left.length ? '' : 'yes', left.length ? `still to press: ${left.join(', ')}` : 'all four work');
    if (k === 'back') set('back', 'yes', `works${e ? '' : ' (through the browser)'}. Once more leaves this page`);
    if (k === 'ok') set('ok', 'yes', 'works');
    if (k === 'ok' && !e?.repeat) tune();
    else if (rows.sound.state !== 'yes') setTimeout(listen, 300);
  });
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !pointer && (e.movementX || e.movementY)) { pointer = true; lastKey.textContent = 'This remote moves a pointer. That works too: everything can be clicked.'; draw(); } });
  remote.addEventListener('click', () => { pointer = true; tune(); });

  // the sound: not only whether it is allowed, but whether something really comes out of the browser
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let busy = false;
  async function loudest(ms) {
    let top = 0;
    for (const end = performance.now() + ms; performance.now() < end; await wait(30)) top = Math.max(top, audio.level());
    return top;
  }
  async function listen() { if (audio.running && !rows.sound.state) set('sound', '', 'allowed, now press OK for the tune'); }
  async function tune() {
    if (busy) return;
    busy = true;
    for (let i = 0; i < 20 && !audio.running; i++) await wait(100);
    if (!audio.running) set('sound', 'no', 'this browser does not allow sound');
    else {
      audio.level();
      await wait(60);
      play('win');
      const heard = (await loudest(900)) > 0.004;
      set('sound', heard ? 'yes' : 'no', heard ? 'leaves the browser. Hear nothing? Then the TV is on mute' : 'allowed, but nothing comes out');
      playMusic('menu');
      for (let i = 0; i < 100 && !nowPlaying(); i++) await wait(100);
      const music = nowPlaying() && (await loudest(3500)) > 0.004;
      set('music', music ? 'yes' : 'no', music ? 'plays, and gets louder slowly' : 'the music file could not be played');
    }
    busy = false;
  }

  // the connection
  new Connection(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`, (m) => {
    if (m.t === 'welcome') set('net', 'yes', `connected${version ? `, version ${version}` : ''}`);
  }, (open) => { if (!open) set('net', 'no', 'no connection with the server'); });

  // the pictures
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) set('draw', 'no', 'this browser cannot draw in 3D (WebGL 2)');
  else {
    let n = 0;
    let t0 = 0;
    const tick = (t) => {
      t0 ||= t;
      n++;
      if (t - t0 < 2000) requestAnimationFrame(tick);
      else { const fps = Math.round(((n - 1) * 1000) / (t - t0)); set('draw', 'yes', `${fps} pictures a second${fps < 25 ? '. That is slow; the games draw less detail by themselves' : ''}`); }
    };
    requestAnimationFrame(tick);
  }
}
