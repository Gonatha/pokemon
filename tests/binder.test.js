// Tests des classeurs virtuels (js/binder.js) — lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../js/binder.js");

const ids = (n, p = "s") => Array.from({ length: n }, (_, i) => `${p}-${i + 1}`);
const cardsOf = (b) => b.slots.filter(Boolean).sort();
// Contexte de valorisation : prix connus, quantités possédées, états
function ctx({ prices = {}, qty = {}, conds = {}, rarity = {} } = {}) {
  return { price: (id) => (id in prices ? prices[id] : null), qty: (id) => qty[id] || 0,
    conds: (id) => conds[id] || [], factor: (c) => ({ EX: 0.85, PO: 0.25 }[c] || 1), rarity: (id) => rarity[id] || null };
}

test("format : 4 × 5, 10 feuilles recto-verso = 400 emplacements", () => {
  const b = { cols: 4, rows: 5, sheets: 10, duplex: true };
  assert.equal(B.perFace(b), 20);
  assert.equal(B.faces(b), 20);
  assert.equal(B.capacity(b), 400);
  assert.equal(B.capacity({ ...b, duplex: false }), 200);
  assert.equal(B.formatLine(4, 5), "4 colonnes × 5 lignes = 20 cartes par face");
  assert.equal(B.formatLine(1, 1), "1 colonne × 1 ligne = 1 carte par face");
});

test("dims borne les valeurs aberrantes", () => {
  assert.deepEqual(B.dims({ cols: 0, rows: 99, sheets: -3, duplex: false }), { cols: 1, rows: B.MAX_ROWS, sheets: 1, duplex: false });
  assert.deepEqual(B.dims({ cols: "x" }), { cols: 3, rows: 3, sheets: 10, duplex: true });
});

test("sheetsFor / facesFor", () => {
  assert.equal(B.sheetsFor(0, 3, 3, true), 1);
  assert.equal(B.sheetsFor(18, 3, 3, true), 1);
  assert.equal(B.sheetsFor(19, 3, 3, true), 2);
  assert.equal(B.sheetsFor(19, 3, 3, false), 3);
  assert.equal(B.facesFor(253, 3, 3), 29);
});

test("setContent : possédées, complète, master set", () => {
  const cards = [
    { id: "a-1", localId: "1" }, { id: "a-2", localId: "2" }, { id: "a-3", localId: "3" },
    { id: "a-TG1", localId: "TG1" }, { id: "b-1", localId: "1", sub: "b" },
  ];
  const owned = (id) => id === "a-2" || id === "b-1";
  assert.deepEqual(B.setContent(cards, "owned", owned, 2), ["a-2", "b-1"]);
  assert.deepEqual(B.setContent(cards, "complete", owned, 2), ["a-1", "a-2"]);
  assert.deepEqual(B.setContent(cards, "complete", owned, 0), ["a-1", "a-2", "a-3", "a-TG1"]);
  assert.deepEqual(B.setContent(cards, "master", owned, 2), ["a-1", "a-2", "a-3", "a-TG1", "b-1"]);
});

test("arrange : réserver ou non, possédées d'abord, nouvelle page par groupe", () => {
  const isOwned = (id) => id.endsWith("2") || id.endsWith("4");
  const list = ["x-1", "x-2", "x-3", "x-4"];
  assert.deepEqual(B.arrange(list, { isOwned }), list);
  assert.deepEqual(B.arrange(list, { isOwned, reserve: false }), ["x-2", "x-4"]);
  assert.deepEqual(B.arrange(list, { isOwned, ownedFirst: true }), ["x-2", "x-4", "x-1", "x-3"]);
  const grouped = B.arrange(["a-1", "a-2", "a-3", "b-1"], { newPagePer: true, per: 2, groupOf: (id) => id[0] });
  assert.deepEqual(grouped, ["a-1", "a-2", "a-3", null, "b-1"]);
});

test("create : capacité respectée et agrandie si le contenu ne tient pas", () => {
  const b = B.create({ cols: 3, rows: 3, sheets: 1, duplex: true, content: ids(30), now: 1 });
  assert.equal(b.sheets, 2);
  assert.equal(b.slots.length, 36);
  assert.deepEqual(cardsOf(b), ids(30).sort());
  const fit = B.create({ cols: 3, rows: 3, sheets: 10, autoFit: true, content: ids(10), now: 1 });
  assert.equal(fit.sheets, 1);
  assert.equal(B.create({ content: [] }).slots.length, B.capacity({ cols: 3, rows: 3, sheets: 10 }));
});

test("normalize répare un classeur et ne perd aucune carte", () => {
  assert.equal(B.normalize(null), null);
  assert.equal(B.normalize({ name: "x" }), null);
  const b = B.normalize({ id: "z", cols: 2, rows: 2, sheets: 1, duplex: false, slots: ["a", 3, "", "b", null, "c"] });
  assert.equal(b.sheets, 2);
  assert.deepEqual(b.slots, ["a", null, null, "b", null, "c", null, null]);
});

test("normalize n'accepte que des couleurs sûres (elles finissent dans un attribut style)", () => {
  const b = B.normalize({ id: "ok", color: 'red" onmouseover="x', bg: "#fff;background:url(x)", pattern: "<b>",
    pageBg: { 0: "#123456", 1: "url(javascript:x)", x: "#fff" }, invested: -3 });
  assert.equal(b.color, "#ae321f");
  assert.equal(b.bg, null);
  assert.equal(b.pattern, null);
  assert.deepEqual(b.pageBg, { 0: "#123456" });
  assert.equal(b.invested, null);
  for (const g of B.GRADIENTS) assert.equal(B.safeColor(g), g.replace(/\s+/g, ""));
  for (const p of B.PALETTES) { assert.equal(B.safeColor(p.cover), p.cover); assert.equal(B.safeColor(p.bg), p.bg); }
  assert.equal(B.normalize({ id: 'a"b' }), null);
});

test("swap : intervertit deux cartes, ou déplace vers une pochette vide", () => {
  assert.deepEqual(B.swap(["a", "b", null], 0, 1), ["b", "a", null]);
  assert.deepEqual(B.swap(["a", "b", null], 0, 2), [null, "b", "a"]);
  assert.deepEqual(B.swap(["a"], 0, 5), ["a"]);
});

test("moveMany : déplace un groupe sans rien perdre", () => {
  const s = ["a", "b", "c", "d", "e", null];
  const r = B.moveMany(s, [0, 1], 3);
  assert.deepEqual(r, ["d", "e", "c", "a", "b", null]);
  assert.deepEqual(r.filter(Boolean).sort(), ["a", "b", "c", "d", "e"]);
  // Pas assez de place : rien ne bouge
  assert.deepEqual(B.moveMany(s, [0, 1, 2], 4), s);
  // Destination qui chevauche la source
  const o = B.moveMany(["a", "b", "c", null], [0, 1], 1);
  assert.deepEqual(o.filter(Boolean).sort(), ["a", "b", "c"]);
  assert.deepEqual(o.slice(1, 3), ["a", "b"]);
});

test("propriété : swap et moveMany conservent toujours les cartes", () => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < 300; t++) {
    const n = 2 + Math.floor(rnd() * 20);
    const s = Array.from({ length: n }, (_, i) => (rnd() < 0.3 ? null : "c" + i));
    const before = s.filter(Boolean).sort();
    const a = B.swap(s, Math.floor(rnd() * n), Math.floor(rnd() * n));
    assert.deepEqual(a.filter(Boolean).sort(), before);
    const src = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => Math.floor(rnd() * n));
    const m = B.moveMany(s, src, Math.floor(rnd() * n));
    assert.equal(m.length, n);
    assert.deepEqual(m.filter(Boolean).sort(), before);
  }
});

test("movePage : réorganise les pages", () => {
  const b = { cols: 1, rows: 2, sheets: 1, duplex: true, slots: ["a", "b", "c", "d"] };
  assert.deepEqual(B.movePage(b, 0, 1), ["c", "d", "a", "b"]);
  assert.deepEqual(B.movePage(b, 1, 1), b.slots);
});

test("append : ajoute une extension à la suite, avec feuilles supplémentaires", () => {
  const b = B.create({ cols: 3, rows: 3, sheets: 1, duplex: true, content: ["a", "b"] });
  const p = B.append(b, ids(20));
  assert.equal(p.at, 2);
  assert.equal(p.addedSheets, 1);
  assert.equal(p.slots.filter(Boolean).length, 22);
  const np = B.append(b, ["z"], { newPage: true });
  assert.equal(np.at, 9);
  assert.equal(np.slots[9], "z");
});

