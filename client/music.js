import { file } from './files.js';
import { audio } from './sfx.js';

/** Length of one loop in seconds, from client/music/compose.py. */
const LOOPS = { lounge: 85.9701, business: 78.3673, stroll: 97.6271, groove: 108.6792, chalk: 96, caper: 86.2921, slotcar: 88.6154 };
const PAD = 0.25; // the files start this much before the loop, and end this much after it
/** Which piece belongs to which game. */
export const TRACK = { menu: 'lounge', minigames: 'business', onebutton: 'caper', bombers: 'business', golf: 'stroll', bowling: 'groove', warlords: 'groove', billiards: 'chalk', mortars: 'caper', racing: 'slotcar', balance: 'lounge' };
export const LEVELS = ['Off', 'Soft', 'Normal', 'Loud'];
const GAIN = [0, 0.13, 0.28, 0.5];

const FADE_IN = 4; // seconds
const FADE_OUT = 0.8;

let wanted = null; // what should be playing
let playing = null; // { name, source, gain, from, to, at, sec }
let level = 2;
let loading = null;
let last = null; // the piece loaded most recently, kept for "play again"
let failed = 0;

/**
 * How loud a piece is at time t. This is calculated and never asked from the browser: older ones (many TVs) answer 1, full volume,
 * for a sound that has just been made, and then a fade starts there. Squared, because that is what sounds like an even fade.
 */
function volume(p, t) {
  const k = Math.max(0, Math.min(1, (t - p.at) / p.sec));
  return p.to > p.from ? p.from + (p.to - p.from) * k * k : p.to + (p.from - p.to) * (1 - k) * (1 - k);
}
function fade(p, to, sec, wait = 0) {
  const now = audio.ctx.currentTime;
  const from = p.at === undefined ? 0 : volume(p, now);
  Object.assign(p, { from, to, at: now + wait, sec });
  const g = p.gain.gain;
  g.cancelScheduledValues(0);
  g.setValueAtTime(from, now);
  if (wait) g.setValueAtTime(from, p.at);
  const steps = 20;
  for (let i = 1; i <= steps; i++) g.linearRampToValueAtTime(volume(p, p.at + (sec * i) / steps), p.at + (sec * i) / steps);
}
function stop(sec) {
  if (!playing) return;
  const p = playing;
  playing = null;
  fade(p, 0, sec);
  p.source.stop(audio.ctx.currentTime + sec + 0.05);
}

const decode = (data) => new Promise((done, no) => { audio.ctx.decodeAudioData(data, done, no)?.catch?.(no); }); // older browsers do not give a promise
async function fetchPiece(name) {
  const r = await fetch(file(`/client/music/${name}.mp3`));
  if (!r.ok) throw new Error(`${r.status} for ${name}.mp3`);
  return decode(await r.arrayBuffer());
}

async function update() {
  const { ctx } = audio;
  if (!audio.running) return; // until the first click or key press browsers stay silent; then this runs again
  const name = level ? wanted : null;
  if (playing?.name === name) {
    if (playing && playing.to !== GAIN[level]) fade(playing, GAIN[level], 0.5); // only when it really has to change: a fade that is busy stays busy
    return;
  }
  if (!name) return stop(0.6);
  if (loading === name) return;
  loading = name;
  try {
    if (last?.name !== name) last = { name, buffer: await fetchPiece(name) };
    failed = 0;
  } catch (err) {
    console.warn('No music', err);
    if (loading === name) loading = null;
    if (++failed < 6) setTimeout(update, failed * 1500); // a bad connection: try again a little later
    return;
  }
  loading = null;
  if ((level ? wanted : null) !== name || !audio.running) return update(); // changed while loading
  const wait = playing ? FADE_OUT * 0.7 : 0.1; // first the old piece goes
  stop(FADE_OUT);
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = last.buffer;
  source.loop = true;
  source.loopStart = PAD;
  source.loopEnd = PAD + LOOPS[name];
  playing = { name, source, gain };
  gain.gain.value = 0;
  fade(playing, GAIN[level], FADE_IN, wait); // silence is set before anything is connected
  source.connect(gain).connect(audio.out);
  source.start(ctx.currentTime + wait, PAD);
}
audio.onRunning.push(update);

/** game: a game id, 'menu', or null for silence. Games without a piece of their own keep the menu's. */
export function playMusic(game) {
  wanted = game ? TRACK[game] ?? TRACK.menu : null;
  failed = 0;
  update();
}
/** 0 (off) .. 3 (loud) */
export function musicLevel(v) {
  level = v;
  update();
}
export const nowPlaying = () => playing?.name ?? null;
