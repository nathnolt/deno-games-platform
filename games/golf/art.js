/** Pictures of the power-ups, for the TV and for the button on the phone. (x, y) = middle, s = about half the size. */
export function drawItem(g, id, x, y, s) {
  const path = (c, w, f) => { g.beginPath(); f(); if (w) { g.lineWidth = w; g.strokeStyle = c; g.stroke(); } else { g.fillStyle = c; g.fill(); } };
  const poly = (c, ...p) => path(c, 0, () => p.forEach(([a, b]) => g.lineTo(a, b)));
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.lineCap = g.lineJoin = 'round';
  if (id === 'magnet') {
    g.lineCap = 'butt';
    path('#e2392f', 0.42, () => { g.moveTo(-0.55, 0.35); g.lineTo(-0.55, -0.1); g.arc(0, -0.1, 0.55, Math.PI, 0); g.lineTo(0.55, 0.35); });
    path('#ffffff', 0.42, () => { g.moveTo(-0.55, 0.35); g.lineTo(-0.55, 0.75); g.moveTo(0.55, 0.35); g.lineTo(0.55, 0.75); });
  } else if (id === 'free') {
    path('#ffffff', 0, () => g.arc(0, 0, 0.8, 0, 7));
    for (const [a, b] of [[-0.3, -0.3], [0.1, -0.45], [0.4, -0.15], [-0.1, 0], [-0.45, 0.1], [0.25, 0.3], [-0.15, 0.42]]) path('#c3cfd6', 0, () => g.arc(a, b, 0.09, 0, 7));
    path('#3ecf6b', 0.24, () => { g.moveTo(-0.1, 0.55); g.lineTo(0.25, 0.9); g.lineTo(0.95, 0.1); });
  } else if (id === 'boom') {
    path('#ff8f2e', 0, () => { for (let i = 0; i < 20; i++) { const r = i % 2 ? 0.55 : 1; g.lineTo(Math.cos(i * 0.314) * r, Math.sin(i * 0.314) * r); } });
    path('#ffd23f', 0, () => { for (let i = 0; i < 20; i++) { const r = i % 2 ? 0.32 : 0.62; g.lineTo(Math.cos(i * 0.314 + 0.15) * r, Math.sin(i * 0.314 + 0.15) * r); } });
    path('#fff6e0', 0, () => g.arc(0, 0, 0.24, 0, 7));
  } else if (id === 'hop') {
    path('#5b6472', 0.17, () => [[-0.5, 0.9], [0.5, 0.72], [-0.5, 0.52], [0.5, 0.34], [-0.5, 0.14]].forEach(([a, b]) => g.lineTo(a, b)));
    path('#3d9bff', 0, () => g.arc(0, -0.42, 0.48, 0, 7));
    path('#ffffff90', 0, () => g.arc(-0.16, -0.58, 0.13, 0, 7));
  } else if (id === 'brake') {
    path('#e2392f', 0, () => { for (let i = 0; i < 8; i++) g.lineTo(Math.cos(i * 0.785 + 0.393) * 0.95, Math.sin(i * 0.785 + 0.393) * 0.95); });
    path('#ffffff', 0.3, () => { g.moveTo(-0.45, 0); g.lineTo(0.45, 0); });
  } else if (id === 'rocket') {
    g.rotate(0.7);
    poly('#ff8f2e', [-0.25, 0.55], [0, 1.15], [0.25, 0.55]);
    poly('#e2392f', [-0.32, 0], [-0.7, 0.62], [-0.3, 0.5]);
    poly('#e2392f', [0.32, 0], [0.7, 0.62], [0.3, 0.5]);
    path('#ffffff', 0, () => { g.moveTo(0, -1); g.quadraticCurveTo(0.62, -0.3, 0.3, 0.6); g.lineTo(-0.3, 0.6); g.quadraticCurveTo(-0.62, -0.3, 0, -1); });
    path('#3d9bff', 0, () => g.arc(0, -0.2, 0.2, 0, 7));
  }
  g.restore();
}
/** A club: the head shows how high it hits. */
export function clubPicture(loft, size = 144) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.scale(size / 24, size / 24);
  g.lineCap = 'round';
  g.strokeStyle = '#14201f'; g.lineWidth = 2; g.beginPath(); g.moveTo(16.5, 2); g.lineTo(10, 19); g.stroke();
  g.strokeStyle = '#ff5a4f'; g.lineWidth = 2.8; g.beginPath(); g.moveTo(16.5, 2); g.lineTo(14.8, 6.5); g.stroke();
  g.save(); g.translate(9, 20); g.rotate(-loft * 0.7); g.fillStyle = '#14201f'; g.beginPath(); g.roundRect(-5, -2, 7.5, 4, 1.6); g.fill(); g.restore();
  g.setLineDash([1.6, 1.6]); g.strokeStyle = '#fff'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(12, 21); g.quadraticCurveTo(17, 21 - loft * 24, 23, 21 - loft * 6); g.stroke();
  g.setLineDash([]); g.fillStyle = '#fff'; g.beginPath(); g.arc(6, 20.6, 0.1, 0, 7); g.fill();
  return c;
}
export const itemPicture = (id, size = 72) => { const c = document.createElement('canvas'); c.width = c.height = size; drawItem(c.getContext('2d'), id, size / 2, size / 2, size * 0.42); return c; };