test("resize : aucune carte perdue, feuilles ajoutées si besoin", () => {
  const b = B.create({ cols: 4, rows: 4, sheets: 1, duplex: false, content: ["a", null, "b", ...ids(10)] });
  const keep = B.resize(b, 2, 2, "keep");
  assert.deepEqual(cardsOf(keep.binder), cardsOf(b));
  assert.equal(keep.binder.slots[1], null);
  assert.ok(keep.addedSheets >= 3);
  const reorg = B.resize(b, 2, 2, "reorg");
  assert.equal(reorg.binder.slots[1], "b");
  assert.deepEqual(cardsOf(reorg.binder), cardsOf(b));
  // Agrandir garde le nombre de feuilles
  assert.equal(B.resize(b, 5, 5, "keep").binder.sheets, 1);
});

test("setSheets ne retire jamais une feuille occupée ; setDuplex garde le contenu", () => {
  const b = B.create({ cols: 2, rows: 2, sheets: 5, duplex: true, content: ids(10) });
  assert.equal(B.setSheets(b, 1).sheets, 2);
  assert.equal(B.setSheets(b, 8).slots.length, 64);
  const simple = B.setDuplex(b, false);
  assert.equal(simple.sheets, 5);
  assert.deepEqual(cardsOf(simple), cardsOf(b));
  const tight = B.setDuplex(B.setSheets(b, 2), false);
  assert.equal(tight.sheets, 3);
});

test("stats : un prix inconnu n'est jamais compté comme zéro", () => {
  const c = ctx({ prices: { a: 10, b: 2.5 }, qty: { a: 1, c: 1 } });
  const s = B.stats(["a", "b", "c", "d", null], c);
  assert.equal(s.owned, 2);          // a et c
  assert.equal(s.missing, 2);        // b et d
  assert.equal(s.value, 10);
  assert.equal(s.unknownOwned, 1);   // c possédée sans prix
  assert.equal(s.budget, 2.5);
  assert.equal(s.unknownMissing, 1); // d sans prix
  assert.equal(s.completeValue, 12.5);
  assert.equal(s.progress, 0.5);
});

test("stats : un même exemplaire n'est pas compté deux fois, l'état décote", () => {
  const c = ctx({ prices: { a: 10 }, qty: { a: 2 }, conds: { a: ["NM", "EX"] } });
  const s = B.stats(["a", "a", "a"], c);
  assert.equal(s.owned, 2);
  assert.equal(s.missing, 1);
  assert.equal(s.value, 18.5);
  assert.equal(s.budget, 10);
});

test("valuation : carte et page les plus chères, rareté, doubles", () => {
  const b = { cols: 1, rows: 2, sheets: 1, duplex: true, slots: ["a", "b", "c", null] };
  const v = B.valuation(b, ctx({ prices: { a: 5, b: 1, c: 30 }, qty: { a: 3, b: 1, c: 1 }, rarity: { a: "Rare", c: "Rare", b: "Commune" } }));
  assert.equal(v.value, 36);
  assert.deepEqual(v.top, { id: "c", value: 30 });
  assert.equal(v.topPage.page, 1);
  assert.equal(v.average, 12);
  assert.equal(v.byRarity[0].rarity, "Rare");
  assert.equal(v.byRarity[0].value, 35);
  assert.deepEqual(v.doubles, { count: 2, value: 10, unknown: 0 });
});

test("performance : plus-value seulement si le montant investi est connu", () => {
  assert.equal(B.performance(100, null), null);
  assert.equal(B.performance(100, 0), null);
  assert.deepEqual(B.performance(150, 100), { gain: 50, pct: 50 });
  assert.deepEqual(B.performance(80, 100), { gain: -20, pct: -20 });
});

test("record / evolution : distingue le marché des cartes ajoutées", () => {
  let h = B.record(null, "2026-01-01", { a: [10, 1] });
  h = B.record(h, "2026-01-02", { a: [12, 1], b: [5, 1] });
  assert.deepEqual(h.days[1], { d: "2026-01-02", v: 17, mk: 2, ch: 5 });
  h = B.record(h, "2026-01-02", { a: [12, 1] });   // même jour : remplacé, comparé à la veille
  assert.deepEqual(h.days[1], { d: "2026-01-02", v: 12, mk: 2, ch: 0 });
  h = B.record(h, "2026-01-10", { a: [null, 1] }); // prix inconnu : on garde le dernier connu
  assert.equal(h.days[2].v, 12);
  const e = B.evolution(h, "2026-01-10", 7);
  assert.equal(e.from, "2026-01-02");
  assert.equal(e.delta, 0);
  const e30 = B.evolution(h, "2026-01-10", 30);
  assert.equal(e30.full, false);
  assert.equal(e30.delta, 2);
  assert.equal(e30.market, 2);
  assert.equal(B.evolution({ days: [{ d: "2026-01-01", v: 1 }] }, "2026-01-02", 7), null);
});

test("shiftDay", () => {
  assert.equal(B.shiftDay("2026-03-01", -1), "2026-02-28");
  assert.equal(B.shiftDay("2026-12-31", 1), "2027-01-01");
});

test("hints : conseils contextuels", () => {
  const b = { cols: 2, rows: 2, sheets: 1, duplex: false, slots: ["a", "b", "c", "d"] };
  const h = B.hints(b, ctx({ prices: { d: 4.5 }, qty: { a: 1, b: 1, c: 1 } }), { max: 5 });
  const kinds = h.map((x) => x.kind);
  assert.ok(kinds.includes("full"));
  assert.ok(h.some((x) => x.text === "Il te manque une seule carte pour terminer la page 1."));
  assert.ok(h.some((x) => x.kind === "budget" && x.text.includes("4,50")));
  assert.ok(h.some((x) => x.text === "Tu possèdes déjà 75 % des cartes de ce classeur."));
  const done = B.hints({ ...b, slots: ["a", null, null, null] }, ctx({ qty: { a: 1 } }));
  assert.ok(done.some((x) => x.kind === "done"));
  assert.ok(!done.some((x) => x.kind === "full"));
});

test("fitMessage et elsewhere", () => {
  const b = B.create({ cols: 3, rows: 3, sheets: 20, duplex: true, content: [] });
  assert.equal(B.fitMessage(253, b), "Ces cartes nécessitent 29 faces. Ton classeur en possède 40, il reste la place.");
  const small = B.create({ cols: 3, rows: 3, sheets: 1, duplex: true, content: [] });
  assert.match(B.fitMessage(30, small), /1 feuille sera ajoutée/);
  const one = B.create({ cols: 2, rows: 2, sheets: 1, duplex: false, content: ["a"] });
  assert.match(B.fitMessage(2, one), /il reste la place/);
  assert.match(B.fitMessage(2, one, { newPage: true }), /1 feuille sera ajoutée/);
  const other = { id: "o", name: "Autre", slots: ["a", "z"] };
  assert.deepEqual(B.elsewhere({ id: "m", slots: ["a", "b", "a"] }, [other, { id: "m", slots: ["b"] }]), [{ id: "a", name: "Autre" }]);
});

test("fmtEur et autoName", () => {
  assert.equal(B.fmtEur(1248.5), "1\u202f248,50\u00a0€");
  assert.equal(B.autoName({ kind: "set", name: "151", mode: "master" }), "Master Set 151");
  assert.equal(B.autoName({ kind: "set", name: "151", mode: "complete" }), "151");
  assert.equal(B.autoName({ kind: "empty" }), "Mon classeur");
});

test("dominantColors ignore fonds blancs et noirs ; inkOn choisit une encre lisible", () => {
  const px = [];
  const push = (r, g, b, n, a = 255) => { for (let i = 0; i < n; i++) px.push(r, g, b, a); };
  push(255, 255, 255, 100); push(0, 0, 0, 100); push(200, 30, 30, 40); push(30, 30, 200, 10); push(10, 200, 10, 50, 0);
  const c = B.dominantColors(px, 2);
  assert.equal(c.length, 2);
  assert.equal(c[0], "#c81e1e");
  assert.equal(B.inkOn("#ffffff"), "#1f2926");
  assert.equal(B.inkOn("#111111"), "#ffffff");
  assert.equal(B.inkOn("pas une couleur"), "#fff");
});

test("pile d'annulation bornée", () => {
  let s = [];
  for (let i = 0; i < 60; i++) s = B.pushUndo(s, { i }, 50);
  assert.equal(s.length, 50);
  const r = B.popUndo(s);
  assert.deepEqual(r.state, { i: 59 });
  assert.equal(r.stack.length, 49);
  assert.equal(B.popUndo([]).state, null);
});

