// Reconnaissance visuelle (js/vision.js) : cartes dessinées, retrouvées dans une image. Lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const V = require("../js/vision.js");
const F = require("./fausses-cartes.js");

const ab = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const ix = V.loadIndex(ab(F.catalogue({ "sv01-001": 1, "sv01-002": 2, "sv02-001": 3, "base1-4": 9, "xy12-11": 9 })));
const LARGE = { budget: 20000 };
const pres = (a, b, d) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) <= d, `${a} loin de ${b}`);

test("une carte seule, même inclinée, est reconnue et bien cadrée", () => {
  for (const a of [0, 0.2, -0.3]) {
    const r = V.analyse(F.image(360, 480, [{ n: 1, x: 180, y: 240, w: 190, a }]), ix, LARGE);
    assert.deepEqual(r.map((x) => x.id), ["sv01-001"], `inclinaison ${a}`);
    pres(V.centre(r[0].q), [180, 240], 4);
    assert.ok(Math.abs(V.width(r[0].q) - 190) < 9);
  }
});
test("plusieurs cartes sur une page : chacune à sa place", () => {
  const r = V.analyse(F.image(400, 330, [{ n: 1, x: 80, y: 160, w: 105 }, { n: 2, x: 200, y: 160, w: 105 }, { n: 3, x: 320, y: 160, w: 105 }]), ix, LARGE);
  assert.deepEqual(r.sort((a, b) => a.q[0][0] - b.q[0][0]).map((x) => x.id), ["sv01-001", "sv01-002", "sv02-001"]);
});
test("ni une carte inconnue, ni un objet uni ne sont annoncés", () => {
  assert.deepEqual(V.analyse(F.image(360, 480, [{ n: 555, x: 180, y: 240, w: 190 }]), ix, LARGE), []);
  assert.deepEqual(V.analyse(F.image(360, 480, [{ x: 180, y: 240, w: 190 }]), ix, LARGE), []);
  assert.deepEqual(V.analyse(F.image(360, 480, []), ix, LARGE), []);
});
test("un rectangle uni n'a pas le détail d'une carte", () => {
  const q = [[85, 107], [275, 107], [275, 373], [85, 373]], d = (n) => V.detail(V.pyramid(F.image(360, 480, [{ n, x: 180, y: 240, w: 190 }])), q);
  assert.ok(d(1) > 0.4 && d(undefined) < 0.2, `${d(1)} / ${d(undefined)}`);
});
test("même illustration dans deux extensions : les deux éditions sont proposées", () => {
  const [r] = V.analyse(F.image(360, 480, [{ n: 9, x: 180, y: 240, w: 190 }]), ix, LARGE);
  assert.deepEqual(r.alts.map((a) => a.id).sort(), ["base1-4", "xy12-11"]);
});
test("carte vérifiée il y a peu (skip) : pas relue, sa place reste prise", () => {
  const im = F.image(360, 480, [{ n: 1, x: 180, y: 240, w: 190 }]), q = V.analyse(im, ix, LARGE)[0].q;
  assert.deepEqual(V.analyse(im, ix, { ...LARGE, known: [{ q, skip: true }] }), []);
  assert.equal(V.analyse(im, ix, { ...LARGE, known: [{ q }] })[0].id, "sv01-001");
});
test("mouvement de caméra : mesuré, et une coupure se voit", () => {
  const L = (x, y, a, n = 1) => V.levels(V.small(F.image(320, 420, [{ n, x, y, w: 200, a }]), 160));
  const m = V.motion(L(160, 210, 0), L(172, 203, 0.03), null);
  assert.ok(m); pres(V.shiftQuad([[160, 210]], m, 320, 420)[0], [172, 203], 2);
  const im = (g) => { const i = F.image(320, 420, []); for (let k = 0; k < i.data.length; k += 4) { const y = (k / 4 / 320) | 0, x = (k / 4) % 320, v = g(x, y); i.data[k] = i.data[k + 1] = i.data[k + 2] = v; } return V.levels(V.small(i, 160)); };
  assert.equal(V.motion(im((x) => ((x >> 5) & 1) * 255), im((x, y) => ((y >> 5) & 1) * 255), null), null, "images sans rapport");
  assert.equal(V.motion(L(160, 210, 0), V.levels(V.small(F.image(420, 320, []), 160)), null), null, "téléphone tourné");
});

