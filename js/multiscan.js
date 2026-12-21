/* Cardfolio — scan d'une page de classeur entière (plusieurs cartes sur une même photo).
 *
 * Partie pure (testée dans tests/multiscan.test.js) : repérage de la grille des cartes dans une image en
 * niveaux de gris, noms de Pokémon reconnus dans un texte lu, règles de confiance, rangement en classeur.
 * Partie navigateur : redressement de la photo, lecture de chaque case avec le moteur OCR du scanner
 * (index.html), relecture en grille et ajout à la collection / rangement dans un classeur.
 *
 * Principe : chaque case n'est déclarée « sûre » que si plusieurs indices concordent (numéro + total de
 * l'extension, ou nom reconnu + ressemblance visuelle nette). Sinon elle est « à vérifier » et n'est
 * ajoutée qu'après confirmation. Mesuré sur des pages photographiées simulées (docs/scan-page.md).
 */
"use strict";
(function (root, factory) {
  const core = typeof module === "object" && module.exports ? require("./core.js") : root.CardfolioCore;
  const api = factory(core);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioMultiScan = api;
})(typeof self !== "undefined" ? self : this, function (C) {
  /* ============ Image : niveaux de gris, contours ============ */
  // Flou binomial 3×3 appliqué n fois (efface le texte fin, garde les bords des cartes)
  function blur3(gr, W, H, n) {
    const a = Float32Array.from(gr), b = new Float32Array(W * H);
    for (let it = 0; it < n; it++) {
      for (let y = 0; y < H; y++) {
        const r = y * W;
        b[r] = a[r]; b[r + W - 1] = a[r + W - 1];
        for (let x = 1; x < W - 1; x++) b[r + x] = (a[r + x - 1] + 2 * a[r + x] + a[r + x + 1]) / 4;
      }
      for (let x = 0; x < W; x++) { a[x] = b[x]; a[(H - 1) * W + x] = b[(H - 1) * W + x]; }
      for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = (b[i - W] + 2 * b[i] + b[i + W]) / 4; }
    }
    return a;
  }
  function sobel(gr, W, H) {
    const gx = new Float32Array(W * H), gy = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      gx[i] = (gr[i - W + 1] + 2 * gr[i + 1] + gr[i + W + 1]) - (gr[i - W - 1] + 2 * gr[i - 1] + gr[i + W - 1]);
      gy[i] = (gr[i + W - 1] + 2 * gr[i + W] + gr[i + W + 1]) - (gr[i - W - 1] + 2 * gr[i - W] + gr[i - W + 1]);
    }
    return { gx, gy };
  }
  // Ne garde que les contours longs : |g| > thr sur au moins `len` pixels d'affilée (horizontalement si
  // horiz, sinon verticalement). Le texte des cartes est fait de traits courts : il disparaît.
  function longEdges(g, W, H, horiz, thr, len) {
    const out = new Uint8Array(W * H);
    const A = horiz ? H : W, Bn = horiz ? W : H;
    for (let a = 0; a < A; a++) {
      let run = 0;
      for (let b = 0; b <= Bn; b++) {
        const i = horiz ? a * W + b : b * W + a;
        if (b < Bn && Math.abs(g[i]) > thr) { run++; continue; }
        if (run >= len) for (let k = b - run; k < b; k++) out[horiz ? a * W + k : k * W + a] = 1;
        run = 0;
      }
    }
    return out;
  }
  function smooth(p, s) {
    const r = Math.ceil(s * 2.5), k = [];
    let ks = 0;
    for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * s * s)); k.push(v); ks += v; }
    const o = new Float32Array(p.length);
    for (let i = 0; i < p.length; i++) {
      let a = 0;
      for (let j = -r; j <= r; j++) { const t = i + j; if (t >= 0 && t < p.length) a += p[t] * k[j + r]; }
      o[i] = a / ks;
    }
    return o;
  }
  // Inclinaison de la photo (degrés, -10 à 10) : l'angle qui aligne le mieux les contours droits
  function findAngle(gr, W, H) {
    const { gx, gy } = sobel(gr, W, H);
    const pts = [];
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, ax = Math.abs(gx[i]), ay = Math.abs(gy[i]);
      if (ax > 120 && ax > 2 * ay) pts.push(x, y, ax, 0);
      else if (ay > 120 && ay > 2 * ax) pts.push(x, y, ay, 1);
    }
    const L = W + H;
    let best = 0, bs = -1;
    for (let a = -10; a <= 10; a += 0.5) {
      const t = a * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
      const px = new Float32Array(2 * L), py = new Float32Array(2 * L);
      for (let k = 0; k < pts.length; k += 4) {
        const x = pts[k], y = pts[k + 1];
        if (pts[k + 3] === 0) px[Math.round(x * c + y * s) + L] += pts[k + 2];
        else py[Math.round(-x * s + y * c) + L] += pts[k + 2];
      }
      let sc = 0;
      for (let i = 0; i < 2 * L; i++) sc += px[i] * px[i] + py[i] * py[i];
      // à score égal, l'angle le plus proche de 0
      if (sc > bs * 1.0001 || (sc >= bs && Math.abs(a) < Math.abs(best))) { bs = sc; best = a; }
    }
    return best;
  }
  // Meilleur « peigne » de n cartes de longueur L séparées d'un écart g sur un profil de contours P :
  // maximise la somme du profil sur les 2n bords. Renvoie { o, L, g, s }.
  function fitComb(P, n, Lmin, Lmax) {
    const N = P.length;
    let best = null;
    for (let L = Math.max(4, Math.floor(Lmin)); L <= Lmax; L++) {
      for (let g = 0; g <= Math.round(L * 0.2); g++) {
        const span = n * L + (n - 1) * g;
        if (span > N) break;
        for (let o = 0; o + span <= N; o++) {
          let s = 0;
          for (let k = 0; k < n; k++) { const x = o + k * (L + g); s += P[x] + P[Math.min(N - 1, x + L)]; }
          if (!best || s > best.s) best = { s, o, L, g };
        }
      }
    }
    return best;
  }
  const RATIO = 88 / 63;   // hauteur / largeur d'une carte
  // Repère la grille cols × rows dans une image en niveaux de gris déjà redressée (W × H).
  // La grille doit occuper au moins minFill (55 %) de la photo dans sa plus petite proportion.
  // Renvoie des cases {x, y, w, h, r, c} (marge de 3 % autour de chaque carte), ligne par ligne.
  function fitGrid(gray, W, H, cols, rows, opts) {
    const o = opts || {};
    const gr = blur3(gray, W, H, 2);
    const { gx, gy } = sobel(gr, W, H);
    const len = Math.round(Math.min(W / cols, H / rows) * 0.18);
    const ey = longEdges(gy, W, H, true, 40, len), ex = longEdges(gx, W, H, false, 40, len);
    const PY = new Float32Array(H);
    for (let y = 0; y < H; y++) { let a = 0; for (let x = 0; x < W; x++) a += ey[y * W + x]; PY[y] = a; }
    const fill = o.minFill || 0.55;
    const hMax = Math.min(H / rows, (W / cols) * 1.15 * RATIO), hMin = Math.max((H / rows) * fill, (W / cols) * fill * RATIO);
    const fy = fitComb(smooth(PY, 1.2), rows, Math.min(hMin, hMax), hMax);
    if (!fy) return null;
    const cells = [], m = 0.03;
    for (let r = 0; r < rows; r++) {
      const y0 = fy.o + r * (fy.L + fy.g), y1 = y0 + fy.L;
      const PX = new Float32Array(W);
      for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) for (let x = 0; x < W; x++) PX[x] += ex[y * W + x];
      const w = fy.L / RATIO;
      const fx = fitComb(smooth(PX, 1.2), cols, Math.min(w * 0.85, W / cols), Math.min(W / cols, w * 1.15));
      if (!fx) return null;
      for (let c = 0; c < cols; c++) {
        const x = fx.o + c * (fx.L + fx.g);
        cells.push({ x: x - fx.L * m, y: y0 - fy.L * m, w: fx.L * (1 + 2 * m), h: fy.L * (1 + 2 * m), r, c });
      }
    }
    return cells;
  }
  // Pochette vide : le centre de la case est presque uni (fond du classeur)
  function blankCell(gray, W, H, cell) {
    const x0 = Math.max(0, Math.round(cell.x + cell.w * 0.2)), x1 = Math.min(W, Math.round(cell.x + cell.w * 0.8));
    const y0 = Math.max(0, Math.round(cell.y + cell.h * 0.2)), y1 = Math.min(H, Math.round(cell.y + cell.h * 0.8));
    let n = 0, s = 0, s2 = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const v = gray[y * W + x]; n++; s += v; s2 += v * v; }
    if (!n) return true;
    const m = s / n;
    return Math.sqrt(Math.max(0, s2 / n - m * m)) < 12;
  }

  /* ============ Texte : noms reconnus ============ */
  // Noms de Pokémon présents dans le texte lu en haut de la carte, d'après le dictionnaire local
  // [[n°, nom fr, nom en], …] : tolère les fautes d'OCR et les accents perdus. Les 2 meilleurs.
  function namesIn(text, dict) {
    const t = C.normTxt(text);
    if (t.length < 3) return [];
    const out = [];
    for (const row of dict || []) for (const n of [row[1], row[2]]) {
      const k = C.normTxt(n);
      if (k.length < 3) continue;
      if (k.length < 4) { if (t.includes(k)) out.push({ n, s: 0.85 }); continue; }
      const sim = C.nameSim(n, text);
      if (sim >= 0.8) out.push({ n, s: sim + k.length / 100 });   // à score égal, le nom le plus long (Mewtwo > Mew)
    }
    out.sort((a, b) => b.s - a.s);
    const seen = new Set();
    return out.filter((x) => !seen.has(x.n) && seen.add(x.n)).slice(0, 2);
  }
  // Mots à chercher quand aucun Pokémon n'est reconnu (dresseurs, objets) : les plus longs
  function searchWords(text) {
    return String(text || "").split(/[^\p{L}\p{N}'-]+/u).filter((w) => C.normTxt(w).length >= 4)
      .sort((a, b) => b.length - a.length).slice(0, 3);
  }

  /* ============ Confiance ============ */
  // Extensions « annexes » (promos, kits, McDonald's…) : rares dans un classeur, jamais choisies d'office
  const specialSet = (sid) => /^(tk-|pop\d|mcd|20\d\d|basep$)|p$/.test(String(sid || ""));
  // Ordre de candidates départagées par l'image : ressemblance d'abord ; à quasi-égalité (réimpression à
  // l'identique), une extension déjà présente dans la collection, puis une extension principale.
  function rankByVis(list, ownedSets) {
    const pri = (c) => (ownedSets && ownedSets.has(c.setId) ? 2 : 0) + (specialSet(c.setId) ? 0 : 1);
    return list.slice().sort((a, b) => (Math.abs(a.vis - b.vis) < 0.02 ? pri(b) - pri(a) || b.score - a.score : b.score - a.score));
  }
  // Trouvée par le numéro : sûre si n° + total concordent, l'image ressemble, et pas de rivale aussi bonne
  function numSure(top, rivalOk, gap) { return !!top && top.vis >= 0.5 && (!rivalOk || gap >= 25); }
  // Trouvée par le nom : sûre si l'image ressemble nettement, devance la 2ᵉ, que toutes les impressions du
  // nom ont été comparées, que ce n'est pas une extension annexe et que le nom est confirmé.
  function nameSure(l0, l1, o) {
    if (!l0 || !(l0.vis >= 0.6)) return false;
    if (l1 && l0.vis - l1.vis < 0.08) return false;
    if (o.truncated || specialSet(l0.setId)) return false;
    return !!(o.dictHit || o.fullName >= 0.95);
  }
  // État d'une case pour l'affichage : vide, sûre, à vérifier, non reconnue
  function cellState(cell) {
    if (cell.blank && !(cell.cands && cell.cands.length)) return "empty";
    if (!cell.cands || !cell.cands.length) return "none";
    return cell.cands[0].sure ? "sure" : "doubt";
  }

  /* ============ Rangement ============ */
  // Pochettes d'une page, dans l'ordre de lecture : la carte retenue ou null (case vide / non ajoutée)
  function pageSlots(cells) {
    return (cells || []).map((c) => (c && c.add && c.pick >= 0 && c.cands && c.cands[c.pick] ? c.cands[c.pick].id : null));
  }
  // Résumé « 7 reconnues · 2 à vérifier · 1 vide »
  function summary(cells) {
    const n = { sure: 0, doubt: 0, none: 0, empty: 0 };
    for (const c of cells || []) n[cellState(c)]++;
    return n;
  }

  return { blur3, sobel, longEdges, smooth, findAngle, fitComb, fitGrid, blankCell, RATIO,
    namesIn, searchWords, specialSet, rankByVis, numSure, nameSure, cellState, pageSlots, summary };
});