test("popUndo : annuler défait la disposition mais garde nom, couleurs, texture, couverture et montant investi actuels", () => {
  const avant = { id: "b", name: "Ancien", color: "#111111", bg: null, pattern: null, cover: null, invested: null,
    slots: ["s-1", null], tray: [], pageBg: { 0: "#abcdef" }, cols: 1, rows: 1, sheets: 1 };
  const pile = B.pushUndo([], avant, 50);
  const actuel = { ...avant, name: "Nouveau", color: "#222222", bg: "#333333", pattern: "dots", cover: "s-9", invested: 12.5,
    slots: [null, "s-1"], pageBg: {} };
  const r = B.popUndo(pile, actuel);
  assert.deepEqual(r.state.slots, ["s-1", null], "la carte revient");
  assert.deepEqual(r.state.pageBg, {}, "apparence changée depuis : les couleurs de page d'aujourd'hui restent");
  for (const k of ["name", "color", "bg", "pattern", "cover", "invested"]) assert.deepEqual(r.state[k], actuel[k], k + " gardé");
  // Sans classeur actuel : comportement d'avant (tout l'instantané)
  assert.equal(B.popUndo(pile).state.name, "Ancien");
  // Réglage absent du classeur actuel : null, pas l'ancien
  assert.equal(B.popUndo(pile, { name: "X" }).state.invested, null);
  // Palette changée depuis (elle efface les couleurs de page) : les couleurs de page d'aujourd'hui restent
  assert.deepEqual(B.popUndo(pile, { ...avant, bg: "#444444", pageBg: {} }).state.pageBg, {});
  // Couverture seule changée (les couleurs de page sont toujours là) : elles suivent les pages
  assert.deepEqual(B.popUndo(pile, { ...avant, color: "#999999", pageBg: { 1: "#abcdef" } }).state.pageBg, { 0: "#abcdef" });
  // Même apparence : les couleurs de page suivent les pages (déplacement de page annulé)
  assert.deepEqual(B.popUndo(pile, { ...avant, pageBg: { 1: "#abcdef" } }).state.pageBg, { 0: "#abcdef" });
});

test("fromPrefs : seuls les classeurs aux identifiants sûrs, rangés sous leur identifiant", () => {
  const prefs = JSON.parse('{"wantPrefs":{},"binder:a1":{"id":"a1","name":"A"},"binder:__proto__":{"id":"__proto__","polluted":true},' +
    '"binder:x y":{"id":"x y"},"binder:b2":{"id":"autre"},"binder:c3":null}');
  const out = B.fromPrefs(prefs);
  assert.deepEqual(Object.keys(out), ["a1"]);
  assert.equal(Object.getPrototypeOf(out), Object.prototype, "prototype intact");
  assert.equal({}.polluted, undefined);
  assert.deepEqual(B.fromPrefs(null), {});
});

test("importBinders : un classeur déjà sur l'appareil n'est jamais écrasé par une vieille sauvegarde", () => {
  const local = { id: "b1", name: "Mes préférées", cols: 3, rows: 3, sheets: 1, slots: ["s-1", "s-2", "s-3"], updated: 50 };
  const vieux = { id: "b1", name: "Favoris", cols: 3, rows: 3, sheets: 1, slots: ["s-1"], updated: 10 };
  const r = B.importBinders({ b1: local }, { b1: vieux, b2: { id: "b2", name: "Nouveau", slots: [] } });
  assert.equal(r.binders.b1, local, "le classeur local reste exactement le même");
  assert.equal(r.added, 1);
  assert.equal(r.kept, 1);
  assert.deepEqual(Object.keys(r.binders).sort(), ["b1", "b2"]);
  // Réimporter la même sauvegarde n'ajoute rien
  const r2 = B.importBinders(r.binders, { b1: vieux, b2: { id: "b2", name: "Autre", slots: [] } });
  assert.deepEqual([r2.added, r2.kept], [0, 2]);
  assert.equal(r2.binders.b2.name, "Nouveau");
});

test("importBinders : classeurs réparés, rangés sous leur identifiant, entrées invalides ignorées", () => {
  const cur = { a: { id: "a", name: "Local" } };
  const r = B.importBinders(cur, { mauvaise_cle: { id: "b", name: "Importé", color: 'x" onload="y', slots: ["s-1"] },
    z: { name: "sans id" }, w: "pas un objet" });
  assert.equal(r.added, 1);
  assert.deepEqual(Object.keys(r.binders).sort(), ["a", "b"]);
  assert.equal(r.binders.b.color, "#ae321f");
  assert.equal(r.binders.mauvaise_cle, undefined);
  assert.equal(cur.b, undefined, "l'objet d'origine n'est pas modifié");
  assert.equal(B.importBinders(cur, null).added, 0);
  assert.equal(r.kept, 0);
  assert.equal(B.normalize({ id: "__proto__" }), null);
  assert.equal(B.normalize({ id: "constructor" }), null);
});

test("bac « Mis de côté » : poser, replacer, échanger — aucune carte perdue", () => {
  const b = B.create({ cols: 2, rows: 2, sheets: 2, duplex: false, content: ["a", "b", "c", null, "d"] });
  const t = B.toTray(b, [2, 0, 3]);
  assert.deepEqual(t.tray, ["a", "c"], "dans l'ordre des pochettes, les vides ignorées");
  assert.deepEqual(t.slots.slice(0, 5), [null, "b", null, null, "d"]);
  // Replacer dans une pochette vide d'une autre page
  const p = B.fromTray(t, 1, 6);
  assert.equal(p.slots[6], "c");
  assert.deepEqual(p.tray, ["a"]);
  // Replacer sur une carte : elle part au bac à sa place
  const q = B.fromTray(p, 0, 1);
  assert.equal(q.slots[1], "a");
  assert.deepEqual(q.tray, ["b"]);
  assert.deepEqual(B.allCards(q).filter(Boolean).sort(), ["a", "b", "c", "d"]);
  // Indices invalides : rien ne bouge
  assert.deepEqual(B.fromTray(q, 5, 0).tray, ["b"]);
  assert.deepEqual(B.fromTray(q, 0, 99).slots, q.slots);
});

test("emptyTray remet le bac dans les pochettes vides, en ajoutant des feuilles si besoin", () => {
  const b = { ...B.create({ cols: 1, rows: 2, sheets: 1, duplex: false, content: ["a"] }), tray: ["x", "y", "z"] };
  const e = B.emptyTray(b);
  assert.deepEqual(e.tray, []);
  assert.deepEqual(e.slots.filter(Boolean), ["a", "x", "y", "z"]);
  assert.equal(e.sheets, 2);
});

test("normalize garde le bac (et seulement des identifiants)", () => {
  const b = B.normalize({ id: "t", slots: ["a"], tray: ["b", null, 3, ""] });
  assert.deepEqual(b.tray, ["b"]);
  assert.deepEqual(B.normalize({ id: "u" }).tray, []);
});

test("propriété : mettre de côté puis replacer conserve toujours les cartes", () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 200; k++) {
    let b = { cols: 2, rows: 2, sheets: 2, duplex: false, slots: Array.from({ length: 8 }, (_, i) => (rnd() < 0.4 ? null : "c" + i)), tray: [] };
    const before = B.allCards(b).filter(Boolean).sort();
    for (let step = 0; step < 6; step++) {
      b = rnd() < 0.5 ? B.toTray(b, [Math.floor(rnd() * 8)]) : B.fromTray(b, Math.floor(rnd() * 3), Math.floor(rnd() * 8));
      assert.deepEqual(B.allCards(b).filter(Boolean).sort(), before);
    }
  }
});

test("bac : les cartes mises de côté comptent dans la valeur, et ailleurs", () => {
  const b = { ...B.create({ cols: 2, rows: 1, sheets: 1, duplex: false }), slots: ["a", null], tray: ["c"] };
  const v = B.valuation(b, ctx({ prices: { a: 5, c: 30 }, qty: { a: 1, c: 1 }, rarity: { a: "Rare", c: "Rare" } }));
  assert.equal(v.owned, 2);
  assert.equal(v.value, 35);
  assert.equal(v.top.id, "c");
  // La page la plus chère ne regarde que les pochettes
  assert.equal(v.topPage.value, 5);
  // Une carte au bac d'un autre classeur est signalée, et inversement
  assert.deepEqual(B.elsewhere({ id: "m", slots: [null], tray: ["a"] }, [{ id: "o", name: "Autre", slots: [], tray: ["a"] }]), [{ id: "a", name: "Autre" }]);
});

test("bac : plafond sans perte, normalize borne une sauvegarde aberrante", () => {
  const n = B.MAX_TRAY;
  const full = { ...B.create({ cols: 1, rows: 1, sheets: 1, duplex: false }), slots: ["x"], tray: Array.from({ length: n }, (_, i) => "t" + i) };
  const r = B.toTray(full, [0]);
  assert.equal(r.slots[0], "x");
  assert.equal(r.tray.length, n);
  const huge = B.normalize({ ...full, tray: Array.from({ length: n + 50 }, (_, i) => "t" + i) });
  assert.equal(huge.tray.length, n);
});

