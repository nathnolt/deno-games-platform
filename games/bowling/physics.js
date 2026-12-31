import { BALL_R, LANE_W, PINS, PIN_H, PIN_R } from './shared.js';

export const STEP = 1 / 240;
const BALL_M = 5;
const EDGE = LANE_W / 2;
const FALL_TIME = 0.42;

export const newPin = (i) => ({ i, x: PINS[i].x, z: PINS[i].z, vx: 0, vz: 0, fall: 0, dir: 0, gone: false });
export const newBall = () => ({ x: 0, z: 0.9, vx: 0, vz: 0, y: 0, gutter: 0, slip: 0 });
export function throwBall(b, angle, power) {
  const v = 13 + 13 * power;
  b.vx = Math.sin(angle) * v;
  b.vz = -Math.cos(angle) * v;
}

/** The point of a pin nearest to (x, z): its foot while it stands, anywhere along its body when it is falling over. */
function nearest(p, x, z) {
  if (!p.fall) return [p.x, p.z];
  const len = PIN_H * Math.sin((Math.min(1, p.fall) * Math.PI) / 2);
  const dx = Math.cos(p.dir) * len;
  const dz = Math.sin(p.dir) * len;
  const k = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / (len * len || 1)));
  return [p.x + dx * k, p.z + dz * k];
}
function knock(p, vx, vz) {
  p.vx += vx;
  p.vz += vz;
  if (!p.fall && Math.hypot(p.vx, p.vz) > 0.25) {
    p.fall = 0.001;
    p.dir = Math.atan2(p.vz, p.vx);
  }
}

/** One fixed step of a lane. ev(kind, strength) */
export function stepLane(ball, pins, peel, ev) {
  if (ball.vz < 0 || ball.gutter) {
    ball.vz *= 1 - 0.05 * STEP;
    ball.x += ball.vx * STEP;
    ball.z += ball.vz * STEP;
    if (peel && !ball.slip && !ball.gutter && Math.hypot(ball.x - peel.x, ball.z - peel.z) < BALL_R + 0.3) {
      ball.slip = 1;
      ball.vx += peel.push;
      ev?.('slip', 1);
    }
    if (!ball.gutter && Math.abs(ball.x) > EDGE) {
      ball.gutter = Math.sign(ball.x);
      ball.vx = 0;
      if (ball.z > -13.4) ev?.('gutter', 1); // rolling off the side behind the first pins is nothing special
    }
    if (ball.gutter) {
      ball.x += (ball.gutter * (EDGE + 0.32) - ball.x) * 14 * STEP;
      ball.y += (-0.34 - ball.y) * 14 * STEP;
    }
  }
  for (const p of pins) {
    if (p.gone) continue;
    if (p.fall) {
      p.fall = Math.min(1, p.fall + STEP / FALL_TIME);
      p.x += p.vx * STEP;
      p.z += p.vz * STEP;
      const v = Math.hypot(p.vx, p.vz);
      const k = v > 0 ? Math.max(0, v - 5 * STEP) / v : 0;
      p.vx *= k;
      p.vz *= k;
      if (Math.abs(p.x) > EDGE + 0.5) { p.x = Math.sign(p.x) * (EDGE + 0.5); p.vx *= -0.4; } // the side walls and the back of the pit
      if (p.z < -18.4) { p.z = -18.4; p.vz *= -0.2; }
    }
    if (!ball.gutter) {
      const [px, pz] = nearest(p, ball.x, ball.z);
      const dx = px - ball.x;
      const dz = pz - ball.z;
      const d = Math.hypot(dx, dz);
      if (d < BALL_R + PIN_R && d > 1e-6) {
        const nx = dx / d;
        const nz = dz / d;
        const vn = (p.vx - ball.vx) * nx + (p.vz - ball.vz) * nz;
        const push = BALL_R + PIN_R - d;
        p.x += nx * push;
        p.z += nz * push;
        if (vn < 0) {
          const j = (-(1 + 0.55) * vn) / (1 + 1 / BALL_M);
          if (!p.fall) ev?.('pin', Math.min(1, -vn / 14));
          knock(p, j * nx, j * nz);
          ball.vx -= (j / BALL_M) * nx;
          ball.vz -= (j / BALL_M) * nz;
        }
      }
    }
  }
  for (let i = 0; i < pins.length; i++) for (let k = i + 1; k < pins.length; k++) {
    const a = pins[i];
    const b = pins[k];
    if (a.gone || b.gone || (!a.fall && !b.fall)) continue;
    if (Math.abs(a.x - b.x) > 2.7 || Math.abs(a.z - b.z) > 2.7) continue;
    let ax;
    let az;
    let bx;
    let bz;
    if (!b.fall || (a.fall && a.fall < 1)) { [bx, bz] = [b.x, b.z]; [ax, az] = nearest(a, bx, bz); } else { [ax, az] = [a.x, a.z]; [bx, bz] = nearest(b, ax, az); }
    const dx = bx - ax;
    const dz = bz - az;
    const d = Math.hypot(dx, dz);
    if (d >= 2 * PIN_R || d < 1e-6) continue;
    const nx = dx / d;
    const nz = dz / d;
    // the tip of a falling pin moves faster than its foot
    const swing = (p) => (p.fall > 0 && p.fall < 1 ? (PIN_H / FALL_TIME) * 0.6 : 0);
    const vn = (b.vx + Math.cos(b.dir) * swing(b) - a.vx - Math.cos(a.dir) * swing(a)) * nx + (b.vz + Math.sin(b.dir) * swing(b) - a.vz - Math.sin(a.dir) * swing(a)) * nz;
    if (vn >= 0) continue;
    const j = (-(1 + 0.4) * vn) / 2;
    if (!a.fall || !b.fall) ev?.('pin', Math.min(1, -vn / 14));
    knock(a, -j * nx, -j * nz);
    knock(b, j * nx, j * nz);
  }
}

/** Everything has come to rest (or left). */
export const quiet = (ball, pins) => ball.z < -19 && pins.every((p) => p.gone || !p.fall || (p.fall >= 1 && Math.hypot(p.vx, p.vz) < 0.4));