const Q = (x) => [[x, 0], [x + 60, 0], [x + 60, 84], [x, 84]];
const vu = (id, s, gap, x = 10, alts) => ({ q: Q(x), id, s, gap, alts: alts || [{ id, s }] });
test("suivi : une ressemblance moyenne attend une 2e confirmation, une très forte non", () => {
  const t = V.tracker();
  t.merge([vu("a", 0.8, 0.12), vu("b", 0.95, 0.3, 100)], 300, 300, [], 0);
  assert.deepEqual(t.cards().map((c) => c.id), ["b"]);
  t.merge([vu("a", 0.8, 0.12), vu("b", 0.95, 0.3, 100)], 300, 300, t.known(0), 100);
  assert.deepEqual(t.cards().map((c) => c.id), ["a", "b"]);
});
test("suivi : une carte disparue s'efface, une autre à sa place la remplace", () => {
  const t = V.tracker(); let n = 0;
  const pas = (l) => { const k = t.known(n += 1000); t.merge(l, 300, 300, k, n); return t.cards().map((c) => c.id).join(); };
  assert.equal(pas([vu("a", 0.95, 0.3)]), "a");
  assert.equal(pas([]), "a", "une image ratée ne fait pas clignoter le prix");
  pas([]); assert.equal(pas([]), "");
  assert.equal(pas([vu("a", 0.95, 0.3)]), "a");
  assert.equal(pas([vu("b", 0.95, 0.3)]), "a", "un seul désaccord ne suffit pas");
  assert.equal(pas([vu("b", 0.95, 0.3)]), "b");
});
test("suivi : hors de l'image, la carte est oubliée ; édition choisie par l'utilisateur, elle reste", () => {
  const t = V.tracker(), deux = [{ id: "a", s: 0.93 }, { id: "a2", s: 0.9 }];
  t.merge([vu("a", 0.93, 0.3, 10, deux)], 300, 300, [], 0);
  let [c] = t.cards(); assert.deepEqual(c.alts, ["a", "a2"]);
  t.pick(c.key, "a2"); t.merge([vu("a", 0.93, 0.3, 10, deux)], 300, 300, t.known(0), 10);
  [c] = t.cards(); assert.equal(c.id, "a2"); assert.equal(c.picked, true);
  t.move({ p: [0.9, 0, 0, 0, 0, 0] }, 300, 300); t.merge([], 300, 300, [], 20);
  assert.equal(t.all().length, 0);
});

test("suivi : une réédition absente d'une image sur deux reste proposée (jamais un prix unique au hasard)", () => {
  const t = V.tracker();
  for (let n = 0; n < 4; n++) t.merge([vu("a", 0.9, 0.3, 10, n % 2 ? [{ id: "a", s: 0.9 }] : [{ id: "a", s: 0.9 }, { id: "a2", s: 0.86 }])], 300, 300, t.known(n), n);
  assert.deepEqual(t.cards()[0].alts, ["a", "a2"]);
  for (let n = 4; n < 12; n++) t.merge([vu("a", 0.9, 0.3)], 300, 300, t.known(n), n);
  assert.deepEqual(t.cards()[0].alts, ["a"], "un passage isolé finit par être écarté");
});

test("vrai catalogue : lisible, complet, identifiants uniques, chaque carte se retrouve elle-même", () => {
  const r = V.loadIndex(ab(fs.readFileSync(path.join(__dirname, "../data/card-prints.bin"))));
  assert.ok(r.n > 20000); assert.equal(r.ids.length, r.n); assert.equal(new Set(r.ids).size, r.n);
  assert.equal(r.vecs.length, r.n * r.d);
  assert.ok(r.ids.includes("base1-4") && r.ids.includes("swsh7-215"));
  for (let i = 5; i < r.n; i += 997) {
    const f = Float32Array.from(r.vecs.subarray(i * r.d, (i + 1) * r.d), (v) => v / r.norm[i]);
    assert.ok(V.search(f, r, 3)[0].s > 0.999);
  }
});