test("résumé : liste des cartes possédées rangées dans un classeur (bac compris) ou encore à ranger", () => {
  const binders = [
    { id: "a", slots: ["s-1", null, "s-2", "x-9"], tray: ["s-3"] },
    { id: "b", slots: ["s-2", "s-4"], tray: [] },
  ];
  // Ordre de la collection conservé ; une carte rangée dans deux classeurs n'est comptée qu'une fois ;
  // le bac « mis de côté » compte comme rangé ; une pochette réservée à une carte non possédée (x-9) n'entre pas.
  assert.deepEqual(B.shelving(["s-4", "s-3", "s-1", "s-2", "s-5"], binders),
    { shelved: ["s-4", "s-3", "s-1", "s-2"], loose: ["s-5"] });
  assert.deepEqual(B.shelving({ "s-5": true, "s-1": true }, binders), { shelved: ["s-1"], loose: ["s-5"] });
  assert.deepEqual(B.shelving(["s-1"], []), { shelved: [], loose: ["s-1"] });
  assert.deepEqual(B.shelving([], binders), { shelved: [], loose: [] });
  assert.deepEqual(B.shelving(["s-1"], null), { shelved: [], loose: ["s-1"] });
});

test("cartes rangées : possédées présentes dans au moins un classeur, le reste est à ranger", () => {
  const a = { slots: ["x", null, "y", "z"], tray: ["w"] };
  const b = { slots: ["x", "v"], tray: [] };
  // x rangée deux fois ne compte qu'une fois ; z et v ne sont pas possédées ; w (bac) compte comme rangée
  assert.deepEqual(B.shelved({ x: true, y: true, w: true, u: true }, [a, b]), { owned: 4, shelved: 3, loose: 1 });
  assert.deepEqual(B.shelved(["x", "u"], [a]), { owned: 2, shelved: 1, loose: 1 });
  assert.deepEqual(B.shelved({ x: true }, []), { owned: 1, shelved: 0, loose: 1 });
  assert.deepEqual(B.shelved({}, [a]), { owned: 0, shelved: 0, loose: 0 });
  assert.deepEqual(B.shelved(null, [null, { slots: [], tray: undefined }]), { owned: 0, shelved: 0, loose: 0 });
});

/* ---------------- Lien de partage ---------------- */
const zlib = require("node:zlib");
test("partage : aller-retour du format, des couleurs et des cartes, sans données privées", () => {
  const b = B.normalize({ id: "b1", name: "Mon Kanto", cols: 3, rows: 3, sheets: 2, duplex: true, color: "#123456", pattern: B.PATTERNS[0],
    pageBg: { 0: "#abcdef" }, cover: "sv01-001", invested: 120, tray: ["sv01-009"], created: 5, updated: 9,
    slots: ["sv01-001", null, "sv01-003", ...Array(10).fill(null)] });
  const d = B.shareData(b, id => id === "sv01-001");
  assert.equal(d.o, "100", "le donneur possède la 1re carte seulement");
  assert.deepEqual(d.slots, ["sv01-001", null, "sv01-003"], "pochettes vides de fin retirées");
  const json = JSON.stringify(d);
  for (const prive of ["invested", "120", "sv01-009", "\"b1\"", "created"]) assert.ok(!json.includes(prive), `rien de privé : ${prive}`);
  const r = B.fromShare(JSON.parse(json), "neuf1");
  assert.equal(r.binder.id, "neuf1", "identifiant neuf");
  assert.deepEqual([r.binder.name, r.binder.cols, r.binder.rows, r.binder.sheets, r.binder.duplex, r.binder.color, r.binder.pattern, r.binder.cover],
    ["Mon Kanto", 3, 3, 2, true, "#123456", B.PATTERNS[0], "sv01-001"]);
  assert.deepEqual(r.binder.pageBg, { 0: "#abcdef" });
  assert.deepEqual(r.binder.slots.slice(0, 3), ["sv01-001", null, "sv01-003"]);
  assert.equal(r.binder.slots.length, B.capacity(r.binder));
  assert.deepEqual([r.binder.tray, r.binder.invested], [[], null]);
  assert.deepEqual([r.cards, r.owned], [2, 1]);
});
test("partage : un lien piégé ou abîmé est refusé ou nettoyé", () => {
  for (const bad of [null, "x", [], {}, { v: 2, slots: [] }, { v: 1, slots: "a" }]) assert.equal(B.fromShare(bad, "neuf1"), null, JSON.stringify(bad));
  assert.equal(B.fromShare({ v: 1, slots: [] }, "__proto__"), null, "identifiant réservé");
  assert.equal(B.fromShare({ v: 1, slots: Array(B.MAX_SHEETS * 2 * B.MAX_COLS * B.MAX_ROWS + 1).fill(null) }, "neuf1"), null, "trop de pochettes");
  const r = B.fromShare(JSON.parse('{"v":1,"n":"<img src=x onerror=alert(1)>' + "x".repeat(200) + '","c":99,"r":-4,"s":1e9,"k":"red;background:url(x)","bg":"javascript:alert(1)",' +
    '"p":"inconnu","pb":{"__proto__":"#fff","0":"url(x)"},"cv":"../../etc","slots":["sv01-001","<b>",42,{"a":1},"a b"],"o":"11111","__proto__":{"pollue":1}}'), "neuf1");
  assert.equal(r.binder.name.length, 60, "nom tronqué (l'affichage l'échappe)");
  assert.deepEqual([r.binder.cols, r.binder.rows], [B.MAX_COLS, 1], "dimensions bornées");
  assert.ok(r.binder.sheets <= B.MAX_SHEETS);
  assert.deepEqual([r.binder.color, r.binder.bg, r.binder.pattern, r.binder.cover], ["#ae321f", null, null, null], "couleurs et motif sûrs");
  assert.deepEqual(r.binder.pageBg, {});
  assert.deepEqual(r.binder.slots.filter(Boolean), ["sv01-001"], "seuls des identifiants de carte");
  assert.deepEqual([r.cards, r.owned], [1, 1]);
  assert.equal({}.pollue, undefined, "aucune pollution du prototype");
});
test("partage : base64url conforme, et un classeur de 360 pochettes tient dans un lien court", () => {
  const enc = new TextEncoder();
  for (const t of ["", "f", "fo", "foo", "foob", "fooba", "foobar", "é€🎴"]) {
    const e = B.toB64u(enc.encode(t));
    assert.equal(e, Buffer.from(t).toString("base64url"));
    assert.equal(new TextDecoder().decode(B.fromB64u(e)), t);
  }
  for (const bad of ["a", "ab=c", "a+b/", "abcde", 42]) assert.equal(B.fromB64u(bad), null, String(bad));
  const ids = Array.from({ length: 360 }, (_, i) => `sv${String(1 + (i % 9)).padStart(2, "0")}-${String(i + 1).padStart(3, "0")}`);
  const b = B.normalize({ id: "b1", name: "Grand", cols: 3, rows: 3, sheets: 20, duplex: true, slots: ids });
  const json = JSON.stringify(B.shareData(b, () => true));
  const lien = "z" + B.toB64u(zlib.deflateRawSync(json));
  assert.ok(lien.length < 2000, `lien de ${lien.length} caractères`);
  const r = B.fromShare(JSON.parse(zlib.inflateRawSync(B.fromB64u(lien.slice(1))).toString()), "neuf1");
  assert.deepEqual(r.binder.slots, ids);
  assert.deepEqual([r.cards, r.owned], [360, 360]);
});
test("partage : feuilleter un classeur reçu — états du donneur, sans lire la collection du lecteur", () => {
  const b = B.normalize({ id: "b1", name: "K", cols: 2, rows: 2, sheets: 1, duplex: false, slots: ["s-1", null, "s-3", "s-4"] });
  const r = B.fromShare(JSON.parse(JSON.stringify(B.shareData(b, id => id !== "s-3"))), "neuf1");
  assert.deepEqual(r.states, [{ id: "s-1", own: true, copy: 0 }, null, { id: "s-3", own: false, copy: -1 }, { id: "s-4", own: true, copy: 0 }]);
  assert.equal(r.states.length, r.binder.slots.length, "un état par pochette");
  const st = B.stats(r.binder.slots, { price: () => null, qty: () => 0 }, r.states);
  assert.deepEqual([st.owned, st.missing, st.value], [2, 1, 0], "statistiques du donneur, sans prix");
  // Masque absent, trop court, trop long ou hostile : rien n'est inventé
  assert.deepEqual(B.sharedStates(["a", "b"], undefined).map(s => s.own), [false, false]);
  assert.deepEqual(B.sharedStates(["a", "b"], "1").map(s => s.own), [true, false]);
  assert.deepEqual(B.sharedStates(["a"], "1111").map(s => s.own), [true]);
  assert.deepEqual(B.sharedStates(["a", null], { 0: "1" }), [{ id: "a", own: false, copy: -1 }, null]);
  assert.deepEqual(B.sharedStates("pas un tableau", "1"), []);
  const piege = B.fromShare({ v: 1, slots: ["s-1", "s-2"], o: "x1" }, "neuf1");
  assert.deepEqual(piege.states.slice(0, 2).map(s => s.own), [false, true]);
  assert.equal(piege.owned, 1);
});

