// Scan d'une page de classeur (js/multiscan.js) : repérage de la grille, noms, règles de confiance.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../js/multiscan.js");

// Page de classeur dessinée en niveaux de gris : fond sombre, cartes claires avec bordure, cadre
// d'illustration et « texte » (petits traits) pour vérifier qu'il ne trompe pas le repérage.
function page({ W = 600, H = 800, cols = 3, rows = 3, x0 = 40, y0 = 60, cw = 160, gap = 12, angle = 0, empty = [] }) {
  const ch = Math.round(cw * 88 / 63);
  const flat = (x, y) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (empty.includes(r * cols + c)) continue;
      const cx = x0 + c * (cw + gap), cy = y0 + r * (ch + gap);
      if (x < cx || x >= cx + cw || y < cy || y >= cy + ch) continue;
      const u = x - cx, v = y - cy;
      if (u < 8 || v < 8 || u >= cw - 8 || v >= ch - 8) return 200;                  // bordure
      if (v > ch * 0.12 && v < ch * 0.5 && u > 16 && u < cw - 16) return 90 + ((u * 7 + v * 3) % 40); // illustration
      if (v > ch * 0.6 && v < ch * 0.85 && (u % 9) < 3 && (v % 11) < 4) return 40;   // texte : traits courts
      return 170;
    }
    return 30;
  };
  const g = new Float32Array(W * H), t = angle * Math.PI / 180, ca = Math.cos(t), sa = Math.sin(t);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    // rotation autour du centre (l'image est tournée de +angle)
    const dx = x - W / 2, dy = y - H / 2;
    g[y * W + x] = flat(Math.round(dx * ca + dy * sa + W / 2), Math.round(-dx * sa + dy * ca + H / 2));
  }
  return { g, W, H, cw, ch };
}
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg} : ${a} ≈ ${b} (± ${tol})`);

test("fitGrid : retrouve chaque carte d'une page 3 × 3 malgré le texte des cartes", () => {
  const p = page({});
  const cells = M.fitGrid(p.g, p.W, p.H, 3, 3);
  assert.equal(cells.length, 9);
  cells.forEach((b, i) => {
    const r = Math.floor(i / 3), c = i % 3;
    assert.deepEqual([b.r, b.c], [r, c], "ordre de lecture");
    // case = carte + 3 % de marge
    near(b.x + b.w * 0.03 / 1.06, 40 + c * 172, 4, `x de la case ${i}`);
    near(b.y + b.h * 0.03 / 1.06, 60 + r * (p.ch + 12), 4, `y de la case ${i}`);
    near(b.w / 1.06, 160, 5, `largeur de la case ${i}`);
  });
});

test("fitGrid : autres formats (2 × 2, 4 × 3) et page décentrée", () => {
  const a = page({ W: 600, H: 800, cols: 2, rows: 2, x0: 60, y0: 90, cw: 230, gap: 16 });
  const ca = M.fitGrid(a.g, a.W, a.H, 2, 2);
  near(ca[3].x + ca[3].w * 0.03 / 1.06, 60 + 246, 4, "x de la dernière case (2 × 2)");
  near(ca[3].y + ca[3].h * 0.03 / 1.06, 90 + a.ch + 16, 4, "y de la dernière case (2 × 2)");
  const b = page({ W: 800, H: 600, cols: 4, rows: 3, x0: 70, y0: 30, cw: 125, gap: 10 });
  const cb = M.fitGrid(b.g, b.W, b.H, 4, 3);
  assert.equal(cb.length, 12);
  near(cb[11].x + cb[11].w * 0.03 / 1.06, 70 + 3 * 135, 4, "x de la dernière case (4 × 3)");
});

test("fitGrid : une page trop petite sur la photo n'est pas « trouvée » au hasard en petit", () => {
  // Grille sur moins de 55 % de la photo : la recherche impose une taille minimale, les cases sont
  // alors plus grandes que les cartes (et la lecture échouera, signalée à l'utilisateur)
  const p = page({ W: 600, H: 800, cw: 70, gap: 6, x0: 200, y0: 250 });
  const cells = M.fitGrid(p.g, p.W, p.H, 3, 3);
  assert.ok(cells.every(c => c.w >= 600 / 3 * 0.55 * 0.85), "taille minimale respectée");
});

test("findAngle : mesure l'inclinaison de la photo", () => {
  for (const a of [0, 3, -4.5, 7]) {
    const p = page({ angle: a, x0: 60, y0: 80, cw: 150 });
    near(M.findAngle(p.g, p.W, p.H), a, 0.5, `angle ${a}°`);
  }
});

test("blankCell : pochette vide (fond uni) ou carte", () => {
  const p = page({ empty: [4] });
  const cells = M.fitGrid(p.g, p.W, p.H, 3, 3);
  assert.deepEqual(cells.map(c => M.blankCell(p.g, p.W, p.H, c)), [false, false, false, false, true, false, false, false, false]);
});

test("longEdges : garde les longs traits, efface les courts", () => {
  const W = 40, H = 3, g = new Float32Array(W * H);
  for (let x = 2; x < 30; x++) g[W + x] = 100;      // trait de 28 px
  for (let x = 33; x < 37; x++) g[W + x] = 100;     // trait de 4 px
  const e = M.longEdges(g, W, H, true, 50, 10);
  assert.equal(e.slice(W, 2 * W).reduce((a, b) => a + b, 0), 28);
});

test("fitComb : peigne régulier retrouvé sur un profil", () => {
  const P = new Float32Array(300);
  for (const x of [20, 100, 110, 190, 200, 280]) P[x] = 10;   // 3 cartes de 80, écart 10
  assert.deepEqual((({ o, L, g }) => ({ o, L, g }))(M.fitComb(P, 3, 60, 95)), { o: 20, L: 80, g: 10 });
});

const DICT = [[25, "Pikachu", "Pikachu"], [81, "Magnéti", "Magnemite"], [150, "Mewtwo", "Mewtwo"], [151, "Mew", "Mew"],
  [877, "Morpeko", "Morpeko"], [101, "Électrode", "Electrode"], [439, "Mime Jr.", "Mime Jr."]];
test("namesIn : nom du Pokémon retrouvé malgré les fautes d'OCR et les accents perdus", () => {
  assert.equal(M.namesIn("Bd v#2x gMorpeko Vix wy) 210]0", DICT)[0].n, "Morpeko");
  assert.equal(M.namesIn("BASE Magneti ~~ (0) 4 or (18", DICT)[0].n, "Magnéti");
  assert.equal(M.namesIn("C21) Electrode loftorte w90", DICT)[0].n, "Électrode");
  assert.equal(M.namesIn("NIVEAU 1 Mewtwo PV 130", DICT)[0].n, "Mewtwo", "le nom le plus long d'abord");
  assert.equal(M.namesIn("Pikaohu 60", DICT)[0].n, "Pikachu", "une lettre fausse");
  assert.deepEqual(M.namesIn("BRSE »> ", DICT), []);
  assert.deepEqual(M.namesIn("", DICT), []);
  assert.ok(M.namesIn("Mew 60", DICT).some(h => h.n === "Mew"), "nom court lu en entier");
});

test("searchWords : mots les plus longs (dresseurs, objets)", () => {
  assert.deepEqual(M.searchWords("Objet] Maillet Ecrasant ~ ab"), ["Ecrasant", "Maillet", "Objet"]);
  assert.deepEqual(M.searchWords("~ a b"), []);
});

test("specialSet : promos, kits, McDonald's et extensions annexes", () => {
  for (const s of ["swshp", "svp", "smp", "tk-sm-l", "2019sm-fr", "pop2", "basep"]) assert.equal(M.specialSet(s), true, s);
  for (const s of ["sv01", "swsh7", "sm3", "xy1", "sv03.5", "sm115"]) assert.equal(M.specialSet(s), false, s);
});

test("rankByVis : à quasi-égalité visuelle, extension possédée puis principale", () => {
  const l = [{ id: "a", setId: "2019sm-fr", vis: .85, score: 97 }, { id: "b", setId: "sm3", vis: .84, score: 96 }, { id: "c", setId: "sv01", vis: .6, score: 70 }];
  assert.deepEqual(M.rankByVis(l, new Set()).map(c => c.id), ["b", "a", "c"]);
  const l2 = [{ id: "a", setId: "sm3", vis: .85, score: 97 }, { id: "b", setId: "sm2", vis: .84, score: 96 }];
  assert.deepEqual(M.rankByVis(l2, new Set(["sm2"])).map(c => c.id), ["b", "a"]);
  // écart net : la ressemblance l'emporte
  const l3 = [{ id: "a", setId: "2019sm-fr", vis: .9, score: 105 }, { id: "b", setId: "sm3", vis: .7, score: 85 }];
  assert.deepEqual(M.rankByVis(l3, new Set(["sm3"])).map(c => c.id), ["a", "b"]);
});

test("numSure / nameSure : jamais « sûre » sans indices concordants", () => {
  assert.equal(M.numSure({ vis: .7 }, false, 0), true);
  assert.equal(M.numSure({ vis: .38 }, false, 0), false, "image qui ne ressemble pas : numéro sans doute mal lu");
  assert.equal(M.numSure({ vis: .7 }, true, 10), false, "deux cartes au même numéro et total");
  assert.equal(M.numSure({ vis: .7 }, true, 30), true);
  const ok = { vis: .75, setId: "sv01" }, o = { truncated: false, dictHit: true, fullName: .5 };
  assert.equal(M.nameSure(ok, { vis: .6 }, o), true);
  assert.equal(M.nameSure(ok, { vis: .7 }, o), false, "rivale trop proche");
  assert.equal(M.nameSure({ vis: .55, setId: "sv01" }, null, o), false, "ressemblance trop faible");
  assert.equal(M.nameSure(ok, null, { ...o, truncated: true }), false, "toutes les impressions n'ont pas été comparées");
  assert.equal(M.nameSure({ vis: .8, setId: "swshp" }, null, o), false, "promo jamais choisie d'office");
  assert.equal(M.nameSure(ok, null, { ...o, dictHit: false, fullName: .9 }), false, "nom de dresseur pas confirmé");
  assert.equal(M.nameSure(ok, null, { ...o, dictHit: false, fullName: 1 }), true);
});

test("cellState, summary et pageSlots : rangement de la page telle quelle", () => {
  const cells = [
    { cands: [{ id: "sv01-001", sure: true }], pick: 0, add: true },
    { cands: [{ id: "sv01-002", sure: false }], pick: 0, add: false },          // à vérifier, pas confirmée
    { cands: [{ id: "sv01-003", sure: false }, { id: "sv01-004" }], pick: 1, add: true },   // confirmée (2ᵉ choix)
    { cands: [], pick: -1, add: false },
    { cands: [], blank: true, pick: -1, add: false },
  ];
  assert.deepEqual(cells.map(M.cellState), ["sure", "doubt", "doubt", "none", "empty"]);
  assert.deepEqual(M.summary(cells), { sure: 1, doubt: 2, none: 1, empty: 1 });
  assert.deepEqual(M.pageSlots(cells), ["sv01-001", null, "sv01-004", null, null]);
});
