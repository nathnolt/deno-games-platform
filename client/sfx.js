/** Small synthesized sounds shared by the party games. play(name, strength 0..1). Browsers stay silent until the first click or key. */
let ctx = null;
let master = null; // everything that can be heard goes through here
let out = null; // the sound effects
let noiseBuf = null;
let meter = null;
/** Shared with music.js. onRunning: called when the browser allows sound, and again after an interruption. */
export const audio = {
  get ctx() { return ctx; },
  get out() { return master; },
  get running() { return ctx?.state === 'running'; },
  onRunning: [],
  onChange: [], // called when sound goes on or off
  /** How loud it is right now (0..1), measured in what leaves the browser. */
  level() {
    if (!ctx) return 0;
    if (!meter) { meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter); }
    const d = new Uint8Array(meter.fftSize);
    meter.getByteTimeDomainData(d);
    return Math.sqrt(d.reduce((a, v) => a + ((v - 128) / 128) ** 2, 0) / d.length);
  },
};
export function unlockAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    out = ctx.createDynamicsCompressor();
    const vol = ctx.createGain();
    vol.gain.value = 0.5;
    out.connect(vol).connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    ctx.onstatechange = changed;
  }
  if (ctx.state !== 'running') ctx.resume()?.then(changed, () => {});
  changed();
}
let was = false;
function changed() { // a TV also stops the sound by itself, for example when somebody switches to another input for a moment
  if (audio.running === was) return;
  was = audio.running;
  if (was) for (const f of audio.onRunning) f();
  for (const f of audio.onChange) f(was);
}
// Which of these a browser accepts as "somebody is here" differs: on touch screens it is letting go, on a remote the key.
for (const e of ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown', 'keyup']) window.addEventListener(e, () => { if (!audio.running) unlockAudio(); }, { passive: true, capture: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && !audio.running) unlockAudio(); });

function tone(type, from, to, len, vol, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len + 0.02);
}
function noise(filter, freq, len, vol, delay = 0, to = freq) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(f).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + len);
}
const SOUNDS = {
  hit: (v) => { tone('triangle', 420, 160, 0.09, 0.3 + v * 0.4); noise('bandpass', 1800, 0.04, 0.3 * v + 0.1); },
  wall: (v) => tone('sine', 240, 130, 0.09, 0.15 + v * 0.4),
  click: (v) => { tone('square', 1500, 900, 0.035, 0.05 + v * 0.18); tone('sine', 700, 500, 0.05, 0.1 + v * 0.3); },
  boing: () => tone('sine', 170, 620, 0.22, 0.45),
  pin: (v) => { noise('bandpass', 1300, 0.09, 0.25 + v * 0.4); tone('triangle', 900, 520, 0.08, 0.2 + v * 0.2); },
  splash: () => { noise('lowpass', 2400, 0.7, 0.5, 0, 300); tone('sine', 400, 90, 0.35, 0.25); },
  cup: () => [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.2, 0.35, i * 0.085)),
  win: () => [523, 523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.3, 0.35, i * 0.12)),
  turn: () => { tone('triangle', 587, 587, 0.13, 0.3); tone('triangle', 880, 880, 0.2, 0.3, 0.11); },
  tick: () => tone('square', 990, 990, 0.04, 0.08),
  move: () => tone('triangle', 520, 560, 0.06, 0.2),
  ok: () => { tone('triangle', 520, 780, 0.12, 0.3); },
  back: () => tone('triangle', 500, 300, 0.12, 0.25),
  join: () => [659, 988].forEach((f, i) => tone('triangle', f, f, 0.16, 0.3, i * 0.09)),
  jump: () => tone('sine', 300, 620, 0.13, 0.16),
  whip: (v) => noise('bandpass', 500, 0.16, 0.3 + v * 0.3, 0, 2200),
  out: () => tone('sawtooth', 480, 90, 0.45, 0.16),
  boom: () => { noise('lowpass', 900, 0.75, 1, 0, 60); tone('sine', 130, 35, 0.5, 0.8); },
  fire: () => { noise('lowpass', 1400, 0.2, 0.5, 0, 200); tone('sine', 260, 80, 0.18, 0.5); },
  crack: () => noise('highpass', 1600, 0.09, 0.14),
  alarm: () => { tone('square', 740, 740, 0.12, 0.12); tone('square', 740, 740, 0.12, 0.12, 0.18); },
  snore: () => noise('lowpass', 300, 0.8, 0.5, 0, 90),
};
const last = {};
export function play(name, v = 0.5) {
  if (!ctx || ctx.state !== 'running' || document.hidden) return;
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < 35) return; // no machine gun
  last[name] = now;
  SOUNDS[name]?.(v);
}