test("imageKeys : les photos d'un classeur, et seulement les siennes", () => {
  const cles = ["pk.binderImg.b1.cover", "pk.binderImg.b1.bg", "pk.binderImg.b1.p0", "pk.binderImg.b1.p12",
    "pk.binderImg.b10.cover", "pk.binderImg.b1.", "pk.binderImgb1.cover", "pk.owned", null, 3];
  assert.deepEqual(B.imageKeys(cles, "b1"), ["pk.binderImg.b1.cover", "pk.binderImg.b1.bg", "pk.binderImg.b1.p0", "pk.binderImg.b1.p12"]);
  assert.deepEqual(B.imageKeys(cles, "b10"), ["pk.binderImg.b10.cover"], "« b1 » ne prend pas « b10 », ni l'inverse");
  assert.deepEqual(B.imageKeys(null, "b1"), []);
});

test("receiveShared : le même lien ajouté deux fois ne crée pas deux copies ; un homonyme différent prend « (2) »", () => {
  const recu = B.create({ id: "r", cols: 2, rows: 2, sheets: 1, name: "Mon Kanto", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } });
  assert.deepEqual(B.receiveShared([], recu), { same: null, name: "Mon Kanto" });
  const deja = { ...recu, id: "a" };
  assert.equal(B.receiveShared([deja], recu).same, deja, "rouvert : on l'a déjà");
  const renomme = { ...recu, id: "b", name: "Kanto à moi", color: "#106048" };
  assert.equal(B.receiveShared([renomme], recu).same, renomme, "nom et couleur changés : c'est le même classeur");
  assert.equal(B.receiveShared([renomme, deja], recu).same, deja, "parmi plusieurs : celui du même nom");
  const autre = { ...recu, id: "c", slots: ["sv01-002", "sv01-001", null, null] };
  assert.deepEqual(B.receiveShared([autre], recu), { same: null, name: "Mon Kanto (2)" }, "cartes déplacées : une nouvelle copie, nommée à part");
  assert.equal(B.receiveShared([autre, { ...autre, id: "d", name: "mon kanto (2) " }], recu).name, "Mon Kanto (3)", "noms comparés sans casse ni espaces");
  const vide = B.create({ id: "v", cols: 2, rows: 2, sheets: 1, name: "Vide", content: [], source: { kind: "pick" } });
  assert.equal(B.receiveShared([{ ...vide, id: "w" }], vide).same, null, "un classeur vide n'est jamais « identique »");
  const long = { ...recu, name: "x".repeat(60) };
  assert.ok(B.receiveShared([{ ...autre, name: "x".repeat(60) }], long).name.length <= 60);
});

test("noms tronqués à 60 : jamais un emoji coupé en deux (PostgreSQL refuserait toute la collection)", () => {
  const isole = s => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
  const nom = "x" + "😀".repeat(29);   // 59 unités UTF-16
  assert.equal(B.cutText(nom, 58), "x" + "😀".repeat(28) + "", "la paire n'est pas coupée");
  assert.ok(!isole(B.cutText(nom, 58)));
  assert.ok(!isole(B.normalize({ id: "n1", name: "x" + "😀".repeat(40), cols: 2, rows: 2, sheets: 1, slots: [] }).name), "normalize");
  assert.ok(!isole(B.create({ name: "x" + "😀".repeat(40), cols: 2, rows: 2, sheets: 1, content: [], source: { kind: "pick" } }).name), "create");
  const recu = B.create({ id: "r", cols: 2, rows: 2, sheets: 1, name: nom, content: ["sv01-001"], source: { kind: "pick" } });
  const autre = { ...recu, id: "o", slots: ["sv01-002", null, null, null] };
  const r = B.receiveShared([autre], recu);
  assert.ok(!isole(r.name) && r.name.endsWith(" (2)") && r.name.length <= 60, r.name);
  // Une feuille ajoutée à sa copie (mêmes cartes aux mêmes places) : c'est toujours le même classeur
  assert.ok(B.receiveShared([{ ...recu, id: "f", sheets: 3, slots: recu.slots.concat([null, null, null, null, null, null, null, null]) }], recu).same);
});

test("au-delà de 200 feuilles : aucune carte ne quitte le classeur (format réduit, recto seul, ajout, bac, création)", () => {
  const ids = n => Array.from({ length: n }, (_, i) => "c-" + i);
  const nb = b => b.slots.filter(Boolean).length + (b.tray || []).length;
  let b = B.create({ cols: 3, rows: 3, sheets: 1, autoFit: true, content: ids(450) });
  assert.equal(nb(B.resize(b, 1, 1, "keep").binder), 450, "format 1×1 : 450 gardées (avant : 400)");
  b = B.create({ cols: 2, rows: 2, sheets: 1, autoFit: true, content: ids(900) });
  assert.equal(nb(B.setDuplex(b, false)), 900, "recto seul : 900 gardées (avant : 800)");
  const plein = B.create({ cols: 2, rows: 2, sheets: 200, content: ids(1600) });
  assert.equal(B.append(plein, ids(20).map(x => x + "z")).slots.filter(Boolean).length, 1620, "ajout à un classeur plein");
  assert.equal(nb(B.emptyTray({ ...plein, tray: ["a", "b", "c", "d", "e"] })), 1605, "bac vidé dans un classeur plein");
  assert.equal(nb(B.create({ cols: 3, rows: 3, autoFit: true, content: ids(4000) })), 4000, "création (avant : 3 600)");
  // Après un aller-retour par le stockage ou la synchro, rien ne se perd non plus
  const grand = B.resize(B.create({ cols: 3, rows: 3, autoFit: true, content: ids(450) }), 1, 1, "keep").binder;
  assert.equal(nb(B.normalize(JSON.parse(JSON.stringify(grand)))), 450);
  // Un nombre de feuilles hostile (lien piégé) reste borné, et la saisie aussi
  assert.ok(B.fromShare({ v: 1, c: 12, r: 12, s: 1e9, slots: ["a"] }, "z1").binder.sheets <= B.MAX_SHEETS);
  assert.ok(B.normalize({ id: "h", cols: 2, rows: 2, sheets: 1e9, slots: [] }).sheets <= B.MAX_SHEETS);
  assert.equal(B.setSheets(B.create({ cols: 2, rows: 2, sheets: 3, content: [] }), 9999).sheets, B.MAX_SHEETS);

  // Pochettes vides à la fin (lien forgé) : n'agrandissent pas le classeur
  const forge = B.normalize({ id: "f", cols: 1, rows: 1, duplex: false, sheets: 1e9, slots: ["x"].concat(Array(57600).fill(null)) });
  assert.ok(forge.sheets <= B.MAX_SHEETS, "pochettes vides : au plus " + B.MAX_SHEETS + " feuilles (obtenu " + forge.sheets + ")");
  // Le nombre de feuilles annoncé est celui que la capacité retient
  const enUn = B.resize(B.create({ cols: 3, rows: 3, sheets: 1, content: ids(450) }), 1, 1, "keep").binder;
  const retour = B.resize(enUn, 3, 3, "keep").binder;
  assert.equal(retour.sheets, B.MAX_SHEETS, "retour en 3×3 : 200 feuilles annoncées (avant : 225 pour 200 réelles)");
  assert.equal(retour.sheets, B.normalize(JSON.parse(JSON.stringify(retour))).sheets, "feuilles stockées = feuilles relues");
  assert.equal(retour.slots.length, B.capacity(retour), "pochettes = capacité annoncée");
  const rv = B.setDuplex(B.setDuplex(B.create({ cols: 2, rows: 2, sheets: 1, content: ids(900) }), false), true);
  assert.equal(rv.slots.length, B.capacity(rv), "recto seul puis recto-verso : feuilles cohérentes");
  assert.equal(nb(rv), 900);
});

