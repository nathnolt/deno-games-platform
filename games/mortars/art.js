/** Pictures of the weapons, for the TV (in the game and in the bar) and for the buttons on the phone. (x, y) = middle, s = about half the size, y down. */
export function drawWeapon(g, id, x, y, s, t = 0) {
  const dot = (a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); };
  const oval = (a, b, rx, ry, c, rot = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(a, b, rx, ry, rot, 0, 7); g.fill(); };
  const line = (c, w, ...p) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b))); g.stroke(); };
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  switch (id) {
    case 'coconut':
      dot(0, 0, 0.85, '#6d4427');
      dot(-0.25, -0.3, 0.3, '#86583a');
      dot(0.26, -0.28, 0.12, '#3a2212'); dot(-0.16, -0.34, 0.12, '#3a2212'); dot(0.08, 0.04, 0.12, '#3a2212');
      break;
    case 'pineapple':
      for (const a of [-0.55, 0, 0.55]) oval(Math.sin(a) * 0.62, -0.85, 0.16, 0.45, '#4fae45', a);
      oval(0, 0.18, 0.62, 0.8, '#f5b32f');
      line('#c67f14', 0.08, [-0.45, -0.2], [0.35, 0.75]); line('#c67f14', 0.08, [-0.55, 0.2], [0.05, 0.92]); line('#c67f14', 0.08, [0.45, -0.2], [-0.35, 0.75]); line('#c67f14', 0.08, [0.55, 0.2], [-0.05, 0.92]);
      break;
    case 'bananas':
      g.strokeStyle = '#ffd23f'; g.lineCap = 'round'; g.lineWidth = 0.34;
      for (const a of [-0.38, 0, 0.38]) { g.beginPath(); g.arc(a, -0.75, 0.95, 0.75 - a * 0.7, 2.25 - a * 0.7); g.stroke(); }
      dot(-0.1, -0.35, 0.15, '#7a5a1c');
      break;
    case 'nuts':
      line('#8a5a34', 0.42, [-0.85, 0.35], [-0.2, 0.02]);
      line('#5b6472', 0.36, [-0.2, 0], [0.95, 0]);
      line('#7d8797', 0.12, [-0.1, -0.1], [0.9, -0.1]);
      dot(0.95, 0, 0.24, '#3a4250'); dot(0.15, -0.38, 0.27, '#b5793f'); dot(0.15, -0.5, 0.14, '#7a4a26');
      break;
    case 'club':
      line('#7a4a26', 0.24, [-1, 0.5], [-0.25, 0.15]);
      line('#a9764a', 0.55, [-0.2, 0.1], [0.75, -0.35]);
      for (const [a, b] of [[0.05, -0.32], [0.5, -0.55], [0.35, 0.25], [0.8, 0.02]]) dot(a, b, 0.11, '#f2e2c4');
      break;
    case 'melon':
      dot(0, 0, 0.9, '#2f8f4a');
      g.save(); g.beginPath(); g.arc(0, 0, 0.9, 0, 7); g.clip();
      for (const a of [-0.6, 0, 0.6]) { g.strokeStyle = '#17602c'; g.lineWidth = 0.2; g.beginPath(); g.ellipse(a * 0.5, 0, Math.abs(a) * 0.9 + 0.02, 0.95, 0, 0, 7); g.stroke(); }
      g.restore();
      oval(-0.32, -0.42, 0.24, 0.13, '#ffffff66', -0.6);
      break;
    case 'bees':
      for (let i = 0; i < 4; i++) {
        const a = Math.cos(t * 11 + i * 1.7) * 0.42 + (i % 2 ? 0.38 : -0.38);
        const b = Math.sin(t * 9 + i * 2.1) * 0.3 + (i < 2 ? -0.35 : 0.38);
        oval(a, b - 0.24, 0.26, 0.15, '#ffffffc0', 0.5);
        oval(a, b, 0.33, 0.23, '#ffc93c');
        line('#2b1a14', 0.1, [a - 0.05, b - 0.18], [a - 0.05, b + 0.18]); line('#2b1a14', 0.1, [a + 0.13, b - 0.15], [a + 0.13, b + 0.15]);
      }
      break;
    case 'durian':
      g.fillStyle = '#9aa63a';
      g.beginPath();
      for (let i = 0; i < 26; i++) { const r = i % 2 ? 0.72 : 1; g.lineTo(Math.cos((i / 26) * 6.283) * r, Math.sin((i / 26) * 6.283) * r * 0.92 + 0.08); }
      g.fill();
      oval(0, 0.08, 0.6, 0.55, '#b7c24d');
      line('#6d4427', 0.18, [0, -0.7], [0.1, -1.1]);
      dot(0.12, -1.12, 0.14 + Math.abs(Math.sin(t * 14)) * 0.09, '#ff5a1f');
      break;
    case 'parrots':
      oval(-0.05, 0.15, 0.55, 0.72, '#ff5a4f', 0.35);
      dot(0.28, -0.48, 0.42, '#ff5a4f'); dot(0.38, -0.54, 0.17, '#fff6e0'); dot(0.42, -0.54, 0.08, '#14201f');
      g.fillStyle = '#ff9f2e'; g.beginPath(); g.moveTo(0.62, -0.62); g.lineTo(1.02, -0.32); g.lineTo(0.62, -0.24); g.fill();
      oval(-0.22, 0.2, 0.26, 0.55, '#3d9bff', 0.4); line('#ffc93c', 0.2, [-0.35, 0.75], [-0.6, 1.05]);
      break;
    case 'mole':
      oval(0, 0.12, 0.88, 0.62, '#5d4a4a');
      dot(0.82, 0.1, 0.17, '#ff9ea6'); dot(0.45, -0.12, 0.07, '#ffffff');
      for (const b of [0.4, 0.58]) line('#ffd9c9', 0.12, [0.2, b], [0.75, b + 0.1]);
      oval(-0.05, -0.5, 0.5, 0.2, '#ffc93c'); dot(0.4, -0.5, 0.13, '#fff6c0');
      break;
    case 'hat':
      g.fillStyle = '#e2392f'; g.beginPath(); g.arc(0, 0.5, 0.72, Math.PI, 0); g.fill();
      g.fillStyle = '#3d9bff'; g.beginPath(); g.moveTo(-0.25, 0.5); g.quadraticCurveTo(0, -0.75, 0.25, 0.5); g.fill();
      oval(0.35, 0.52, 0.75, 0.13, '#b32b23'); line('#ffd23f', 0.12, [0, -0.2], [0, -0.55]);
      oval(-0.45, -0.6, 0.48, 0.13, '#ffd23f', 0.12); oval(0.45, -0.6, 0.48, 0.13, '#ffd23f', -0.12);
      break;
    case 'mango':
      oval(0, 0.1, 0.75, 0.88, '#ff9f2e', 0.5); oval(-0.25, -0.1, 0.35, 0.5, '#ff6a4a', 0.5);
      oval(0.35, -0.85, 0.36, 0.15, '#4fae45', -0.4);
      for (const [a, b, r] of [[0.95, -0.45, 0.16], [-0.95, 0.5, 0.13], [0.8, 0.75, 0.11]]) { g.fillStyle = '#fff6c0'; g.beginPath(); for (let i = 0; i < 8; i++) { const k = i % 2 ? r * 0.35 : r * 1.6; g.lineTo(a + Math.cos(i * 0.785) * k, b + Math.sin(i * 0.785) * k); } g.fill(); }
      break;
  }
  g.restore();
}
