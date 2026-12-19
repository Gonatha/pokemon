// Tests de l'impression des cartes manquantes (js/print.js) — lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../js/print.js");

const latin1 = b => Buffer.from(b).toString("latin1");
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test("mm → points : 25,4 mm = 72 pt, une carte fait 178,58 × 249,45 pt", () => {
  assert.equal(P.mmToPt(25.4), 72);
  assert.equal(P.mmToPt(63), 178.58);
  assert.equal(P.mmToPt(88), 249.45);
});

test("cleanMark : une ligne, espaces resserrés, longueur bornée, vide = pas de filigrane", () => {
  assert.equal(P.cleanMark("  MANQUANTE  "), "MANQUANTE");
  assert.equal(P.cleanMark("à\n trouver\t !"), "à trouver !");
  assert.equal(P.cleanMark(""), "");
  assert.equal(P.cleanMark(null), "");
  assert.equal(P.cleanMark("x".repeat(80)).length, P.MARK_MAX);
  // ne coupe pas un emoji en deux
  assert.equal(Array.from(P.cleanMark("★".repeat(40) + "🎴")).length, P.MARK_MAX);
});

test("layout A4 : 3 × 3 cartes à taille réelle, centrées, sans chevauchement", () => {
  const lay = P.layout(9, { paper: "a4" });
  assert.equal(lay.cols, 3); assert.equal(lay.rows, 3); assert.equal(lay.perPage, 9);
  assert.equal(lay.pages.length, 1);
  const cards = lay.pages[0].cards;
  assert.deepEqual(cards.map(c => c.i), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  for (const c of cards) {
    assert.equal(c.w, 63); assert.equal(c.h, 88);
    assert.ok(c.x >= P.MIN_MARGIN && c.y >= P.MIN_MARGIN);
    assert.ok(c.x + c.w <= 210 - P.MIN_MARGIN && c.y + c.h <= 297 - P.MIN_MARGIN);
  }
  // centrée : mêmes marges à gauche et à droite, en haut et en bas
  assert.equal(cards[0].x, 10.5); assert.equal(cards[0].y, 16.5);
  assert.equal(210 - (cards[2].x + 63), 10.5); assert.equal(297 - (cards[8].y + 88), 16.5);
  // cartes collées : une seule coupe entre deux voisines
  assert.equal(cards[1].x, cards[0].x + 63); assert.equal(cards[3].y, cards[0].y + 88);
  for (let a = 0; a < cards.length; a++) for (let b = a + 1; b < cards.length; b++) assert.ok(!overlaps(cards[a], cards[b]));
});

test("layout Lettre US : 3 × 3 aussi, dans la feuille", () => {
  const lay = P.layout(5, { paper: "letter" });
  assert.equal(lay.perPage, 9);
  assert.deepEqual(lay.paper, { w: 215.9, h: 279.4 });
  for (const c of lay.pages[0].cards) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 215.9 && c.y + c.h <= 279.4);
});

test("layout répartit sur plusieurs feuilles, à la même place d'une feuille à l'autre", () => {
  const lay = P.layout(20, {});
  assert.equal(lay.pages.length, 3);
  assert.deepEqual(lay.pages.map(p => p.cards.length), [9, 9, 2]);
  assert.deepEqual(lay.pages.flatMap(p => p.cards.map(c => c.i)), [...Array(20).keys()]);
  assert.deepEqual(lay.pages[2].cards[0], { ...lay.pages[0].cards[0], i: 18 });
  assert.equal(P.layout(0, {}).pages.length, 0);
  assert.equal(P.layout(-3, {}).pages.length, 0);
  assert.equal(P.layout(NaN, {}).pages.length, 0);
  assert.equal(P.layout(1, { paper: "inconnu" }).paper.w, 210);   // papier inconnu → A4
});

test("traits de coupe : dans la feuille, jamais sur une carte, alignés sur les bords", () => {
  for (const [n, paper] of [[9, "a4"], [2, "a4"], [4, "a4"], [9, "letter"]]) {
    const lay = P.layout(n, { paper });
    const p = lay.pages[0];
    assert.ok(p.cuts.length > 0);
    const xs = new Set(p.cards.flatMap(c => [c.x, c.x + c.w]));
    const ys = new Set(p.cards.flatMap(c => [c.y, c.y + c.h]));
    for (const [x1, y1, x2, y2] of p.cuts) {
      for (const v of [x1, x2]) assert.ok(v >= 0 && v <= lay.paper.w, `x hors feuille : ${v}`);
      for (const v of [y1, y2]) assert.ok(v >= 0 && v <= lay.paper.h, `y hors feuille : ${v}`);
      assert.ok(x1 === x2 || y1 === y2, "trait horizontal ou vertical");
      if (x1 === x2) assert.ok([...xs].some(x => Math.abs(x - x1) < 1e-6), "prolonge un bord vertical");
      else assert.ok([...ys].some(y => Math.abs(y - y1) < 1e-6), "prolonge un bord horizontal");
      const seg = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1) || 1e-6, h: Math.abs(y2 - y1) || 1e-6 };
      for (const c of p.cards) assert.ok(!overlaps(seg, c), `trait sur une carte (${n} cartes, ${paper})`);
    }
  }
});