test("undoAppend : annuler un déplacement vers un autre classeur retire seulement les cartes posées par ce geste", () => {
  const o = B.create({ id: "b", cols: 3, rows: 3, sheets: 1, content: ids(8, "o") });   // 8 cartes sur 9 pochettes (recto-verso : 18)
  const p = B.append(o, ["x-1", "x-2", "x-3"]);
  const cible = { ...o, slots: p.slots, sheets: p.sheets };
  const back = B.undoAppend(cible, p.at, ["x-1", "x-2", "x-3"], o.sheets);
  assert.deepEqual(cardsOf(back), cardsOf(o), "le classeur cible retrouve exactement ses cartes");
  assert.equal(back.sheets, o.sheets, "et son nombre de feuilles");
  // Une carte posée par le geste a été déplacée/remplacée entre-temps (synchro) : on ne retire pas autre chose
  const change = { ...cible, slots: cible.slots.slice() };
  change.slots[p.at + 1] = "y-9";
  const back2 = B.undoAppend(change, p.at, ["x-1", "x-2", "x-3"], o.sheets);
  assert.ok(back2.slots.includes("y-9"), "une carte arrivée entre-temps reste");
  assert.ok(!back2.slots.includes("x-1") && !back2.slots.includes("x-3"));
  // Feuilles ajoutées par le geste : retirées si elles sont vides ; jamais en perdant une carte
  const plein = B.create({ id: "c", cols: 3, rows: 3, sheets: 1, duplex: false, content: ids(9, "p") });
  const q = B.append(plein, ids(5, "z"));
  assert.ok(q.sheets > plein.sheets, "le geste avait ajouté une feuille");
  const c2 = { ...plein, slots: q.slots, sheets: q.sheets };
  assert.equal(B.undoAppend(c2, q.at, ids(5, "z"), plein.sheets).sheets, plein.sheets);
  const garde = { ...c2, slots: c2.slots.slice() }; garde.slots[q.at + 4] = null; garde.slots[q.slots.length - 1] = "w-1";
  const r = B.undoAppend(garde, q.at, ids(5, "z"), plein.sheets);
  assert.ok(r.slots.includes("w-1"), "une carte rangée depuis dans la feuille ajoutée n'est pas perdue");
  // Classeur vide
  assert.equal(B.isEmpty(B.create({ id: "v", cols: 3, rows: 3, sheets: 1, content: [] })), true);
  assert.equal(B.isEmpty(o), false);
  assert.equal(B.isEmpty({ ...B.create({ id: "t", cols: 3, rows: 3, sheets: 1, content: [] }), tray: ["a"] }), false, "une carte dans le bac compte");
});

test("photos de classeur : exportées pour les classeurs présents seulement, images encodées seulement", () => {
  const binders = { b1: { ...B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "A", content: [], source: { kind: "pick" } }), bg: "img" } };
  const store = {
    "pk.binderImg.b1.cover": "data:image/jpeg;base64,AAAA",
    "pk.binderImg.b1.bg": JSON.stringify("data:image/png;base64,BBBB"),   // valeur JSON entre guillemets : comprise
    "pk.binderImg.b1.p2": "https://exemple.test/espion.png",              // adresse distante : jamais
    "pk.binderImg.b1.autre": "data:image/png;base64,CCCC",                // partie inconnue : jamais
    "pk.binderImg.b10.cover": "data:image/png;base64,DDDD",               // « b1 » ne prend pas « b10 »
    "pk.binderImg.zz.cover": "data:image/png;base64,EEEE",                // classeur absent : orpheline, ignorée
  };
  assert.deepEqual(B.exportPhotos(binders, Object.keys(store), k => store[k]),
    { b1: { cover: "data:image/jpeg;base64,AAAA", bg: "data:image/png;base64,BBBB" } });
  assert.deepEqual(B.exportPhotos({}, Object.keys(store), k => store[k]), {});
  // Fond repassé en couleur : sa photo reste sur l'appareil mais ne part pas dans le fichier
  assert.deepEqual(B.exportPhotos({ b1: { ...binders.b1, bg: "#ffffff" } }, Object.keys(store), k => store[k]), { b1: { cover: "data:image/jpeg;base64,AAAA" } });
  // Image démesurée (fichier fabriqué) : jamais exportée ni récupérée
  const enorme = "data:image/png;base64," + "A".repeat(1600000);
  assert.deepEqual(B.exportPhotos(binders, ["pk.binderImg.b1.cover"], () => enorme), {});
  assert.deepEqual(B.photosARecuperer({ b1: { bg: enorme } }, binders, binders, () => false), []);
});

test("photos de classeur : récupérées sans jamais écraser une photo locale ni défaire un choix", () => {
  const fichier = { a: { ...B.create({ id: "a", cols: 3, rows: 3, sheets: 2, name: "A", content: [], source: { kind: "pick" } }), color: "#123456", bg: "img", pageBg: { 1: "img" } } };
  const photos = { a: { cover: "data:image/jpeg;base64,AAAA", bg: "data:image/png;base64,BBBB", p1: "data:image/png;base64,CCCC" },
    zz: { cover: "data:image/png;base64,DDDD" } };
  const rien = () => false;
  // Appareil vierge (classeur arrivé par l'import) : tout revient ; un classeur absent : rien
  assert.deepEqual(B.photosARecuperer(photos, fichier, fichier, rien).map(p => p.part), ["cover", "bg", "p1"]);
  // Classeur déjà là (synchro) sans photos : elles reviennent
  const local = { a: { ...fichier.a } };
  assert.equal(B.photosARecuperer(photos, fichier, local, rien).length, 3);
  // Photo locale : jamais écrasée
  assert.deepEqual(B.photosARecuperer(photos, fichier, local, (id, part) => part === "cover").map(p => p.part), ["bg", "p1"]);
  // Couverture retirée au profit d'une couleur, fond et page repassés en couleur : rien ne revient
  const choisi = { a: { ...fichier.a, color: "#ff0000", bg: "#ffffff", pageBg: {} } };
  assert.deepEqual(B.photosARecuperer(photos, fichier, choisi, rien), []);
  // Données piégées
  assert.deepEqual(B.photosARecuperer({ a: { cover: "javascript:alert(1)", p1: 42, ["__proto__"]: "data:image/png;base64,A" } }, fichier, fichier, rien), []);
  assert.deepEqual(B.photosARecuperer(null, fichier, fichier, rien), []);
  assert.deepEqual(B.photosARecuperer([], fichier, fichier, rien), []);
  assert.deepEqual(B.photosARecuperer(photos, undefined, fichier, rien).map(p => p.part), ["bg", "p1"], "sans classeur dans le fichier : couverture non reprise");
});

test("« Retirer l'image » ne vise que la portée choisie (couverture, tout le classeur, une page)", () => {
  const b = { ...B.create({ id: "a", cols: 3, rows: 3, sheets: 2, name: "A", content: [], source: { kind: "pick" } }), bg: "img", pageBg: { 0: "img", 1: "#123456" } };
  const fige = JSON.stringify(b);
  const cov = B.removeImage(b, "cover", 0);
  assert.equal(cov.part, "cover");
  assert.equal(cov.binder.bg, "img", "le fond en photo reste");
  assert.deepEqual(cov.binder.pageBg, { 0: "img", 1: "#123456" });
  const ins = B.removeImage(b, "inside", 0);
  assert.equal(ins.part, "bg");
  assert.equal(ins.binder.bg, null);
  assert.deepEqual(ins.binder.pageBg, { 0: "img", 1: "#123456" }, "les photos de page restent");
  const p0 = B.removeImage(b, "page", 0);
  assert.equal(p0.part, "p0");
  assert.equal(p0.binder.bg, "img");
  assert.deepEqual(p0.binder.pageBg, { 1: "#123456" });
  // Page en couleur : la couleur reste, seule la partie p1 est visée
  const p1 = B.removeImage(b, "page", 1);
  assert.equal(p1.part, "p1");
  assert.deepEqual(p1.binder.pageBg, { 0: "img", 1: "#123456" });
  // Fond en couleur : inchangé
  assert.equal(B.removeImage({ ...b, bg: "#ffffff" }, "inside", 0).binder.bg, "#ffffff");
  assert.equal(JSON.stringify(b), fige, "le classeur reçu n'est pas modifié");
});

