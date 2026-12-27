/* Cardfolio — reconnaissance visuelle : retrouve des cartes Pokémon dans une image, par leur illustration.
 *
 * Logique pure, sans dépendance, testée sous Node (tests/vision.test.js) et exécutée dans un Web Worker par
 * js/direct.js (« Prix en direct ») pour ne jamais ralentir l'affichage de la caméra :
 *   1. contours droits de l'image (`segments`) ;
 *   2. rectangles aux proportions d'une carte, même vus de biais (`quads`) ;
 *   3. empreinte de 64 nombres de chaque rectangle, comparée à celles de tout le catalogue
 *      (data/card-prints.bin, généré par scripts/prix-direct/) : un rectangle qui ne ressemble à aucune
 *      carte est écarté ;
 *   4. cadrage affiné, puis recherche des voisines (pochettes d'un classeur) ;
 *   5. entre deux analyses, suivi du mouvement de la caméra (`motion`), à chaque image.
 * Rien n'est envoyé : tout se passe sur l'appareil.
 */
"use strict";
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioVision = api;
})(typeof self !== "undefined" ? self : this, function () {
  const RATIO = 88 / 63;          // hauteur / largeur d'une carte
  // Règle de confiance (mesurée : docs/prix-direct.md) : ressemblance d'au moins MIN_SCORE, et ressemblance +
  // avance sur la première carte d'une AUTRE illustration d'au moins MIN_SUM. En dessous, on se tait.
  const MIN_SCORE = 0.75, MIN_SUM = 0.9;
  const MIN_DETAIL = 0.4;         // part de l'image finement dessinée : une carte ≥ 0,43, un objet uni ≤ 0,33
  const LIKE = 0.7;               // deux cartes du catalogue aussi proches : même illustration (réédition)
  const TWIN = 0.08;              // réédition à moins de TWIN de la meilleure : on ne tranche pas à l'œil

  /* ============ Catalogue d'empreintes ============ */
  function loadIndex(buf) {
    const n = new DataView(buf).getUint32(0, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    const len = head.w * head.h * 3, d = head.d;
    let o = 4 + n;
    const scale = new Float32Array(buf, o, d); o += 4 * d;
    const bias = new Float32Array(buf, o, d); o += 4 * d;
    const proj = new Int8Array(buf, o, len * d); o += len * d;
    const vecs = new Int8Array(buf, o, head.n * d);
    const ids = [];
    for (const s in head.sets) for (const l of head.sets[s].split(",")) ids.push(s + "-" + l);
    const norm = new Float32Array(head.n);
    for (let i = 0; i < head.n; i++) { let a = 0; for (let k = i * d; k < (i + 1) * d; k++) a += vecs[k] * vecs[k]; norm[i] = Math.sqrt(a) || 1; }
    const pre = new Float32Array(head.n * 16);
    for (let i = 0; i < head.n; i++) { let a = 0; for (let k = 0; k < 16; k++) { const v = vecs[i * d + k]; pre[i * 16 + k] = v; a += v * v; } a = Math.sqrt(a) || 1; for (let k = 0; k < 16; k++) pre[i * 16 + k] /= a; }
    return { pre, est: new Float32Array(head.n), hist: new Int32Array(1024), projF: Float32Array.from(proj), w: head.w, h: head.h, d, n: head.n, scale, bias, proj, vecs, ids, norm };
  }

  /* ============ Image ============ */
  // img : {data (RGBA), width, height}. Réductions successives par 2 : lire une grande carte dans une image
  // déjà réduite évite le crénelage.
  function pyramid(img) {
    const out = [img];
    let a = img;
    while (out.length < 4 && Math.min(a.width, a.height) > 120) {
      const W = a.width >> 1, H = a.height >> 1, s = a.data, sw = a.width * 4, d = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * 2 * sw + x * 8, o = (y * W + x) * 4;
        for (let c = 0; c < 3; c++) d[o + c] = (s[i + c] + s[i + 4 + c] + s[i + sw + c] + s[i + sw + 4 + c] + 2) >> 2;
        d[o + 3] = 255;
      }
      a = { data: d, width: W, height: H }; out.push(a);
    }
    return out;
  }
  // Homographie du carré unité vers q = [haut-gauche, haut-droite, bas-droite, bas-gauche] ([x, y])
  function homography(q) {
    const [a, b, c, d] = q;
    const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1];
    const x1 = b[0] - c[0], y1 = b[1] - c[1], x2 = d[0] - c[0], y2 = d[1] - c[1];
    const det = x1 * y2 - x2 * y1 || 1e-9;
    const g = (sx * y2 - x2 * sy) / det, h = (x1 * sy - sx * y1) / det;
    return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h];
  }
  const applyH = (H, u, v) => { const w = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w]; };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

  /* ============ Empreinte ============ */
  // Carte vue dans le quadrilatère q -> vecteur de d nombres, de longueur 1 (ou null si trop hors champ / unie)
  function print(pyr, q, ix) {
    const W = ix.w, H = ix.h, h = homography(q);
    const size = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
    let lv = 0; while (lv + 1 < pyr.length && size / (2 << lv) > W * 1.8) lv++;
    const im = pyr[lv], k = 1 / (1 << lv), D = im.data, iw = im.width, ih = im.height;
    const x = new Float32Array(W * H * 3);
    let out = 0;
    for (let j = 0; j < H * 2; j++) for (let i = 0; i < W * 2; i++) {
      const u = (i + 0.5) / (2 * W), v = (j + 0.5) / (2 * H), z = h[6] * u + h[7] * v + 1;
      let px = (h[0] * u + h[1] * v + h[2]) / z * k - 0.5, py = (h[3] * u + h[4] * v + h[5]) / z * k - 0.5;
      if (!(px >= -1 && py >= -1 && px <= iw && py <= ih)) out++;
      px = px > 0 ? Math.min(px, iw - 1.001) : 0; py = py > 0 ? Math.min(py, ih - 1.001) : 0;
      const x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, p = (y0 * iw + x0) * 4, r = iw * 4;
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy, o = ((j >> 1) * W + (i >> 1)) * 3;
      x[o] += D[p] * a + D[p + 4] * b + D[p + r] * c + D[p + r + 4] * d;
      x[o + 1] += D[p + 1] * a + D[p + 5] * b + D[p + r + 1] * c + D[p + r + 5] * d;
      x[o + 2] += D[p + 2] * a + D[p + 6] * b + D[p + r + 2] * c + D[p + r + 6] * d;
    }
    if (out > W * H * 4 * 0.12) return null;
    // Lumière et teinte de l'éclairage retirées : moyenne de chaque couleur à 0, contraste ramené à 1
    const n = W * H; let m0 = 0, m1 = 0, m2 = 0, s = 0;
    for (let i = 0; i < n * 3; i += 3) { m0 += x[i]; m1 += x[i + 1]; m2 += x[i + 2]; }
    m0 /= n; m1 /= n; m2 /= n;
    for (let i = 0; i < n * 3; i += 3) { x[i] -= m0; x[i + 1] -= m1; x[i + 2] -= m2; s += x[i] * x[i] + x[i + 1] * x[i + 1] + x[i + 2] * x[i + 2]; }
    s = Math.sqrt(s / (n * 3)) + 24;      // les échantillons sont des sommes de 4 (24 = 4 × 6)
    if (s < 24 + 32) return null;         // presque uni : dos de pochette, table…
    const d = ix.d, f = new Float32Array(d), P = ix.projF;
    for (let i = 0, p = 0; i < n * 3; i++) {
      const v = x[i] / s;
      for (let k2 = 0; k2 < d; k2 += 8, p += 8) {
        f[k2] += v * P[p]; f[k2 + 1] += v * P[p + 1]; f[k2 + 2] += v * P[p + 2]; f[k2 + 3] += v * P[p + 3];
        f[k2 + 4] += v * P[p + 4]; f[k2 + 5] += v * P[p + 5]; f[k2 + 6] += v * P[p + 6]; f[k2 + 7] += v * P[p + 7];
      }
    }
    let l = 0;
    for (let k2 = 0; k2 < d; k2++) { f[k2] = f[k2] * ix.scale[k2] - ix.bias[k2]; l += f[k2] * f[k2]; }
    l = Math.sqrt(l) || 1;
    for (let k2 = 0; k2 < d; k2++) f[k2] /= l;
    return f;
  }
  function scoreOf(f, i, ix) {
    const d = ix.d, V = ix.vecs; let a = 0;
    for (let k = 0, p = i * d; k < d; k++) a += f[k] * V[p + k];
    return a / ix.norm[i];
  }
  // Les k cartes les plus ressemblantes : [{i, s}], meilleure en premier. En deux temps : les 16 premières
  // composantes (les plus parlantes) écartent presque tout, le calcul complet ne porte que sur le reste.
  const PRE = 16, KEEP = 240;
  function search(f, ix, k) {
    const n = ix.n, V = ix.pre, est = ix.est, hist = ix.hist; hist.fill(0);
    let f2 = 0; for (let q = 0; q < PRE; q++) f2 += f[q] * f[q];
    const nf = 1 / (Math.sqrt(f2) || 1);
    const f0 = f[0] * nf, f1 = f[1] * nf, f2b = f[2] * nf, f3 = f[3] * nf, f4 = f[4] * nf, f5 = f[5] * nf, f6 = f[6] * nf, f7 = f[7] * nf,
      f8 = f[8] * nf, f9 = f[9] * nf, fa = f[10] * nf, fb = f[11] * nf, fc = f[12] * nf, fd = f[13] * nf, fe = f[14] * nf, ff = f[15] * nf;
    for (let i = 0, p = 0; i < n; i++, p += 16) {
      const s = f0 * V[p] + f1 * V[p + 1] + f2b * V[p + 2] + f3 * V[p + 3] + f4 * V[p + 4] + f5 * V[p + 5] + f6 * V[p + 6] + f7 * V[p + 7]
        + f8 * V[p + 8] + f9 * V[p + 9] + fa * V[p + 10] + fb * V[p + 11] + fc * V[p + 12] + fd * V[p + 13] + fe * V[p + 14] + ff * V[p + 15];
      est[i] = s; hist[((s + 1) * 511.5) | 0]++;
    }
    let c = 0, b = 1023; while (b > 0 && (c += hist[b]) < KEEP) b--;
    const cut = b / 511.5 - 1, top = []; let floor = -1;
    for (let i = 0; i < n; i++) {
      if (est[i] < cut) continue;
      const s = scoreOf(f, i, ix);
      if (s <= floor) continue;
      let j = top.length; while (j > 0 && top[j - 1].s < s) j--;
      top.splice(j, 0, { i, s }); if (top.length > k) top.pop();
      if (top.length === k) floor = top[k - 1].s;
    }
    return top;
  }
  // Ressemblance entre deux cartes du catalogue
  function likeness(i, j, ix) {
    const d = ix.d, V = ix.vecs; let a = 0;
    for (let k = 0; k < d; k++) a += V[i * d + k] * V[j * d + k];
    return a / (ix.norm[i] * ix.norm[j]);
  }
  // Décision : {i, s, ids (rééditions à la même illustration comprises), sure}. Avance mesurée sur la première
  // carte d'une illustration DIFFÉRENTE : deux rééditions identiques à l'œil ne se départagent pas ici.
  function decide(top, ix) {
    if (!top.length) return null;
    const b = top[0], same = [], rest = [];
    for (const t of top) (t === b || likeness(b.i, t.i, ix) > LIKE ? same : rest).push(t);
    const gap = b.s - (rest.length ? rest[0] : top[top.length - 1]).s;
    return { i: b.i, s: b.s, gap, alts: same.filter((t) => b.s - t.s < TWIN * 2).map((t) => ({ id: ix.ids[t.i], s: t.s })), sure: b.s >= MIN_SCORE && b.s + gap >= MIN_SUM };
  }

  // Part de la carte où l'image change finement d'un point à l'autre. Un rectangle uni (livre, boîte, tissu)
  // peut ressembler de loin à une carte très simple ; il n'en a jamais le détail.
  function detail(pyr, q) {
    const W = 24, H = 33, h = homography(q), im = pyr[0], D = im.data, g = new Float32Array(W * H);
    let m = 0, s = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let a = 0;
      for (let t = 0; t < 9; t++) {
        const p = applyH(h, (i + 0.17 + 0.33 * (t % 3)) / W, (j + 0.17 + 0.33 * ((t / 3) | 0)) / H);
        const k = (Math.min(im.height - 1, Math.max(0, p[1] | 0)) * im.width + Math.min(im.width - 1, Math.max(0, p[0] | 0))) * 4;
        a += D[k] + D[k + 1] + D[k + 2];
      }
      g[j * W + i] = a / 27; m += a / 27;
    }
    m /= W * H; for (const v of g) s += (v - m) * (v - m);
    s = Math.sqrt(s / (W * H)) + 4;
    let n = 0;
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const o = j * W + i; if (Math.abs(4 * g[o] - g[o - 1] - g[o + 1] - g[o - W] - g[o + W]) > 0.24 * s) n++; }
    return n / ((W - 2) * (H - 2));
  }

  /* ============ Contours droits ============ */
  // Segments de l'image : [{x1, y1, x2, y2, len, a (angle 0..π)}]. Croissance de régions de même orientation.
  function segments(img, minLen) {
    const W = img.width, H = img.height, D = img.data, N = W * H;
    const g = new Float32Array(N);
    for (let i = 0; i < N; i++) g[i] = 0.35 * D[i * 4] + 0.45 * D[i * 4 + 1] + 0.2 * D[i * 4 + 2];
    const b = new Float32Array(N);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      b[i] = (4 * g[i] + 2 * (g[i - 1] + g[i + 1] + g[i - W] + g[i + W]) + g[i - W - 1] + g[i - W + 1] + g[i + W - 1] + g[i + W + 1]) / 16;
    }
    const mag = new Float32Array(N), dx = new Float32Array(N), dy = new Float32Array(N), bins = new Int32Array(256);
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x, u = b[i + 1] - b[i - 1], v = b[i + W] - b[i - W], m = Math.sqrt(u * u + v * v);
      mag[i] = m; if (m > 0) { dx[i] = u / m; dy[i] = v / m; }
      bins[m > 255 ? 255 : m | 0]++;
    }
    // Départs : crêtes de contour, les plus nettes d'abord
    const thr = 7, seeds = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x, m = mag[i]; if (m < thr * 1.4) continue;
      const o = Math.abs(dx[i]) > Math.abs(dy[i]) ? 1 : W;
      if (m >= mag[i - o] && m >= mag[i + o]) seeds.push(i);
    }
    seeds.sort((p, q) => mag[q] - mag[p]);
    const used = new Uint8Array(N), out = [], st = new Int32Array(N), COS = Math.cos(0.32);
    for (const s of seeds) {
      if (used[s]) continue;
      let n = 1, sx = dx[s], sy = dy[s], l = 1; st[0] = s; used[s] = 1;
      let mw = 0, mx = 0, my = 0;
      for (let k = 0; k < n; k++) {
        const p = st[k], w = mag[p], px = p % W, py = (p / W) | 0;
        mw += w; mx += w * px; my += w * py;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const q = p + oy * W + ox;
          if (used[q] || mag[q] < thr) continue;
          if ((dx[q] * sx + dy[q] * sy) / l < COS) continue;
          used[q] = 1; st[n++] = q; sx += dx[q]; sy += dy[q]; l = Math.sqrt(sx * sx + sy * sy) || 1;
        }
      }
      if (n < minLen) continue;
      mx /= mw; my /= mw;
      let a = 0, c = 0, d = 0;
      for (let k = 0; k < n; k++) { const p = st[k], w = mag[p], u = p % W - mx, v = ((p / W) | 0) - my; a += w * u * u; c += w * u * v; d += w * v * v; }
      const t = 0.5 * Math.atan2(2 * c, a - d), ux = Math.cos(t), uy = Math.sin(t);
      let lo = 1e9, hi = -1e9, wd = 0;
      for (let k = 0; k < n; k++) { const p = st[k], u = p % W - mx, v = ((p / W) | 0) - my, e = u * ux + v * uy; if (e < lo) lo = e; if (e > hi) hi = e; wd += Math.abs(-u * uy + v * ux); }
      const len = hi - lo;
      if (len < minLen || wd / n > 2.2 + len * 0.012) continue;
      out.push({ x1: mx + ux * lo, y1: my + uy * lo, x2: mx + ux * hi, y2: my + uy * hi, len, a: (t + Math.PI) % Math.PI });
    }
    out.mag = mag; out.dx = dx; out.dy = dy;
    return out;
  }

  /* ============ Rectangles aux proportions d'une carte ============ */
  const angDiff = (a, b) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
  function cross(s, t) {
    const a = s.x2 - s.x1, b = s.y2 - s.y1, c = t.x2 - t.x1, d = t.y2 - t.y1, k = a * d - b * c;
    if (Math.abs(k) < 1e-6) return null;
    const u = ((t.x1 - s.x1) * d - (t.y1 - s.y1) * c) / k;
    return [s.x1 + u * a, s.y1 + u * b];
  }
  // Part du bord p→q posée sur un contour de la bonne orientation (coins arrondis ignorés)
  function support(e, W, H, p, q) {
    const L = dist(p, q), n = Math.max(6, Math.min(16, L / 5 | 0)), nx = -(q[1] - p[1]) / L, ny = (q[0] - p[0]) / L;
    let ok = 0, c = 0;
    for (let k = 0; k < n; k++) {
      const t = 0.08 + 0.84 * (k + 0.5) / n, x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t;
      c++;
      for (let o = -2; o <= 2; o++) {
        const X = Math.round(x + nx * o), Y = Math.round(y + ny * o);
        if (X < 2 || Y < 2 || X > W - 3 || Y > H - 3) continue;
        const i = Y * W + X;
        if (e.mag[i] > 6 && Math.abs(e.dx[i] * nx + e.dy[i] * ny) > 0.88) { ok++; break; }
      }
    }
    return ok / c;
  }
  const centre = (q) => [(q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4];
  const width = (q) => (dist(q[0], q[1]) + dist(q[3], q[2])) / 2;
  const height = (q) => (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
  // Même emplacement ? (centres proches, tailles voisines)
  const sameSpot = (a, b, k) => dist(centre(a), centre(b)) < Math.min(width(a), width(b)) * k;
  function quads(seg, W, H, max) {
    const minW = Math.min(W, H) * 0.12, maxW = Math.min(W, H) * 0.98, out = [];
    const S = seg.slice().sort((a, b) => b.len - a.len).slice(0, 140);
    for (let i = 0; i < S.length; i++) {
     const across = S.filter((s) => Math.abs(angDiff(s.a, S[i].a) - Math.PI / 2) <= 0.32);
     if (across.length) for (let j = i + 1; j < S.length; j++) {
      const A = S[i], B = S[j];
      if (angDiff(A.a, B.a) > 0.2) continue;
      // repère (u le long des deux longs côtés, n en travers)
      let ux = A.x2 - A.x1, uy = A.y2 - A.y1; const la = Math.hypot(ux, uy); ux /= la; uy /= la;
      if (uy < 0 || (Math.abs(uy) < 0.35 && ux > 0 && uy < 0.0)) { ux = -ux; uy = -uy; }   // « u » descend vers le bas de l'image
      let bx = B.x2 - B.x1, by = B.y2 - B.y1; if (bx * ux + by * uy < 0) { bx = -bx; by = -by; }
      const lb = Math.hypot(bx, by); let vx = ux + bx / lb, vy = uy + by / lb; const lv = Math.hypot(vx, vy); vx /= lv; vy /= lv;
      const nx = vy, ny = -vx;                                    // de gauche à droite quand u descend
      const pa = ((A.x1 + A.x2) * nx + (A.y1 + A.y2) * ny) / 2, pb = ((B.x1 + B.x2) * nx + (B.y1 + B.y2) * ny) / 2;
      const w = Math.abs(pa - pb); if (w < minW || w > maxW) continue;
      const h = w * RATIO; if (A.len > h * 1.25 || B.len > h * 1.25 || Math.max(A.len, B.len) < h * 0.4 || A.len + B.len < h * 0.75) continue;
      const a1 = A.x1 * vx + A.y1 * vy, a2 = A.x2 * vx + A.y2 * vy, b1 = B.x1 * vx + B.y1 * vy, b2 = B.x2 * vx + B.y2 * vy;
      const lo = Math.min(a1, a2, b1, b2), hi = Math.max(a1, a2, b1, b2); if (hi - lo > h * 1.4) continue;
      const Lf = pa < pb ? A : B, Rt = pa < pb ? B : A, x0 = Math.min(pa, pb);
      // bords haut / bas possibles : contours en travers, entre les deux côtés
      const T = [];
      for (const s of across) {
        if (s.len < w * 0.3) continue;
        const c1 = s.x1 * nx + s.y1 * ny - x0, c2 = s.x2 * nx + s.y2 * ny - x0, l = Math.max(0, Math.min(c1, c2)), r = Math.min(w, Math.max(c1, c2));
        if (r - l < w * 0.3) continue;
        const t = ((s.x1 + s.x2) * vx + (s.y1 + s.y2) * vy) / 2; if (t < hi - h * 1.35 || t > lo + h * 1.35) continue;
        T.push({ s, t, c: r - l });
      }
      if (T.length > 7) { T.sort((p, q) => q.c - p.c); T.length = 7; }
      const push = (top, bot) => {
        const q = [cross(Lf, top), cross(Rt, top), cross(Rt, bot), cross(Lf, bot)];
        if (q.some((p) => !p)) return;
        const wt = dist(q[0], q[1]), wb = dist(q[3], q[2]), hl = dist(q[0], q[3]), hr = dist(q[1], q[2]);
        const r = (hl + hr) / (wt + wb); if (r < 1.16 || r > 1.68 || Math.max(wt / wb, wb / wt) > 1.3 || Math.max(hl / hr, hr / hl) > 1.3) return;
        const c = centre(q); if (c[0] < 0 || c[1] < 0 || c[0] > W || c[1] > H) return;
        const side = support(seg, W, H, q[1], q[2]) + support(seg, W, H, q[3], q[0]); if (side < 0.8) return;
        const tot = side + support(seg, W, H, q[0], q[1]) + support(seg, W, H, q[2], q[3]); if (tot < 1.9) return;
        out.push({ q, s: tot - Math.abs(r - RATIO) * 1.5 });
      };
      const shift = (s, d) => ({ x1: s.x1 + vx * d, y1: s.y1 + vy * d, x2: s.x2 + vx * d, y2: s.y2 + vy * d });
      for (const a of T) {
        let two = false;
        for (const b of T) { const e = b.t - a.t; if (e > h * 0.84 && e < h * 1.2) { push(a.s, b.s); two = true; } }
        if (!two) { push(a.s, shift(a.s, h)); push(shift(a.s, -h), a.s); }   // un seul bord visible : l'autre se déduit
      }
     }
    }
    out.sort((a, b) => b.s - a.s);
    const keep = [];
    for (const c of out) {
      // quasi-doublon : même place ET même taille (un cadre d'illustration à l'intérieur reste, l'empreinte tranche)
      if (keep.some((k) => dist(centre(k.q), centre(c.q)) < width(k.q) * 0.05 && Math.abs(width(k.q) / width(c.q) - 1) < 0.05)) continue;
      keep.push(c); if (keep.length >= max) break;
    }
    return keep;
  }

  /* ============ Cadrage affiné ============ */
  // Ajuste q pour que l'empreinte ressemble le plus à la carte i (déplacement, taille, rotation, puis coins)
  function refine(pyr, q, i, ix, steps) {
    let best = q, f = print(pyr, q, ix), s = f ? scoreOf(f, i, ix) : -1;
    const test = (c) => { const g = print(pyr, c, ix); if (!g) return false; const v = scoreOf(g, i, ix); if (v > s + 1e-4) { s = v; best = c; return true; } return false; };
    for (let it = 0, k = 0.035; it < steps; it++, k *= 0.55) {
      if (s < (it ? 0.5 + 0.1 * Math.min(it, 2) : 0.4)) break;   // sans espoir : on n'insiste pas
      const w = width(best) * k;
      const mv = (fx) => { if (test(fx(best, 1))) { test(fx(best, 1)); } else test(fx(best, -1)); };
      mv((b, g) => b.map((p) => [p[0] + g * w, p[1]]));
      mv((b, g) => b.map((p) => [p[0], p[1] + g * w]));
      mv((b, g) => { const c = centre(b); return b.map((p) => [c[0] + (p[0] - c[0]) * (1 + g * k), c[1] + (p[1] - c[1]) * (1 + g * k)]); });
      mv((b, g) => { const c = centre(b), t = g * k * 0.8, C = Math.cos(t), S = Math.sin(t); return b.map((p) => [c[0] + (p[0] - c[0]) * C - (p[1] - c[1]) * S, c[1] + (p[0] - c[0]) * S + (p[1] - c[1]) * C]); });
      for (let e = 0; e < 4; e++) mv((b, g) => {   // chaque côté, vers l'intérieur ou l'extérieur
        const c = centre(b), m = b[e], n = b[(e + 1) % 4], ex = (m[0] + n[0]) / 2 - c[0], ey = (m[1] + n[1]) / 2 - c[1], l = Math.hypot(ex, ey) || 1, d = b.map((p) => p.slice());
        for (const z of [e, (e + 1) % 4]) { d[z][0] += g * w * ex / l; d[z][1] += g * w * ey / l; }
        return d;
      });
    }
    return { q: best, s };
  }

  /* ============ Analyse d'une image ============ */
  const turn = (q) => [q[2], q[3], q[0], q[1]];
  // known : cartes déjà suivies [{q, skip}] (coordonnées de cette image), vérifiées en premier ; skip : vérifiée
  // il y a peu, on ne la relit pas (le temps va aux autres), mais sa place est prise et ses voisines cherchées.
  // Renvoie [{q, id, alts, s, gap}] sans chevauchement ; alts : [{id, s}], rééditions possibles comprises.
  function analyse(img, ix, opts) {
    const o = opts || {}, now = o.now || (() => Date.now()), t0 = now(), budget = o.budget || 220;
    const W = img.width, H = img.height, pyr = pyramid(img), found = [];
    const held = (o.known || []).filter((k) => k.skip), taken = () => (held.length ? held.concat(found) : found);
    const within = (p, q) => { for (let e = 0; e < 4; e++) { const a = q[e], b = q[(e + 1) % 4]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) return false; } return true; };
    // ni sur une carte déjà trouvée, ni à l'intérieur (cadre de l'illustration, moitié basse…)
    const free = (q) => !taken().some((f) => sameSpot(f.q, q, 0.55) || within(centre(q), f.q));
    const tryQuad = (q, min, flip) => {
      let f = print(pyr, q, ix); if (!f) return null;
      let top = search(f, ix, 24), qq = q;
      if (flip && top[0].s < min) { const r = turn(q), g = print(pyr, r, ix), t2 = g && search(g, ix, 24); if (t2 && t2[0].s > top[0].s) { top = t2; qq = r; } }
      return top[0].s < min ? null : { q: qq, top };
    };
    const settle = (c, steps) => {
      const r = refine(pyr, c.q, c.top[0].i, ix, steps), f = print(pyr, r.q, ix); if (!f) return null;
      const d = decide(search(f, ix, 24), ix); if (!d || !d.sure || detail(pyr, r.q) < MIN_DETAIL) return null;
      return { q: r.q, id: ix.ids[d.i], alts: d.alts, s: d.s, gap: d.gap };
    };
    for (const k of o.known || []) {
      if (k.skip) continue;
      const c = tryQuad(k.q, 0.5), r = c && settle(c, 3);
      if (r && free(r.q)) found.push(r);
    }
    const near = (list) => {      // pochettes voisines d'une carte reconnue
      for (let n = 0; n < list.length && found.length < 24; n++) {
        const h = homography(list[n].q);
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (now() - t0 > budget) return;
          let best = null;
          for (const g of [0.03, 0.09, 0.15]) {
            const x = a * (1 + g), y = b * (1 + g * 0.72), q = [applyH(h, x, y), applyH(h, x + 1, y), applyH(h, x + 1, y + 1), applyH(h, x, y + 1)];
            const c = centre(q); if (c[0] < 0 || c[1] < 0 || c[0] > W || c[1] > H || !free(q)) break;
            const t = tryQuad(q, 0.42); if (t && (!best || t.top[0].s > best.top[0].s)) best = t;
          }
          const r = best && settle(best, 4); if (r && free(r.q)) found.push(r);
        }
      }
    };
    near(taken().slice());
    if (now() - t0 < budget) {
      const seg = segments(img, Math.max(12, Math.min(W, H) * 0.035));
      // les contours à l'intérieur d'une carte déjà reconnue n'apprennent plus rien
      const inside = (x, y) => taken().some((f) => { for (let e = 0; e < 4; e++) { const a = f.q[e], b = f.q[(e + 1) % 4], l = dist(a, b); if (((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l < l * 0.04) return false; } return true; });
      const rest = seg.filter((s) => !inside((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2));
      rest.mag = seg.mag; rest.dx = seg.dx; rest.dy = seg.dy;
      const cand = quads(rest, W, H, 70);
      for (const c of cand) {
        if (now() - t0 > budget) break;
        if (!free(c.q)) continue;
        const t = tryQuad(c.q, 0.5, true), r = t && settle(t, 4);
        if (r && free(r.q)) { const k = found.length; found.push(r); near(found.slice(k)); }
      }
    }
    // une vraie carte trouvée après un morceau d'elle-même : le morceau s'efface
    return found.filter((f) => !found.some((g) => g !== f && g.s > f.s && within(centre(f.q), g.q)));
  }

  /* ============ Mouvement de la caméra entre deux images ============ */
  // Image réduite en niveaux de gris, pour le suivi : {g, w, h, k (facteur de réduction)}
  function small(img, w) {
    const h = Math.max(1, Math.round(img.height * w / img.width)), g = new Float32Array(w * h), D = img.data;
    if (img.width === w) { for (let i = 0; i < w * h; i++) g[i] = 0.35 * D[i * 4] + 0.45 * D[i * 4 + 1] + 0.2 * D[i * 4 + 2]; return { g, w, h }; }
    const k = img.width / w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let a = 0, n = 0;
      for (let v = (y * k) | 0; v < Math.min(img.height, (y + 1) * k); v++) for (let u = (x * k) | 0; u < Math.min(img.width, (x + 1) * k); u++) { const i = (v * img.width + u) * 4; a += 0.35 * D[i] + 0.45 * D[i + 1] + 0.2 * D[i + 2]; n++; }
      g[y * w + x] = a / n;
    }
    return { g, w, h };
  }
  function half(a) {
    const w = a.w >> 1, h = a.h >> 1, g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * 2 * a.w + x * 2; g[y * w + x] = (a.g[i] + a.g[i + 1] + a.g[i + a.w] + a.g[i + a.w + 1]) / 4; }
    return { g, w, h };
  }
  function levels(a) { const L = [a]; while (L.length < 4 && Math.min(L[L.length - 1].w, L[L.length - 1].h) >= 36) L.push(half(L[L.length - 1])); return L; }
  // Résout le système symétrique n×n (Gauss) ; null si dégénéré
  function solve(A, b, n) {
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j;
      if (Math.abs(M[p][i]) < 1e-6) return null;
      [M[i], M[p]] = [M[p], M[i]];
      for (let j = i + 1; j < n; j++) { const f = M[j][i] / M[i][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let v = M[i][n]; for (let k = i + 1; k < n; k++) v -= M[i][k] * x[k]; x[i] = v / M[i][i]; }
    return x;
  }
  // Déplacement affine de l'image a vers l'image b (sorties de `levels`), mesuré dans la zone box
  // {x0, y0, x1, y1} (0..1 ; le décor derrière le classeur bouge autrement). Renvoie {A: [a, b, tx, c, d, ty],
  // err} en fractions d'image (x' = a·x + b·y + tx…), ou null si le suivi a décroché.
  function motion(a, b, box) {
    const B = box || { x0: 0, y0: 0, x1: 1, y1: 1 };
    let p = [0, 0, 0, 0, 0, 0], err = 1e9;           // x' = x + p0 + p1·x + p2·y, y' = y + p3 + p4·x + p5·y (centré, /w)
    const n = Math.min(a.length, b.length); if (!n || a[0].w !== b[0].w || a[0].h !== b[0].h) return null;
    for (let l = n - 1; l >= 0; l--) {
      const S = a[l], T = b[l], w = S.w, h = S.h, st = w > 120 ? 2 : 1, cx = w / 2, cy = h / 2, coarse = l === n - 1;
      const x0 = Math.max(1, (B.x0 * w) | 0), x1 = Math.min(w - 2, Math.ceil(B.x1 * w)), y0 = Math.max(1, (B.y0 * h) | 0), y1 = Math.min(h - 2, Math.ceil(B.y1 * h));
      const m = coarse ? 1 : 3;                        // au plus grossier : déplacement seul
      for (let it = 0; it < (coarse ? 12 : l ? 6 : 4); it++) {
        const H = Array.from({ length: 2 * m }, () => new Array(2 * m).fill(0)), g = new Array(2 * m).fill(0), J = new Array(2 * m);
        let e = 0, c = 0, sd = 0;
        // écart moyen de lumière (exposition automatique) retiré avant de comparer
        for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) {
          const u = (x - cx) / w, v = (y - cy) / w, X = x + (p[0] + p[1] * u + p[2] * v) * w, Y = y + (p[3] + p[4] * u + p[5] * v) * w;
          if (!(X >= 0 && Y >= 0 && X < w - 1.01 && Y < h - 1.01)) continue;
          const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, i = yi * w + xi;
          sd += (T.g[i] * (1 - fx) + T.g[i + 1] * fx) * (1 - fy) + (T.g[i + w] * (1 - fx) + T.g[i + w + 1] * fx) * fy - S.g[y * w + x]; c++;
        }
        if (c < 40) return null;
        const mean = sd / c;
        for (let y = y0; y <= y1; y += st) for (let x = x0; x <= x1; x += st) {
          const u = (x - cx) / w, v = (y - cy) / w, X = x + (p[0] + p[1] * u + p[2] * v) * w, Y = y + (p[3] + p[4] * u + p[5] * v) * w;
          if (!(X >= 0 && Y >= 0 && X < w - 1.01 && Y < h - 1.01)) continue;
          const xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, i = yi * w + xi, j = y * w + x;
          const d = (T.g[i] * (1 - fx) + T.g[i + 1] * fx) * (1 - fy) + (T.g[i + w] * (1 - fx) + T.g[i + w + 1] * fx) * fy - S.g[j] - mean;
          const gx = (S.g[j + 1] - S.g[j - 1]) / 2, gy = (S.g[j + w] - S.g[j - w]) / 2, ad = Math.abs(d), r = ad < 12 ? 1 : 12 / ad;
          e += Math.min(ad, 40);
          J[0] = gx; J[m] = gy; if (m === 3) { J[1] = gx * u; J[2] = gx * v; J[4] = gy * u; J[5] = gy * v; }
          for (let q = 0; q < 2 * m; q++) { const z = J[q] * r; g[q] += z * d; const R = H[q]; for (let k = q; k < 2 * m; k++) R[k] += z * J[k]; }
        }
        err = e / c;
        for (let q = 0; q < 2 * m; q++) { for (let k = 0; k < q; k++) H[q][k] = H[k][q]; H[q][q] *= 1.001; }
        const z = solve(H, g, 2 * m); if (!z) return null;
        const dp = m === 1 ? [z[0], 0, 0, z[1], 0, 0] : z;
        let mv = 0; for (let q = 0; q < 6; q++) { p[q] -= dp[q] / w; mv = Math.max(mv, Math.abs(dp[q])); }
        if (mv < 0.03) break;
      }
    }
    if (p.some((v) => !isFinite(v)) || Math.abs(p[0]) > 0.4 || Math.abs(p[3]) > 0.4 || Math.max(Math.abs(p[1]), Math.abs(p[2]), Math.abs(p[4]), Math.abs(p[5])) > 0.35) return null;
    if (err > 18) return null;      // plus rien de commun entre les deux images (coupure, geste brusque)
    return { p, err };
  }
  // Point (en pixels d'une image de largeur W, hauteur H) après le mouvement
  function shiftPt(pt, m, W, H) {
    const u = pt[0] / W - 0.5, v = (pt[1] - H / 2) / W, p = m.p;
    return [pt[0] + (p[0] + p[1] * u + p[2] * v) * W, pt[1] + (p[3] + p[4] * u + p[5] * v) * W];
  }
  const shiftQuad = (q, m, W, H) => q.map((pt) => shiftPt(pt, m, W, H));

  /* ============ Mémoire des cartes à l'écran ============ */
  // Une carte n'est annoncée qu'après SEEN reconnaissances concordantes : une ressemblance de hasard ne se
  // répète pas. Chaque piste : {key, q, n, votes: {id: [somme des scores, nombre]}, miss}.
  // Exception : une ressemblance très forte (FAST) suffit d'emblée — jamais vue sur une erreur (docs/prix-direct.md).
  const SEEN = 2, MISS = 3, FAST = 0.85, FAST_SUM = 1.05, RECHECK = 900;
  function tracker() {
    let tracks = [], next = 1;
    const best = (t) => {
      // moyenne de chaque édition sur les images où elle est apparue ; un passage isolé (moins de 3 sur 10) ne compte pas
      const l = Object.entries(t.votes).filter(([, v]) => v.n >= t.n * 0.3).map(([id, v]) => ({ id, s: v.s / v.n, n: v.n })).sort((a, b) => b.s - a.s || b.n - a.n);
      const top = l[0];      // l'édition choisie par l'utilisateur ne change plus
      return { id: t.pick || top.id, alts: l.filter((x) => top.s - x.s < TWIN).map((x) => x.id), picked: !!t.pick };
    };
    return {
      // Mouvement de la caméra : toutes les cartes suivent
      move(m, W, H) { for (const t of tracks) t.q = shiftQuad(t.q, m, W, H); },
      // Cartes à passer à `analyse` : celles déjà sûres ne sont relues que toutes les RECHECK ms
      known(now) { return tracks.map((t) => ({ key: t.key, q: t.q, skip: t.ok && tracks.length > 3 && now - t.at < RECHECK })); },
      // Résultat d'analyse, déjà ramené à l'image courante (W × H). known : ce qui avait été passé à `analyse`
      merge(found, W, H, known, now) {
        const asked = new Set((known || []).filter((k) => !k.skip).map((k) => k.key));
        const used = new Set();
        for (const f of found) {
          let t = tracks.find((x) => !used.has(x) && sameSpot(x.q, f.q, 0.5));
          if (t && !t.votes[f.id] && !f.alts.some((a) => t.votes[a.id])) {      // autre carte au même endroit
            if (t.ok && t.miss < 1) { t.miss++; used.add(t); continue; }   // un seul désaccord ne suffit pas
            tracks = tracks.filter((x) => x !== t); t = null;
          }
          if (!t) { t = { key: next++, q: f.q, n: 0, votes: {}, miss: 0, pick: null, ok: false, at: 0 }; tracks.push(t); }
          t.q = f.q; t.n++; t.miss = 0; t.at = now || 0; used.add(t);
          if (t.n >= SEEN || (f.s >= FAST && f.s + f.gap >= FAST_SUM)) t.ok = true;
          for (const a of f.alts) { const v = t.votes[a.id] || (t.votes[a.id] = { s: 0, n: 0 }); v.s += a.s; v.n++; }
        }
        tracks = tracks.filter((t) => {
          const c = centre(t.q), out = c[0] < 0 || c[1] < 0 || c[0] > W || c[1] > H;
          if (!used.has(t) && asked.has(t.key)) t.miss += t.ok ? 1 : 2;
          return !out && t.miss < MISS;
        });
      },
      drop(key) { tracks = tracks.filter((t) => t.key !== key); },
      pick(key, id) { const t = tracks.find((x) => x.key === key); if (t) t.pick = id; },
      clear() { tracks = []; },
      all: () => tracks,
      // Cartes à afficher : {key, q, id, alts (rééditions entre lesquelles l'image ne tranche pas), picked}
      cards: () => tracks.filter((t) => t.ok).map((t) => ({ key: t.key, q: t.q, ...best(t) })),
    };
  }

  return { RATIO, small, levels, motion, shiftQuad, tracker, MIN_SCORE, MIN_SUM, TWIN, loadIndex, pyramid, homography, applyH, print, search, scoreOf, likeness, detail, decide, segments, quads, refine, analyse, centre, width, height, sameSpot };
});

/* ================= Web Worker ================= */
// Même fichier, chargé en tâche de fond par js/direct.js : l'analyse ne bloque jamais l'affichage.
(function () {
  if (typeof WorkerGlobalScope === "undefined" || !(self instanceof WorkerGlobalScope)) return;
  const V = self.CardfolioVision;
  let ix = null;
  self.onmessage = async (e) => {
    const m = e.data;
    if (m.type === "init") {
      try {
        const r = await fetch(m.url); if (!r.ok) throw new Error("HTTP " + r.status);
        ix = V.loadIndex(await r.arrayBuffer());
        self.postMessage({ type: "ready", n: ix.n });
      } catch (err) { self.postMessage({ type: "error", message: String(err && err.message || err) }); }
      return;
    }
    if (m.type === "frame" && ix) {
      let found = [];
      try { found = V.analyse({ data: new Uint8ClampedArray(m.data), width: m.w, height: m.h }, ix, { known: m.known, budget: m.budget, now: () => performance.now() }); }
      catch (err) { /* une image illisible ne doit pas arrêter la séance */ }
      self.postMessage({ type: "found", id: m.id, found });
    }
  };
})();