// Faux JPEG : buildPdf recopie les octets sans les décoder
const fakeJpeg = n => Uint8Array.from({ length: n }, (_, k) => (k * 37 + 11) & 0xff);

function pdfFor(n, extra = {}) {
  const lay = P.layout(n, {});
  const images = Array.from({ length: n }, (_, k) => ({ data: fakeJpeg(50 + k), width: 600, height: 838 }));
  return P.buildPdf({
    paper: lay.paper, images, title: "Évolutions Prismatiques — cartes manquantes",
    pages: lay.pages.map(p => ({ cards: p.cards.map(c => ({ ...c, img: c.i })), cuts: p.cuts })), ...extra,
  });
}

test("buildPdf : en-tête, table xref exacte, fin de fichier", () => {
  const pdf = pdfFor(11), s = latin1(pdf);
  assert.ok(s.startsWith("%PDF-1.4\n"));
  assert.ok(s.endsWith("%%EOF\n"));
  const startxref = Number(s.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  assert.ok(s.slice(startxref).startsWith("xref\n"));
  const [, first, count] = s.slice(startxref).match(/^xref\n(\d+) (\d+)\n/);
  assert.equal(Number(first), 0);
  const entries = s.slice(startxref).split("\n").slice(3, 2 + Number(count));
  assert.equal(entries.length, Number(count) - 1);
  entries.forEach((e, k) => {
    assert.match(e, /^\d{10} 00000 n $/);
    assert.ok(s.slice(Number(e.slice(0, 10))).startsWith(`${k + 1} 0 obj\n`), `objet ${k + 1} mal référencé`);
  });
  assert.match(s, new RegExp(`/Size ${count} /Root 1 0 R /Info 3 0 R`));
});

test("buildPdf : une page par feuille, une image par carte avec ses octets JPEG et la bonne longueur", () => {
  const pdf = pdfFor(11), s = latin1(pdf);
  assert.match(s, /\/Type \/Pages \/Kids \[[^\]]+\] \/Count 2 >>/);
  assert.equal((s.match(/\/Type \/Page /g) || []).length, 2);
  const imgs = [...s.matchAll(/\/Subtype \/Image \/Width 600 \/Height 838 [^>]*\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g)];
  assert.equal(imgs.length, 11);
  imgs.forEach((m, k) => {
    assert.equal(Number(m[1]), 50 + k);
    const at = m.index + m[0].length;
    assert.deepEqual(pdf.slice(at, at + 50 + k), fakeJpeg(50 + k));
    assert.equal(s.slice(at + 50 + k, at + 50 + k + 10), "\nendstream");
  });
  // A4 en points, chaque carte dessinée à 63 × 88 mm
  assert.equal((s.match(/\/MediaBox \[0 0 595.28 841.89\]/g) || []).length, 2);
  assert.equal((s.match(/q 178\.58 0 0 249\.45 [\d.]+ [\d.]+ cm \/I\d+ Do Q/g) || []).length, 11);
  // 1ʳᵉ carte en haut à gauche : x = 10,5 mm, y depuis le bas = 297 − 16,5 − 88 mm
  assert.match(s, /q 178\.58 0 0 249\.45 29\.76 545\.67 cm \/I0 Do Q/);
});

test("buildPdf : longueur des flux de contenu exacte et traits de coupe présents ou non", () => {
  const s = latin1(pdfFor(3));
  for (const m of s.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const at = m.index + m[0].length;
    assert.equal(s.slice(at + Number(m[1]), at + Number(m[1]) + 9), "endstream");
  }
  assert.match(s, /0\.3 w 0 G\n/);
  assert.match(s, / m [\d.]+ [\d.]+ l S\n/);
  const lay = P.layout(3, {});
  const sans = latin1(P.buildPdf({ paper: lay.paper, images: [{ data: fakeJpeg(9), width: 600, height: 838 }],
    pages: lay.pages.map(p => ({ cards: p.cards.map(c => ({ ...c, img: 0 })), cuts: [] })) }));
  assert.doesNotMatch(sans, / l S\n/);
  // la même image utilisée trois fois n'est stockée qu'une fois
  assert.equal((sans.match(/\/Subtype \/Image/g) || []).length, 1);
  assert.equal((sans.match(/\/I0 Do/g) || []).length, 3);
});

test("buildPdf : titre accentué en UTF-16 et fichier ASCII hors images", () => {
  assert.equal(P.pdfText("Éa"), "<FEFF00C90061>");
  const s = latin1(pdfFor(1));
  assert.match(s, new RegExp("/Title " + P.pdfText("Évolutions Prismatiques — cartes manquantes")));
  const sansImages = s.replace(/stream\n[\s\S]*?\nendstream/g, "");
  assert.ok(/^[\x00-\x7f]*$/.test(sansImages.slice(15)), "seul le commentaire binaire d'en-tête dépasse l'ASCII");
});

test("fileName : nom de fichier sûr", () => {
  assert.equal(P.fileName("sv08.5"), "cartes-manquantes-sv08.5.pdf");
  assert.equal(P.fileName("SWSH/12 a"), "cartes-manquantes-swsh-12-a.pdf");
  assert.equal(P.fileName(""), "cartes-manquantes.pdf");
});