test("déplacer une page : cartes, couleurs et photos de page suivent le même ordre", () => {
  assert.deepEqual(B.pageOrder(4, 0, 2), [1, 2, 0, 3]);
  assert.deepEqual(B.pageOrder(4, 3, 1), [0, 3, 1, 2]);
  assert.deepEqual(B.pageOrder(3, 1, 1), [0, 1, 2]);
  assert.deepEqual(B.pageOrder(3, 0, 5), [0, 1, 2], "hors limites : rien ne bouge");
  // Couleurs : permutées sur les faces existantes ; au-delà (face masquée), gardées
  assert.deepEqual(B.movePageBg({ 0: "img", 2: "#111111", 7: "img" }, 4, 0, 2), { 1: "#111111", 2: "img", 7: "img" });
  assert.deepEqual(B.movePageBg(null, 4, 0, 2), {});
  // Photos : la photo de la page 1 part en 3, celle de la page 3 en 2 ; la page 4 et les faces au-delà n'y touchent pas
  const mem = () => { const m = new Map(); return { m, get: k => m.has(k) ? m.get(k) : null, set: (k, v) => (m.set(k, v), true), remove: k => m.delete(k) }; };
  const st = mem(), k = i => "pk.binderImg.a.p" + i;
  st.m.set(k(0), "A"); st.m.set(k(2), "C"); st.m.set(k(3), "D"); st.m.set(k(9), "Z"); st.m.set("pk.binderImg.a.cover", "K");
  assert.equal(B.movePhotos(st, "a", 4, 0, 2), true);
  assert.deepEqual(Object.fromEntries(st.m), { [k(1)]: "C", [k(2)]: "A", [k(3)]: "D", [k(9)]: "Z", "pk.binderImg.a.cover": "K" });
  // Le chemin inverse (« Annuler ») remet tout en place
  assert.equal(B.movePhotos(st, "a", 4, 2, 0), true);
  assert.deepEqual(Object.fromEntries(st.m), { [k(0)]: "A", [k(2)]: "C", [k(3)]: "D", [k(9)]: "Z", "pk.binderImg.a.cover": "K" });
  // Écriture refusée (stockage plein) : rien n'est perdu ni déplacé
  const plein = mem(); plein.m.set(k(0), "A"); plein.m.set(k(1), "B");
  let n = 0; const set = plein.set; plein.set = (kk, v) => (++n === 2 ? false : set(kk, v));
  assert.equal(B.movePhotos(plein, "a", 3, 0, 1), false);
  assert.deepEqual(Object.fromEntries(plein.m), { [k(0)]: "A", [k(1)]: "B" });
});

test("photos qu'une couleur masquerait : fond et pages (tout le classeur), une page, jamais la couverture", () => {
  const b = { bg: "img", pageBg: { 0: "img", 2: "#123456", 3: "img" } };
  assert.deepEqual(B.photosMasquees(b, "inside"), { fond: true, pages: [0, 3] });
  assert.deepEqual(B.photosMasquees(b, "page", 3), { fond: false, pages: [3] });
  assert.deepEqual(B.photosMasquees(b, "page", 2), { fond: false, pages: [] });
  assert.deepEqual(B.photosMasquees(b, "cover"), { fond: false, pages: [] });
  assert.deepEqual(B.photosMasquees({ bg: "#fff" }, "inside"), { fond: false, pages: [] });
  assert.deepEqual(B.photosMasquees(null, "inside"), { fond: false, pages: [] });
  assert.equal(B.photosMasqueesTexte(B.photosMasquees(b, "inside")), "la photo de fond et les photos de 2 pages");
  assert.equal(B.photosMasqueesTexte({ fond: false, pages: [4] }), "la photo de la page 5");
  assert.equal(B.photosMasqueesTexte({ fond: true, pages: [] }), "la photo de fond");
  assert.equal(B.photosMasqueesTexte({ fond: false, pages: [] }), "");
});

test("« Annuler » : les marques photo (« img ») suivent le classeur actuel, les couleurs de page reviennent", () => {
  const avant = { id: "a", name: "A", color: "#111111", bg: "#222222", pageBg: { 0: "#333333", 1: "img" }, slots: ["x"] };
  const pile = B.pushUndo([], avant, 10);
  // Depuis l'instantané : photo posée sur la page 0, photo de la page 1 retirée (gestes sans instantané)
  const courant = { ...avant, slots: ["y"], pageBg: { 0: "img" } };
  const r = B.popUndo(pile, courant);
  assert.deepEqual(r.state.slots, ["x"], "la disposition revient");
  assert.deepEqual(r.state.pageBg, { 0: "img" }, "photo posée gardée, photo retirée non rappelée");
  // Sans photo : les couleurs de page de l'instantané reviennent comme avant
  const r2 = B.popUndo(B.pushUndo([], { ...avant, pageBg: { 0: "#333333" } }, 10), { ...avant, pageBg: { 0: "#444444" } });
  assert.deepEqual(r2.state.pageBg, { 0: "#333333" });
  // Page en photo dans l'instantané, couleur acceptée depuis : la couleur actuelle reste (pas le fond du classeur)
  const r3 = B.popUndo(B.pushUndo([], { ...avant, pageBg: { 1: "img" } }, 10), { ...avant, pageBg: { 1: "#555555" } });
  assert.deepEqual(r3.state.pageBg, { 1: "#555555" });
});

test("supprimer un classeur : la question annonce ses photos affichées, jamais celles d'un autre classeur", () => {
  const png = c => "data:image/png;base64," + c.repeat(4);
  const st = { "pk.binderImg.b1.cover": png("A"), "pk.binderImg.b1.bg": png("B"), "pk.binderImg.b1.p0": png("C"), "pk.binderImg.b10.cover": png("D") };
  const lire = k => st[k], keys = Object.keys(st);
  const base = "Supprimer le classeur « Mon classeur » ? Tes cartes restent dans ta collection.";
  const b = { id: "b1", name: "Mon classeur", bg: "img", pageBg: { 0: "img" } };
  assert.equal(B.questionSuppression(b, keys, lire), base + "\n\nSes 3 photos seront effacées de cet appareil. Pour les garder : Annuler, puis exporte d'abord ta sauvegarde.");
  // Fond et page passés en couleur : seule la couverture s'affiche encore
  assert.equal(B.questionSuppression({ ...b, bg: "#ffffff", pageBg: {} }, keys, lire), base + "\n\nSa photo sera effacée de cet appareil. Pour la garder : Annuler, puis exporte d'abord ta sauvegarde.");
  // Aucune photo (b10 ne compte pas pour b1) : le texte d'avant, à l'identique
  assert.equal(B.questionSuppression({ id: "b1", name: "Mon classeur" }, ["pk.binderImg.b10.cover"], lire), base);
});

test("supprimer un classeur : une photo (singulier), JSON entre guillemets, photo masquée non comptée, « b10 » à part", () => {
  const png = "data:image/png;base64,AAAA";
  const b = { id: "b1", name: "N", bg: "#ffffff" };
  const st = { "pk.binderImg.b1.p0": JSON.stringify(png), "pk.binderImg.b1.bg": png, "pk.binderImg.b10.cover": png, "pk.binderImg.b10.bg": png };
  const lire = k => st[k], keys = Object.keys(st);
  // Fond et page passés en couleur : rien d'affiché, rien d'annoncé
  assert.doesNotMatch(B.questionSuppression(b, keys, lire), /photo/);
  assert.match(B.questionSuppression({ ...b, pageBg: { 0: "img" } }, keys, lire), /\n\nSa photo sera effacée de cet appareil\./);
  assert.match(B.questionSuppression({ id: "b10", name: "N", bg: "img" }, keys, lire), /\n\nSes 2 photos seront effacées/);
});

test("historique des classeurs dans la sauvegarde : jours ajoutés sans rien écraser, fichier non fiable filtré", () => {
  const binders = { a: { id: "a" }, b: { id: "b" } };
  const local = { a: { days: [{ d: "2026-12-27", v: 10, mk: 0, ch: 0 }], snap: { d: "2026-12-28", cards: { "sv01-001": [500, 1] } }, prev: null } };
  const fichier = {
    a: { days: [{ d: "2026-12-20", v: 8, mk: 1, ch: 0 }, { d: "2026-12-27", v: 999 }, { d: "2026-12-28", v: 5 }, { d: "pas-une-date", v: 1 }, { d: "2026-12-21", v: -1 }, { d: "2026-12-22", v: "3" }, null],
      snap: { d: "2026-12-26", cards: { "sv01-001": [450, 1], "constructor": [1, 1], "x": "cassé" } } },
    b: { days: [{ d: "2026-12-25", v: 3, mk: "x", ch: 2 }] },
    zz: { days: [{ d: "2026-12-25", v: 3 }] },   // classeur absent de l'appareil
    constructor: { days: [{ d: "2026-12-25", v: 3 }] },
  };
  const r = B.importHistory(local, fichier, "2026-12-28", binders);
  assert.deepEqual(r.hists.a.days, [{ d: "2026-12-20", v: 8, mk: 1, ch: 0 }, { d: "2026-12-27", v: 10, mk: 0, ch: 0 }], "le jour de l'appareil garde sa valeur ; invalides, aujourd'hui et futurs écartés");
  assert.deepEqual(r.hists.a.snap, local.a.snap, "aujourd'hui reste celui de l'appareil");
  assert.deepEqual(r.hists.a.prev, { d: "2026-12-26", cards: { "sv01-001": [450, 1] } }, "point de comparaison repris, nettoyé");
  assert.deepEqual(r.hists.b.days, [{ d: "2026-12-25", v: 3, mk: 0, ch: 2 }]);
  assert.equal("zz" in r.hists, false); assert.equal(Object.prototype.hasOwnProperty.call(r.hists, "constructor"), false);
  assert.deepEqual([r.classeurs, r.jours], [2, 2]);
  // Réimporter : rien de nouveau
  assert.equal(B.importHistory(r.hists, fichier, "2026-12-28", binders).classeurs, 0);
  // Le calcul suivant ne plante pas, même sur un relevé hostile déjà enregistré
  const hostile = { days: [], snap: { d: "2026-12-27", cards: { "constructor": [1, 1] } } };
  assert.doesNotThrow(() => B.record(hostile, "2026-12-28", { "sv01-001": [5, 1] }));
  assert.doesNotThrow(() => B.record({ snap: { d: "2026-12-27" } }, "2026-12-28", { "sv01-001": [5, 1] }));
  assert.ok(B.evolution(B.record(r.hists.a, "2026-12-28", { "sv01-001": [5, 1] }), "2026-12-28", 7));
  // Export : les classeurs existants seulement
  assert.deepEqual(Object.keys(B.exportHistory({ a: local.a, zz: {} }, binders)), ["a"]);
  assert.deepEqual(B.importHistory(local, "n'importe quoi", "2026-12-28", binders), { hists: local, classeurs: 0, jours: 0 });
});

