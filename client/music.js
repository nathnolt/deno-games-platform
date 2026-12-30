import { audio } from './sfx.js';

/** Length of one loop in seconds, from client/music/compose.py. */
const LOOPS = { lounge: 85.9701, business: 78.3673, stroll: 97.6271, groove: 108.6792, chalk: 96, caper: 86.2921, slotcar: 88.6154 };
const PAD = 0.25; // the files start this much before the loop, and end this much after it
/** Which piece belongs to which game. */
export const TRACK = { menu: 'lounge', minigames: 'business', onebutton: 'caper', bombers: 'business', golf: 'stroll', bowling: 'groove', warlords: 'groove', billiards: 'chalk', mortars: 'caper', racing: 'slotcar', balance: 'lounge' };
export const LEVELS = ['Off', 'Soft', 'Normal', 'Loud'];
const GAIN = [0, 0.13, 0.28, 0.5];

let wanted = null; // what should be playing
let playing = null; // { name, source, gain }
let level = 2;
let loading = null;
let last = null; // the piece loaded most recently, kept for "play again"

function fade(p, to, sec) {
  const g = p.gain.gain;
  const t = audio.ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(to, t + sec);
}
function stop(sec) {
  if (!playing) return;
  const p = playing;
  playing = null;
  fade(p, 0, sec);
  p.source.stop(audio.ctx.currentTime + sec + 0.05);
}

async function update() {
  const { ctx } = audio;
  if (!ctx || ctx.state !== 'running') return; // until the first click or key press browsers stay silent; then this runs again
  const name = level ? wanted : null;
  if (playing?.name === name) return void (playing && fade(playing, GAIN[level], 0.3));
  if (!name) return stop(0.6);
  if (loading === name) return;
  loading = name;
  try {
    if (last?.name !== name) last = { name, buffer: await ctx.decodeAudioData(await (await fetch(`/client/music/${name}.mp3`)).arrayBuffer()) };
  } catch (err) {
    console.warn('No music', err);
    return void (loading = null);
  }
  loading = null;
  if ((level ? wanted : null) !== name) return update(); // changed while loading
  stop(0.8);
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = last.buffer;
  source.loop = true;
  source.loopStart = PAD;
  source.loopEnd = PAD + LOOPS[name];
  gain.gain.value = 0;
  source.connect(gain).connect(ctx.destination);
  source.start(0, PAD);
  playing = { name, source, gain };
  fade(playing, GAIN[level], 0.8);
}
audio.onRunning.push(update);

/** game: a game id, 'menu', or null for silence. Games without a piece of their own keep the menu's. */
export function playMusic(game) {
  wanted = game ? TRACK[game] ?? TRACK.menu : null;
  update();
}
/** 0 (off) .. 3 (loud) */
export function musicLevel(v) {
  level = v;
  update();
}
export const nowPlaying = () => playing?.name ?? null;
