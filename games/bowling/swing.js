// Turns the movement of a phone into a throw. No browser needed: tests/swing.test.js swings a pretend arm.
//
// It does not matter how the phone is held (screen up, screen down, sideways), only that it points to the TV when the thumb goes down:
//   - tilt to one side: your place on the lane, and later the curve
//   - turning left and right: the direction. It is taken while the arm is calm; a crooked swing only changes it a little
//   - the swing: how fast the arm turns forwards and up

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DEG = Math.PI / 180;
export const SWING = {
  lean: 32 * DEG, //    this much tilt is the edge of the lane
  curve: 24 * DEG, //   and this much is a full curve
  aim: 32 * DEG, //     turning this far is the most sideways direction
  crooked: 0.13, //     how much of a crooked swing counts
  calm: 75 * DEG, //    per second: slower than this is still aiming
  weak: 130 * DEG, //   per second: slower than this is not a throw
  strong: 680 * DEG, // per second: full power
  late: 0.4, //         seconds after the fastest moment in which letting go still counts
};
const soft = (v, dead) => Math.sign(v) * Math.max(0, Math.abs(v) - dead) / (1 - dead);

export class Swing {
  lean = 0; //    tilt to the right, radians
  yaw = 0; //     turned to the left since the thumb went down
  speed = 0; //   of the arm, forwards is positive
  arm = 0; //     how far it has turned since the thumb went down: negative is backwards
  held = false;
  still = 0; //   yaw while the arm was calm
  #m = null;
  #t = 0;
  #front = [0, 1]; // where the TV is, seen from above
  #known = false;
  #peak = null; // { v, t, yaw }
  #ready = null; // when a finished swing may go by itself

  /** A new position of the phone (turnOf in client/motion.js) at time t in seconds. */
  move(m, t) {
    const dt = t - this.#t;
    const old = this.#m;
    if (old && dt < 0.004) return; // two at the same moment
    this.#m = m;
    this.#t = t;
    const lean = Math.asin(clamp(-m[6], -1, 1));
    if (!old || dt > 0.25) { this.lean = lean; this.speed = 0; this.#look(m); return; }
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt / 0.07));
    // What turned between then and now: a small turn, as a vector in the world
    const d = (r, c) => m[r * 3] * old[c * 3] + m[r * 3 + 1] * old[c * 3 + 1] + m[r * 3 + 2] * old[c * 3 + 2];
    let w = [d(2, 1) - d(1, 2), d(0, 2) - d(2, 0), d(1, 0) - d(0, 1)];
    const s = Math.hypot(...w) / 2;
    const angle = Math.atan2(s, (d(0, 0) + d(1, 1) + d(2, 2) - 1) / 2);
    w = w.map((v) => (s > 1e-6 ? (v / 2 / s) * angle : 0));
    // around the upright: turning left. The front turns along, so somebody may also turn with their whole body
    this.yaw += w[2];
    const [c, n] = [Math.cos(w[2]), Math.sin(w[2])];
    this.#front = [this.#front[0] * c - this.#front[1] * n, this.#front[0] * n + this.#front[1] * c];
    if (!this.held) this.#look(m);
    if (this.held && !this.#known) { // it hung straight down and never pointed anywhere: then the first real movement is the arm going back
      const h = Math.hypot(w[0], w[1]);
      if (h / dt > SWING.calm) { this.#front = [w[1] / h, -w[0] / h]; this.#known = true; }
    }
    // around the line from left to right: the arm swings
    const turn = w[0] * this.#front[1] - w[1] * this.#front[0];
    this.arm += turn;
    this.speed += (turn / dt - this.speed) * (1 - Math.exp(-dt / 0.03));
    if (!this.held) return;
    const v = this.speed;
    if (Math.abs(v) < SWING.calm && !this.#peak && Math.abs(this.arm) < 0.6) this.still += (this.yaw - this.still) * (1 - Math.exp(-dt / 0.12));
    if (v < -SWING.weak * 0.6) { this.#peak = null; this.#ready = null; } // backwards again: the next one counts
    if (v > SWING.weak && v > (this.#peak?.v ?? 0)) this.#peak = { v, t, yaw: this.yaw };
    if (this.#peak && this.#peak.v > SWING.weak * 1.6 && v < this.#peak.v * 0.25) this.#ready ??= t;
  }

  /** The way the phone points, seen from above. Only when it points somewhere: not straight up or down. */
  #look(m) {
    const n = Math.hypot(m[1], m[4]);
    if (n > 0.25) { this.#front = [m[1] / n, m[4] / n]; this.#known = true; }
  }

  /** -1..1: where on the lane this tilt is. */
  get place() { return clamp(soft(clamp(this.lean / SWING.lean, -1, 1), 0.1), -1, 1); }
  /** -1..1: the direction, to the right is positive. */
  get aim() { return clamp((-this.still - (this.#peak ? (this.#peak.yaw - this.still) * SWING.crooked : 0)) / SWING.aim, -1, 1); }
  /** The arm swung forwards and stopped, with the thumb still down. Then it goes by itself, half a second later. */
  get forgot() { return this.held && this.#ready !== null && this.#t - this.#ready > 0.5; }

  /** The thumb goes down. */
  hold() {
    this.held = true;
    this.yaw = this.still = this.arm = 0;
    this.#peak = this.#ready = null;
  }

  /** The thumb comes up: { aim, power } or null when that was not a swing. */
  release() {
    if (!this.held) return null;
    const p = this.#peak;
    const ok = p && (this.forgot || this.#t - p.t < SWING.late || this.#ready !== null);
    const out = ok ? { aim: this.aim, power: clamp(0.12 + 0.88 * ((p.v - SWING.weak) / (SWING.strong - SWING.weak)) ** 0.85, 0.12, 1) } : null;
    this.drop();
    this.#from = this.lean;
    return out;
  }
  drop() { this.held = false; this.#peak = this.#ready = null; }

  #from = 0;
  /** -1..1 while the ball rolls: tilting the phone from how it was when you let go. */
  get curve() { return clamp(soft(clamp((this.lean - this.#from) / SWING.curve, -1, 1), 0.15), -1, 1); }
  /** From here on, curve is measured from how the phone is held now. */
  settle() { this.#from = this.lean; }
}