/* ================= Partie navigateur ================= */
(function () {
  if (typeof document === "undefined" || typeof window === "undefined" || !window.CardfolioMultiScan) return;
  const M = window.CardfolioMultiScan;
  const C = window.CardfolioCore;
  const DS = 900;             // taille de travail pour repérer la grille
  const MAX_SIDE = 4096;      // photos de 48 Mpx : ramenées à 16 Mpx (limite des canvas sur iPhone)
  // Formats proposés : au-delà, chaque carte est trop petite sur une photo de téléphone
  const FORMATS = [{ cols: 2, rows: 2 }, { cols: 3, rows: 3 }, { cols: 4, rows: 3 }];

  /* ---------- Image ---------- */
  function grayOf(src, sw, sh, W, H) {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(src, 0, 0, sw, sh, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, out = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) out[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    return out;
  }
  // Repère les cartes : inclinaison, photo redressée en pleine résolution, puis grille
  function detect(img, cols, rows) {
    let sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    let src = img;
    if (Math.max(sw, sh) > MAX_SIDE) {
      const k = MAX_SIDE / Math.max(sw, sh), c = document.createElement("canvas");
      c.width = Math.round(sw * k); c.height = Math.round(sh * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      src = c; sw = c.width; sh = c.height;
    }
    const k0 = DS / Math.max(sw, sh), W0 = Math.round(sw * k0), H0 = Math.round(sh * k0);
    const angle = M.findAngle(grayOf(src, sw, sh, W0, H0), W0, H0);
    const D = document.createElement("canvas"); D.width = sw; D.height = sh;
    const dg = D.getContext("2d");
    dg.fillStyle = "#000"; dg.fillRect(0, 0, sw, sh);
    dg.translate(sw / 2, sh / 2); dg.rotate(-angle * Math.PI / 180); dg.drawImage(src, -sw / 2, -sh / 2);
    const gray = grayOf(D, sw, sh, W0, H0);
    const cells = M.fitGrid(gray, W0, H0, cols, rows) || [];
    return { angle, canvas: D, sw, sh, cells: cells.map((b) => {
      const x = Math.max(0, b.x / k0), y = Math.max(0, b.y / k0);
      return { r: b.r, c: b.c, blank: M.blankCell(gray, W0, H0, b),
        box: { x, y, w: Math.min(sw - x, b.w / k0), h: Math.min(sh - y, b.h / k0) } };
    }) };
  }
  // Recadrage avec cisaillement : redresse l'italique des numéros (lus comme des lettres sinon)
  function cropShear(src, x, y, w, h, scale, sh) {
    const H = Math.round(h * scale), pad = Math.round(H * sh) + 4;
    const c = document.createElement("canvas"); c.width = Math.round(w * scale) + pad; c.height = H;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.setTransform(1, 0, -sh, 1, sh * H, 0); g.imageSmoothingQuality = "high";
    g.drawImage(src, x, y, w, h, 0, 0, Math.round(w * scale), H);
    return cropRegion(c, 0, 0, c.width, c.height, 1, false);
  }
  function voteNums(texts) {
    const seen = new Map();
    texts.forEach((t) => C.parseNums(t).forEach((n) => { const k = seen.get(n.raw); if (k) k.k++; else seen.set(n.raw, { n, k: 1 }); }));
    return [...seen.values()].sort((a, b) => b.k - a.k).map((v) => v.n);
  }
  // 1ʳᵉ lecture d'une case : coins bas gauche et droit (numéro), droits et redressés ; bande du nom
  async function readCell(src, box) {
    const { x, y, w, h } = box;
    const scN = Math.min(4, 30 / (h * 0.016));            // chiffres ≈ 30 px de haut
    const jobs = [];
    for (const side of [0, 1]) for (const sh of [0, 0.2])
      jobs.push(ocrText(cropShear(src, side ? x + w * 0.42 : x, y + h * 0.83, w * 0.58, h * 0.17, scN, sh), "11").catch(() => ""));
    const nameP = ocrText(cropRegion(src, x, y, w, h * 0.16, Math.min(3, 44 / (h * 0.035)), false), "11").catch(() => "");
    const texts = await Promise.all(jobs);
    return { nums: voteNums(texts), nameText: await nameP, bottom: texts.join("\n"), snap: snapFeats(src, box, [1, 0.94, 0.88]) };
  }
  // 2ᵉ lecture (cases douteuses seulement) : plus grand, plus net, autres découpages
  async function readCell2(src, box, r1) {
    const { x, y, w, h } = box, jobs = [];
    const scN = Math.min(5, 42 / (h * 0.016)), scT = Math.min(3, 52 / (h * 0.035));
    for (const side of [0, 1]) {
      const xx = side ? x + w * 0.42 : x;
      jobs.push(ocrText(cropRegion(src, xx, y + h * 0.85, w * 0.58, h * 0.15, scN, true), "6").catch(() => ""));
      jobs.push(ocrText(cropShear(src, xx, y + h * 0.85, w * 0.58, h * 0.15, scN * 0.8, 0.12), "6").catch(() => ""));
    }
    const names = Promise.all([
      ocrText(cropRegion(src, x, y, w, h * 0.2, scT, true), "6").catch(() => ""),
      ocrText(cropRegion(src, x + w * 0.1, y + h * 0.02, w * 0.65, h * 0.1, scT, false), "7").catch(() => "")]);
    const texts = await Promise.all(jobs), nt = await names;
    return { nums: voteNums([...texts, r1.bottom]), nameText: [r1.nameText, ...nt].join(" "),
      bottom: [r1.bottom, ...texts].join("\n"), snap: r1.snap };
  }
  async function visOf(r, c) {
    const u = imgOf(c.id, c.image)?.s, f = u ? await refFeat(u) : null;
    return f ? Math.max(...r.snap.map((x) => featSim(x, f))) : -1;
  }
  const ownedSets = () => new Set(Object.keys(owned).map(idSet));
  // Cartes candidates d'une case : par le numéro si n° et total concordent, sinon par le nom + l'image
  async function findCell(r) {
    let cands = r.nums.length ? await findCards(r) : [];
    const numOk = (c) => r.nums.some((n) => C.normNum(n.num) === C.normNum(c.localId)
      && ((n.total && (officialOf(c.setId) === n.total || C.totalVariants(n.total).has(officialOf(c.setId)))) || (n.promo && c.setId === n.promo)));
    const top = cands[0];
    if (top && numOk(top)) {
      top.vis = await visOf(r, top);
      top.sure = M.numSure(top, cands[1] && numOk(cands[1]), cands[1] ? top.score - cands[1].score : 99);
      return { cands, how: "num" };
    }
    const hits = M.namesIn(r.nameText, (await pokeNamesReady()) || []);
    const words = hits.length ? hits.map((h) => h.n) : M.searchWords(r.nameText);
    let down = 0;
    const lists = await Promise.all(words.map((w) => searchCards("name", w).catch((e) => { if (isNetError(e)) down++; return []; })));
    if (words.length && down === words.length) throw offlineError();
    const byId = new Map();
    // Pokémon reconnu : toutes ses cartes (V, VMAX, ex…) ; sinon le nom complet doit se retrouver dans le texte
    for (const l of lists) for (const c of l) {
      if (hits.length ? hits.some((h) => C.nameSim(h.n, c.name) >= 0.9) : C.nameSim(c.name, r.nameText) >= 0.85) byId.set(c.id, c);
    }
    const all = [...byId.values()], pool = all.slice(0, 80);
    if (!pool.length) return { cands: cands.map((c) => ({ ...c, sure: false })), how: "none" };
    const vs = await Promise.all(pool.map((c) => visOf(r, c)));
    const list = M.rankByVis(pool.map((c, i) => ({ id: c.id, name: c.name, localId: c.localId, image: c.image || null,
      setId: idSet(c.id), en: c.en, vis: vs[i], score: 100 * vs[i] + 15 * C.nameSim(c.name, r.nameText) })), ownedSets());
    list[0].sure = M.nameSure(list[0], list[1], { truncated: all.length > pool.length, dictHit: hits.length > 0,
      fullName: C.nameSim(list[0].name, r.nameText) });
    return { cands: list.slice(0, 8), how: "name" };
  }
  function thumbOf(src, box) {
    const c = document.createElement("canvas"), k = 160 / box.w;
    c.width = 160; c.height = Math.round(box.h * k);
    c.getContext("2d").drawImage(src, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  }
  // Analyse complète d'une photo. onProgress(fait, total). Renvoie { cells:[{r, c, thumb, blank, cands, how}] }
  async function analyze(img, cols, rows, onProgress) {
    await getOCR();
    const g = detect(img, cols, rows);
    const out = g.cells.map((x) => ({ r: x.r, c: x.c, blank: x.blank, thumb: thumbOf(g.canvas, x.box), cands: [] }));
    let next = 0, done = 0, offline = 0;
    const one = async (i) => {
      const box = g.cells[i].box;
      try {
        const r = await readCell(g.canvas, box);
        let f = out[i].blank && !r.nums.length && C.normTxt(r.nameText).length < 4 ? { cands: [], how: "none" } : await findCell(r);
        if (!f.cands[0]?.sure && !(out[i].blank && !f.cands.length)) {
          const f2 = await findCell(await readCell2(g.canvas, box, r));
          if (f2.cands[0]?.sure || (f2.cands[0] && (!f.cands[0] || (f2.cands[0].vis || 0) > (f.cands[0].vis || 0)))) f = f2;
        }
        out[i].cands = f.cands; out[i].how = f.how;
      } catch (e) { if (isNetError(e)) offline++; }
      onProgress && onProgress(++done, g.cells.length);
    };
    // Deux cases à la fois : chacune occupe déjà les moteurs OCR avec plusieurs lectures en parallèle
    await Promise.all([0, 1].map(async () => { while (next < g.cells.length) await one(next++); }));
    if (offline && offline === g.cells.length) throw offlineError();
    return { cells: out, angle: g.angle };
  }

  /* ---------- Interface ---------- */
  // cols/rows : format choisi pour la PROCHAINE photo ; pc/pr : format de la page affichée (grille, classeur)
  const ms = { cols: 3, rows: 3, pc: 3, pr: 3, cells: [], sel: -1, busy: false, to: "", dup: false };
  const dlg = () => document.getElementById("scanDlg");
  const fmtKey = (f) => `${f.cols}x${f.rows}`;
  const cardOf = (cell) => (cell.pick >= 0 ? cell.cands[cell.pick] : null);
  const setLabel = (c) => { const st = briefSet(c.setId); return SUBSETS[c.setId]?.name || st?.name || c.setId; };
  function open() {
    stopCamera(); scan.paused = true;
    const saved = LS.get("pk.msFormat", "3x3");
    const f = FORMATS.find((x) => fmtKey(x) === saved) || FORMATS[1];
    ms.cols = f.cols; ms.rows = f.rows;
    const d = dlg();
    d.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
      <div class="scan ms">
        <div><h2>Scanner une page de classeur</h2>
        <p class="sub">Pose le classeur à plat, bien éclairé et sans reflet, et prends <b>une page par photo</b>, en entier et le plus grand possible. Chaque carte te sera montrée : celles dont on n'est pas sûr attendent ta confirmation.</p></div>
        <fieldset class="ms-fmt"><legend>Pochettes par page</legend>
          ${FORMATS.map((x) => `<label><input type="radio" name="msFmt" value="${fmtKey(x)}"${x === f ? " checked" : ""}><span>${x.cols} × ${x.rows}</span></label>`).join("")}
        </fieldset>
        <div class="scan-tools">
          <button type="button" class="btn primary" id="msShoot">Prendre la page en photo</button>
          <button type="button" class="btn" id="msPick">Choisir une photo</button>
          <input type="file" id="msCam" accept="image/*" capture="environment" hidden>
          <input type="file" id="msFile" accept="image/*" hidden>
        </div>
        <div class="ms-out" aria-live="polite"></div>
        <button type="button" class="btn ms-back" id="msBack">← Scanner une seule carte</button>
      </div>`;
    d.querySelector(".close").onclick = () => (typeof closeScanner === "function" ? closeScanner() : d.close());
    d.querySelector("#msBack").onclick = () => openScanner();
    d.querySelectorAll("input[name=msFmt]").forEach((i) => { i.onchange = () => {
      const [c, r] = i.value.split("x").map(Number); ms.cols = c; ms.rows = r; LS.set("pk.msFormat", i.value);
      d.querySelectorAll("[data-ms-fmt]").forEach((b) => { b.textContent = `Format de la prochaine photo : ${c} × ${r} · changer`; }); }; });
    d.querySelector("#msShoot").onclick = () => d.querySelector("#msCam").click();
    d.querySelector("#msPick").onclick = () => d.querySelector("#msFile").click();
    d.querySelector("#msCam").onchange = onPhoto;
    d.querySelector("#msFile").onchange = onPhoto;
    if (!d.open) d.showModal();
    getOCR().catch(() => {});
  }
  async function onPhoto(e) {
    const f = e.target.files[0]; e.target.value = "";
    if (!f || ms.busy) return;
    const d = dlg(), out = d.querySelector(".ms-out");
    ms.busy = true; ms.sel = -1;
    d.querySelector(".ms")?.classList.remove("has-res");   // en cas d'échec, on peut réessayer tout de suite
    out.innerHTML = `<div class="loader"><span class="spin"></span><span id="msProg">Repérage des cartes…</span></div>
      <progress id="msBar" max="1" value="0" aria-label="Lecture des cartes"></progress>`;
    const url = URL.createObjectURL(f);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const fc = ms.cols, fr = ms.rows;   // figé : un changement de format pendant la lecture vaut pour la photo suivante
      const res = await api.analyze(img, fc, fr, (k, n) => {
        const p = d.querySelector("#msProg"), b = d.querySelector("#msBar");
        if (p) p.textContent = `Lecture des cartes : ${k} / ${n}`;
        if (b) { b.max = n; b.value = k; }
      });
      ms.pc = fc; ms.pr = fr;
      ms.cells = res.cells.map((c) => {
        const st = M.cellState(c);
        return { ...c, pick: c.cands && c.cands.length ? 0 : -1, add: st === "sure" };
      });
      renderReview();
    } catch (err) {
      out.innerHTML = isNetError(err)
        ? `<p class="sub">Photo lue, mais pas de connexion pour retrouver les cartes. Réessaie quand tu as du réseau.</p>`
        : /^script /.test(err && err.message) ? `<p class="sub">Impossible de charger la lecture de texte : il faut une connexion internet la première fois.</p>`
        : `<p class="sub">Lecture impossible (${esc(err.message || err)}).</p>`;
    } finally { URL.revokeObjectURL(url); ms.busy = false; }
  }
  // Case retenue : image de la carte. Case non retenue : la photo elle-même (montrer la carte proposée
  // laisserait croire, d'un coup d'œil, qu'elle est juste).
  // Après un résultat (consigne et formats repliés) : nouvelle photo, galerie et format restent à portée
  const againHTML = (primary) => `<div class="ms-acts ms-again">
      <button type="button" class="btn${primary ? " primary" : ""}" data-ms-shoot="cam">${primary ? "Scanner la page suivante" : "Prendre une autre photo"}</button>
      <button type="button" class="btn" data-ms-shoot="file">Choisir dans la galerie</button>
      <button type="button" class="btn" data-ms-fmt>Format de la prochaine photo : ${ms.cols} × ${ms.rows} · changer</button>
    </div>`;
  function tileHTML(cell, i) {
    const st = M.cellState(cell), c = cardOf(cell), on = !!(cell.add && c);
    const label = st === "empty" ? "pochette vide" : on ? `${c.name}, n° ${c.localId}${st === "sure" ? " — reconnue" : " — confirmée"}`
      : cell.skip ? "laissée de côté, non ajoutée" : c ? `à vérifier, peut-être ${c.name} n° ${c.localId}` : "à identifier";
    const img = on ? (imgOf(c.id, c.image)?.s || cell.thumb) : cell.thumb;
    const cap = on ? `${esc(c.name)}<small>n° ${esc(c.localId)}</small>` : st === "empty" ? "Vide" : cell.skip ? "Laissée de côté"
      : c ? `À vérifier<small>${esc(c.name)} ?</small>` : "À identifier";
    return `<button type="button" class="ms-tile st-${st}${on ? " on" : ""}${cell.skip && !on ? " skip" : ""}${ms.sel === i ? " sel" : ""}" data-ms-cell="${i}"
        aria-label="Ligne ${cell.r + 1}, case ${cell.c + 1} : ${esc(label)}" aria-pressed="${ms.sel === i}">
      ${img ? `<img src="${esc(img)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ""}
      ${st === "empty" ? "" : `<span class="ms-badge" aria-hidden="true">${on ? "✓" : cell.skip ? "–" : c ? "?" : "…"}</span>`}
      <span class="ms-cap" aria-hidden="true">${cap}</span>
    </button>`;
  }
  // Cases encore à régler (à vérifier ou à identifier, ni confirmées ni laissées de côté)
  const pending = (c) => { const st = M.cellState(c); return (st === "doubt" || st === "none") && !c.add && !c.skip; };
  function renderReview() {
    const d = dlg(), out = d.querySelector(".ms-out");
    if (!out) return;
    d.querySelector(".ms")?.classList.add("has-res");   // consigne et formats repliés : la grille passe en haut
    const n = M.summary(ms.cells), nAdd = ms.cells.filter((c) => c.add && cardOf(c)).length;
    // « Tout confirmer » : seulement les cases dont la tuile montre une proposition (pas une recherche non choisie)
    const shown = (c) => pending(c) && c.pick >= 0 && !!c.cands[c.pick];
    const nConf = ms.cells.filter(shown).length;
    // Seulement les classeurs au même format : la page y est rangée telle quelle, sur une page à elle
    const binders = ((window.BinderUI && window.BinderUI.list) ? window.BinderUI.list() : []).filter((b) => b.cols === ms.pc && b.rows === ms.pr);
    if (ms.to && ms.to !== "new" && !binders.some((b) => b.id === ms.to)) ms.to = "";
    const msg = [n.sure && `${n.sure} reconnue${n.sure > 1 ? "s" : ""}`, n.doubt && `${n.doubt} à vérifier`,
      n.none && `${n.none} non reconnue${n.none > 1 ? "s" : ""}`, n.empty && `${n.empty} pochette${n.empty > 1 ? "s" : ""} vide${n.empty > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
    const missed = n.none + n.empty >= Math.ceil(ms.cells.length * 2 / 3);
    // Le panneau de vérification s'insère juste sous la rangée de la case touchée
    const rowEnd = ms.sel >= 0 ? Math.min(ms.cells.length, (Math.floor(ms.sel / ms.pc) + 1) * ms.pc) - 1 : -1;
    const grid = ms.cells.map((c, i) => tileHTML(c, i) + (i === rowEnd ? detailHTML(ms.cells[ms.sel]) : "")).join("");
    out.innerHTML = `
      <p class="ms-sum">${esc(msg)}</p>
      ${missed ? `<p class="sub ms-warn">Peu de cartes reconnues : la page est-elle entière sur la photo, à plat, sans reflet, et le format (${ms.pc} × ${ms.pr}) est-il le bon ?</p>` : ""}
      ${nConf ? `<p class="ms-help">Les cases <b>?</b> montrent ta photo et le nom proposé. Touche-en une pour comparer${nConf > 1 ? ", ou confirme-les toutes si les noms sont bons" : ""}.</p>
        <button type="button" class="btn ms-all" id="msAll">✓ ${nConf > 1 ? `Les ${nConf} propositions sont bonnes` : "La proposition est bonne"}</button>` : ""}
      <div class="ms-grid" style="--cols:${ms.pc}">${grid}</div>
      <div class="ms-foot">
        <label class="ms-opt"><input type="checkbox" id="msDup"${ms.dup ? " checked" : ""}> Compter un exemplaire de plus pour les cartes que j'ai déjà</label>
        <label class="ms-opt ms-to">Ranger dans
          <select id="msTo" class="btn">
            <option value="">— ne pas ranger —</option>
            <option value="new"${ms.to === "new" ? " selected" : ""}>Un nouveau classeur (${ms.pc} × ${ms.pr})</option>
            ${binders.map((b) => `<option value="${esc(b.id)}"${ms.to === b.id ? " selected" : ""}>${esc(b.name)} (nouvelle page)</option>`).join("")}
          </select></label>
        <div class="ms-acts">
          <button type="button" class="btn primary" id="msAdd"${nAdd ? "" : " disabled"}>Ajouter ${nAdd} carte${nAdd > 1 ? "s" : ""}</button>
        </div>
        ${againHTML(false)}
      </div>`;
    out.querySelector("#msDup").onchange = (e) => { ms.dup = e.target.checked; };
    out.querySelector("#msTo").onchange = (e) => { ms.to = e.target.value; };
    out.querySelector("#msAdd").onclick = addAll;
    const all = out.querySelector("#msAll");
    if (all) all.onclick = () => {
      ms.cells.forEach((c) => { if (shown(c)) c.add = true; });
      ms.sel = -1; renderReview(); out.querySelector("#msAdd")?.focus();
    };
    const f = out.querySelector("#msSearch");
    if (f) f.onsubmit = onSearch;
  }
  // Panneau de vérification d'une case : ta photo et la carte proposée côte à côte, « Oui, c'est elle »,
  // les autres possibilités, la recherche, « Laisser de côté »
  function detailHTML(cell) {
    if (!cell) return "";
    const prop = cell.cands[cell.pick >= 0 ? cell.pick : 0];
    const others = cell.cands.map((o, k) => [o, k]).filter(([o]) => o !== prop);
    const im = prop && imgOf(prop.id, prop.image);
    return `<div class="ms-detail" tabindex="-1" role="group" aria-label="Vérifier la ligne ${cell.r + 1}, case ${cell.c + 1}">
      <div class="ms-cmp">
        <figure>${cell.thumb ? `<img src="${esc(cell.thumb)}" alt="Ta photo de la case">` : ""}<figcaption>Ta photo</figcaption></figure>
        ${prop ? `<figure>${im ? `<img src="${esc(im.s)}" alt="${esc(prop.name)}" onerror="this.style.visibility='hidden'">` : ""}
          <figcaption><b>${esc(prop.name)}</b><br>${esc(setLabel(prop))} · n° ${esc(prop.localId)}</figcaption></figure>`
          : `<p class="ms-none">Aucune carte trouvée pour cette case. Cherche-la par son numéro ou son nom.</p>`}
      </div>
      ${prop ? `<button type="button" class="btn primary ms-ok" data-ms-pick="${cell.cands.indexOf(prop)}">✓ Oui, c'est ${esc(prop.name)}</button>` : ""}
      ${others.length ? `<p class="ms-help">Ce n'est pas elle ? Autres possibilités :</p>
        <div class="scan-alts">${others.map(([o, k]) => `<button type="button" data-ms-pick="${k}" title="${esc(o.name)} · ${esc(setLabel(o))} n° ${esc(o.localId)}">
          ${imgOf(o.id, o.image) ? `<img src="${esc(imgOf(o.id, o.image).s)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : ""}${esc(o.name)}<br>${esc(setLabel(o))} · ${esc(o.localId)}</button>`).join("")}</div>` : ""}
      <form class="scan-manual" id="msSearch">
        <input class="btn" id="msQ" placeholder="N° (ex. 025/165) ou nom" autocomplete="off" aria-label="Chercher la carte de cette case par son numéro ou son nom">
        <button class="btn" type="submit">Chercher</button>
      </form>
      <button type="button" class="btn" data-ms-skip>${cell.add ? "Ne pas ajouter cette carte" : "Laisser cette case de côté"}</button>
    </div>`;
  }
  async function onSearch(e) {
    e.preventDefault();
    const d = dlg(), q = d.querySelector("#msQ").value.trim(), cell = ms.cells[ms.sel];
    if (!q || !cell) return;
    let nums = C.parseNums(q);
    if (!nums.length && /^[A-Za-z]{0,4}\s?\d{1,3}$/.test(q)) nums = [{ num: q.toUpperCase().replace(/\s/g, ""), total: null, raw: q }];
    const nameText = q.replace(/[A-Za-z]{0,4}\s?\d{1,3}\s?\/\s?[A-Za-z]{0,4}\d{1,3}/g, "").trim();
    try {
      const cands = await findCards({ nums, nameText });
      if (!cands.length) { toast(`Aucune carte trouvée pour « ${q} »`); return; }
      cell.cands = cands; cell.pick = -1; cell.add = false; cell.skip = false;
      renderReview(); dlg().querySelector(".ms-ok")?.focus();
    } catch (err) { toast(isNetError(err) ? "Pas de connexion pour chercher cette carte" : "Recherche impossible pour le moment"); }
  }
  function addAll() {
    const picked = ms.cells.filter((c) => c.add && cardOf(c));
    if (!picked.length) return;
    let added = 0;
    for (const cell of picked) {
      const c = cardOf(cell);
      if (owned[c.id] && !ms.dup) continue;
      markScanned(c); added++;
      window.track?.("scan_success", { set: idSet(c.id), via: "page" });
    }
    let where = "";
    if (ms.to && window.BinderUI && window.BinderUI.importPage) {
      const r = window.BinderUI.importPage(M.pageSlots(ms.cells), { to: ms.to === "new" ? null : ms.to, cols: ms.pc, rows: ms.pr });
      if (r) { ms.to = r.id; where = ` · rangées dans « ${r.name} »`; }
    }
    const kept = picked.length - added;
    toast(`${added} carte${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""}${kept ? ` (${kept} déjà dans ta collection)` : ""}${where} ✓`);
    const out = dlg().querySelector(".ms-out");
    out.innerHTML = `<p class="scan-done">${added} carte${added > 1 ? "s" : ""} ajoutée${added > 1 ? "s" : ""} à ta collection${kept ? `, ${kept} déjà possédée${kept > 1 ? "s" : ""}` : ""}${esc(where)}.</p>
      ${againHTML(true)}
      ${ms.to ? `<div class="ms-acts"><a class="btn" href="#classeur-${esc(ms.to)}" id="msSee">Voir le classeur</a></div>` : ""}`;
    const see = out.querySelector("#msSee");
    if (see) see.onclick = () => dlg().close();
    ms.cells = [];
  }
  // Ouvre le panneau d'une case (ou le ferme) et place le focus dedans
  function select(i) {
    const d = dlg();
    ms.sel = i; renderReview();
    if (i < 0) return;
    const det = d.querySelector(".ms-detail");
    det?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    (det?.querySelector(".ms-ok") || det)?.focus();   // jamais le champ de recherche : le clavier masquerait la photo
  }
  // Après un choix : la case suivante encore à régler s'ouvre d'elle-même ; sinon, retour sur la case
  function next(from) {
    const k = ms.cells.findIndex((c, j) => j > from && pending(c));
    const j = k >= 0 ? k : ms.cells.findIndex(pending);
    // Garde contre un double toucher : le « Oui » de la case suivante apparaît souvent au même endroit
    if (j >= 0) { select(j); ms.armed = Date.now() + 450; }
    else { select(-1); dlg().querySelector(`[data-ms-cell="${from}"]`)?.focus(); }
  }
  document.addEventListener("click", (e) => {
    const d = dlg();
    if (!d || !d.contains(e.target) || !d.querySelector(".ms")) return;
    const t = e.target.closest("[data-ms-cell]");
    if (t) { const i = +t.dataset.msCell; if (ms.sel === i) { select(-1); d.querySelector(`[data-ms-cell="${i}"]`)?.focus(); } else select(i); return; }
    const p = e.target.closest("[data-ms-pick]");
    if ((p || e.target.closest("[data-ms-skip]")) && Date.now() < (ms.armed || 0)) return;
    if (p) { const i = ms.sel, cell = ms.cells[i]; cell.pick = +p.dataset.msPick; cell.add = true; cell.skip = false; next(i); return; }
    const sh = e.target.closest("[data-ms-shoot]");
    if (sh) { d.querySelector(sh.dataset.msShoot === "cam" ? "#msCam" : "#msFile").click(); return; }
    if (e.target.closest("[data-ms-fmt]")) {
      d.querySelector(".ms")?.classList.remove("has-res");
      const r = d.querySelector("input[name=msFmt]:checked"); r?.scrollIntoView({ block: "center" }); r?.focus();
      return;
    }
    if (e.target.closest("[data-ms-skip]")) { const i = ms.sel, cell = ms.cells[i]; cell.add = false; cell.skip = true; next(i); }
  });

  const STYLES = `
.ms .ms-fmt{border:0;margin:0;padding:0;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ms .ms-fmt legend{font-size:13px;color:var(--muted);padding:0;margin-bottom:6px}
.ms .ms-fmt label{position:relative}
.ms .ms-fmt input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.ms .ms-fmt span{display:inline-block;min-width:64px;min-height:44px;line-height:42px;text-align:center;border:2px solid var(--line);border-radius:10px;font-weight:700;background:var(--surface-2)}
.ms .ms-fmt input:checked+span{border-color:var(--accent,#ae321f);color:var(--ink,inherit);box-shadow:inset 0 0 0 1px var(--accent,#ae321f)}
.ms .ms-fmt input:focus-visible+span{outline:3px solid var(--gold);outline-offset:2px}
.ms progress{width:100%;height:8px}
.ms-sum{margin:0;font-weight:700;font-size:17px}
.ms-warn{color:var(--warn,#9a5b00)}
.ms-grid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:6px}
.ms-tile{position:relative;padding:0;border:3px solid var(--line);border-radius:10px;background:var(--slot);overflow:hidden;cursor:pointer;color:inherit;font:inherit;display:block;min-height:44px}
.ms-tile img{display:block;width:100%;aspect-ratio:63/88;object-fit:cover}
.ms-tile.on{border-color:var(--ok)}
.ms-tile.st-doubt:not(.on){border-color:var(--gold)}
.ms-tile.st-none:not(.on){border-style:dashed}
.ms-tile.st-empty{opacity:.55}
.ms-tile.sel{outline:3px solid var(--ink,#111);outline-offset:1px}
.ms-badge{position:absolute;top:4px;right:4px;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:800;font-size:17px;box-shadow:0 1px 3px rgba(0,0,0,.4);background:var(--gold);color:#111}
.ms-tile.on .ms-badge{background:var(--ok);color:#fff}
.ms-tile.st-none:not(.on) .ms-badge{background:var(--surface);color:var(--muted)}
.ms-cap{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.78);color:#fff;font-size:13px;font-weight:600;line-height:1.25;padding:4px 6px;text-align:left;overflow-wrap:anywhere}
.ms-cap small{display:block;font-size:12px;font-weight:400}
.ms-detail{grid-column:1/-1;display:flex;flex-direction:column;gap:10px;border:2px solid var(--ink,#111);border-radius:14px;padding:12px;background:var(--surface)}
.ms-cmp{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ms-cmp figure{margin:0;display:flex;flex-direction:column;gap:4px}
.ms-cmp img{width:100%;aspect-ratio:63/88;object-fit:cover;border-radius:8px;display:block;background:var(--slot)}
.ms-cmp figcaption{font-size:14px;line-height:1.3}
.ms-none{margin:0;font-size:15px;align-self:center}
.ms-ok{min-height:52px;font-size:17px}
.ms-help{margin:0;font-size:15px;line-height:1.4}
.ms-tile.skip{opacity:.6}
.ms-detail:focus{outline:3px solid var(--gold);outline-offset:2px}
.ms-all{min-height:48px;font-weight:700;border-color:var(--ok);color:var(--ok)}
.ms-detail .scan-alts button{width:88px;font-size:12px}
.ms.has-res>div:first-of-type .sub,.ms.has-res .ms-fmt,.ms.has-res>.scan-tools{display:none}
.ms-foot{display:flex;flex-direction:column;gap:10px}
.ms-opt{display:flex;gap:8px;align-items:center;font-size:14px;min-height:44px}
.ms-opt input[type=checkbox]{width:22px;height:22px;flex:none}
.ms-to select{flex:1;min-width:0}
.ms-acts{display:flex;gap:8px;flex-wrap:wrap}
.ms-acts .btn{flex:1 1 auto;text-align:center}
.ms-back{align-self:flex-start}
`;
  function injectStyles() {
    if (document.getElementById("msStyles")) return;
    const st = document.createElement("style"); st.id = "msStyles"; st.textContent = STYLES;
    document.head.appendChild(st);
  }
  injectStyles();
  // analyze est remplaçable (tests de bout en bout : pas de moteur OCR hors ligne)
  const api = { open, analyze, detect, FORMATS };
  window.MultiScan = api;
})();
