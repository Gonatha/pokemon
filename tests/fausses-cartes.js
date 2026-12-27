// Cartes dessinées au hasard (toujours les mêmes) et leur petit catalogue d'empreintes, au format exact de
// data/card-prints.bin : les tests de « Prix en direct » ne dépendent ni d'internet ni de vraies images.
"use strict";
const W = 24, H = 33, D = 64;
function hasard(graine) { let a = graine >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// Couleurs de la carte n, 24 × 33 cases [r, g, b], avec un bord uni comme une vraie carte
function carte(n) {
  const r = hasard(n * 7919 + 13), base = [r() * 200 + 30, r() * 200 + 30, r() * 200 + 30], c = [];
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) c.push(i < 1 || j < 1 || i > W - 2 || j > H - 2 ? [235, 215, 90] : base.map((b) => Math.max(0, Math.min(255, b + (r() - 0.5) * 230))));
  return c;
}
function empreinte(c) {
  const x = new Float64Array(W * H * 3), m = [0, 0, 0];
  c.forEach((p) => p.forEach((v, k) => { m[k] += v / c.length; }));
  let s = 0; c.forEach((p, i) => p.forEach((v, k) => { x[i * 3 + k] = v - m[k]; s += (v - m[k]) ** 2; }));
  s = Math.sqrt(s / x.length) + 6;
  return x.map((v) => v / s);
}
// ids : { "sv01-001": n° de dessin, … } (même dessin = réédition). Complété par des cartes de remplissage.
function catalogue(ids, remplissage = 300) {
  const all = Object.entries(ids);
  for (let k = 0; k < remplissage; k++) all.push([`zz-${k}`, 1000 + k]);
  const r = hasard(42), proj = new Int8Array(W * H * 3 * D), f = [];
  for (let i = 0; i < proj.length; i++) proj[i] = Math.round((r() - 0.5) * 200);
  for (const [, n] of all) { const x = empreinte(carte(n)), v = new Float64Array(D); for (let i = 0; i < x.length; i++) for (let k = 0; k < D; k++) v[k] += x[i] * proj[i * D + k] / 100; f.push(v); }
  const bias = new Float32Array(D); f.forEach((v) => v.forEach((q, k) => { bias[k] += q / f.length; }));
  const vec = new Int8Array(all.length * D);
  f.forEach((v, i) => { let l = 0; for (let k = 0; k < D; k++) { v[k] -= bias[k]; l += v[k] ** 2; } l = Math.sqrt(l); for (let k = 0; k < D; k++) vec[i * D + k] = Math.max(-127, Math.min(127, Math.round(v[k] / l * 250))); });
  const sets = {}, ordre = [];
  all.forEach(([id], i) => { const k = id.lastIndexOf("-"); (sets[id.slice(0, k)] ||= []).push([id.slice(k + 1), i]); });
  for (const s in sets) for (const [, i] of sets[s]) ordre.push(i);
  let head = JSON.stringify({ v: 1, w: W, h: H, d: D, n: all.length, sets: Object.fromEntries(Object.entries(sets).map(([s, l]) => [s, l.map((x) => x[0]).join(",")])) });
  while (Buffer.byteLength(head) % 4) head += " ";
  const n = Buffer.alloc(4); n.writeUInt32LE(Buffer.byteLength(head));
  const V = Buffer.concat(ordre.map((i) => Buffer.from(vec.buffer, i * D, D)));
  return Buffer.concat([n, Buffer.from(head), Buffer.from(new Float32Array(D).fill(0.01).buffer), Buffer.from(bias.buffer), Buffer.from(proj.buffer), V]);
}
// Image {data, width, height} : fond sombre et cartes [{n, x, y, w, a (inclinaison, radians)}] ; x, y = centre
function image(w, h, cartes, fond = 32) {
  const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = fond; data[i * 4 + 3] = 255; }
  for (const k of cartes) {
    const c = k.n == null ? null : carte(k.n), kh = k.w * 88 / 63, C = Math.cos(k.a || 0), S = Math.sin(k.a || 0);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = [0, 0, 0]; let q = 0;
      for (let t = 0; t < 4; t++) {
        const dx = x + 0.25 + 0.5 * (t & 1) - k.x, dy = y + 0.25 + 0.5 * (t >> 1) - k.y, u = (dx * C + dy * S) / k.w + 0.5, v = (-dx * S + dy * C) / kh + 0.5;
        if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
        const p = c ? c[((v * H) | 0) * W + ((u * W) | 0)] : [70, 90, 200]; q++; s[0] += p[0]; s[1] += p[1]; s[2] += p[2];
      }
      if (q) { const i = (y * w + x) * 4; for (let e = 0; e < 3; e++) data[i + e] = (s[e] + fond * (4 - q)) / 4; }
    }
  }
  return { data, width: w, height: h };
}
module.exports = { carte, catalogue, image, W, H };