test("historique des classeurs importé : les Zarbi « ! » et « ? » (exu-!, exu-?) restent dans le point de comparaison", () => {
  const snap = { d: "2026-12-26", cards: { "exu-!": [300, 1], "exu-?": [200, 1] } };
  const r = B.importHistory({}, { a: { days: [{ d: "2026-12-26", v: 5 }], snap } }, "2026-12-28", { a: { id: "a" } });
  assert.deepEqual(r.hists.a.prev, snap);
});

test("historique des classeurs importé : une date impossible est écartée", () => {
  const r = B.importHistory({}, { a: { days: [{ d: "0000-99-99", v: 1 }, { d: "2026-02-30", v: 1 }, { d: "2026-02-28", v: 2 }] } }, "2026-12-28", { a: {} });
  assert.deepEqual(r.hists.a.days.map(x => x.d), ["2026-02-28"]);
});


// Changer le « Prix de référence » n'est pas une variation de marché (avant : passer de la moyenne 30 j au plus
// bas inscrivait une baisse « marché » inventée, reprise dans 7 j / 30 j / 1 an — architecte + avocat)
test("historique de classeur : un changement de mode de prix n'invente ni marché ni évolution", () => {
  let h = B.record(null, "2026-12-01", { a: [10, 2] }, undefined, "avg30");
  assert.equal(h.snap.mode, "avg30");
  h = B.record(h, "2026-12-02", { a: [4, 2], b: [3, 1] }, undefined, "low");
  const j = h.days.at(-1);
  assert.deepEqual([j.v, j.mk, j.ch, j.rf], [11, 0, 3, -12]);   // carte ajoutée le même jour : toujours comptée
  // 2e relevé le même jour : le saut est retrouvé (le relevé de la veille n'a pas été réécrit)
  h = B.record(h, "2026-12-02", { a: [4, 2], b: [3, 1] }, undefined, "low");
  assert.deepEqual([h.days.at(-1).mk, h.days.at(-1).rf], [0, -12]);
  assert.equal(h.prev.mode, "avg30");
  assert.equal(h.prev.cards.a[0], 1000);
  const e = B.evolution(h, "2026-12-02", 7);
  assert.deepEqual([e.delta, e.market, e.cards], [3, 0, 3]);
  // Le lendemain, même mode : une vraie baisse est bien du marché
  h = B.record(h, "2026-12-03", { a: [3, 2], b: [3, 1] }, undefined, "low");
  assert.deepEqual([h.days.at(-1).mk, h.days.at(-1).rf], [-2, undefined]);
  assert.deepEqual(B.evolution(h, "2026-12-03", 7), { from: "2026-12-01", full: false, delta: 1, market: -2, cards: 3 });
});

test("historique de classeur : même mode, ou relevé ancien sans mode → calcul inchangé", () => {
  const base = B.record(null, "2026-12-01", { a: [10, 2] });
  assert.equal("mode" in base.snap, false);
  for (const avant of [base, B.record(null, "2026-12-01", { a: [10, 2] }, undefined, "low")]) {
    const h = B.record(avant, "2026-12-02", { a: [4, 2] }, undefined, "low");
    assert.deepEqual([h.days.at(-1).mk, h.days.at(-1).rf], [-12, undefined]);
    assert.equal(B.evolution(h, "2026-12-02", 7).delta, -12);
  }
  // Carte retirée le jour du changement : comptée à son ancien prix connu, sans saut
  const h = B.record(B.record(null, "2026-12-01", { a: [10, 1], b: [5, 1] }, undefined, "avg30"), "2026-12-02", { a: [4, 1] }, undefined, "low");
  assert.deepEqual([h.days.at(-1).mk, h.days.at(-1).ch, h.days.at(-1).rf], [0, -5, -6]);
  assert.equal(B.evolution(h, "2026-12-02", 7).delta, -5);
});

test("historique de classeur : le mode et le saut survivent à l'export / import", () => {
  let h = B.record(null, "2026-12-01", { "sv01-001": [10, 2] }, undefined, "avg30");
  h = B.record(h, "2026-12-02", { "sv01-001": [4, 2] }, undefined, "low");
  const fichier = JSON.parse(JSON.stringify(B.exportHistory({ a: h }, { a: {} })));
  fichier.a.snap.mode = "<img onerror=x>";   // mode trafiqué : écarté, le relevé reste
  const r = B.importHistory({}, fichier, "2026-12-05", { a: {} });
  assert.equal(r.hists.a.days.at(-1).rf, -12);
  assert.equal(B.evolution(r.hists.a, "2026-12-05", 7).delta, 0);
  assert.equal(r.hists.a.prev.d, "2026-12-02");
  assert.equal("mode" in r.hists.a.prev, false);
  const r2 = B.importHistory({}, JSON.parse(JSON.stringify({ a: h })), "2026-12-05", { a: {} });
  assert.equal(r2.hists.a.prev.mode, "low");
  // Relevé suivant en « low » après import : pas de saut ; en « avg30 » : saut, pas de marché
  assert.equal(B.record(r2.hists.a, "2026-12-05", { "sv01-001": [4, 2] }, undefined, "low").days.at(-1).rf, undefined);
  const x = B.record(r2.hists.a, "2026-12-05", { "sv01-001": [9, 2] }, undefined, "avg30").days.at(-1);
  assert.deepEqual([x.mk, x.rf], [0, 10]);
});

test("historique de classeur : aller-retour de mode, changements répétés et retrait partiel restent cohérents", () => {
  const avg = { a: [10, 2], b: [5, 1] }, low = { a: [4, 2], b: [2, 1] };
  const h1 = B.record(null, "2026-12-01", avg, undefined, "avg30");
  // Mode changé puis revenu le même jour : aucune trace du saut
  const retour = B.record(B.record(h1, "2026-12-02", low, undefined, "low"), "2026-12-02", avg, undefined, "avg30");
  assert.deepEqual(retour.days.at(-1), { d: "2026-12-02", v: 25, mk: 0, ch: 0 });
  assert.equal(retour.snap.mode, "avg30");
  // Plusieurs changements sur la période : les sauts se cumulent et l'évolution reste nulle
  let h = h1;
  for (const [d, c, m] of [["02", low, "low"], ["03", avg, "avg30"], ["04", low, "low"]]) h = B.record(h, "2026-12-" + d, c, undefined, m);
  assert.deepEqual(h.days.map(x => x.rf), [undefined, -15, 15, -15]);
  assert.deepEqual(B.evolution(h, "2026-12-04", 30), { from: "2026-12-01", full: false, delta: 0, market: 0, cards: 0 });
  // Un exemplaire sur deux retiré le jour du changement : v(veille) + mk + ch + rf = v(jour)
  const j = B.record(h1, "2026-12-02", { a: [4, 1], b: [2, 1] }, undefined, "low").days.at(-1);
  assert.deepEqual([j.v, j.mk, j.ch, j.rf], [6, 0, -4, -15]);
  assert.equal(h1.days.at(-1).v + j.mk + j.ch + j.rf, j.v);
});

test("historique de classeur importé : un saut « rf » illisible est ignoré", () => {
  const days = [1, "-12", Infinity, null, 2e9].map((rf, i) => ({ d: "2026-12-0" + (i + 1), v: 1, rf }));
  const r = B.importHistory({}, { a: { days } }, "2026-12-28", { a: {} });
  assert.deepEqual(r.hists.a.days.map(x => x.rf), [1, undefined, undefined, undefined, undefined]);
});
