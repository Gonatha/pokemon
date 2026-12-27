// « Prix en direct » : logique pure de l'affichage (js/direct.js). Lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../js/direct.js");
const eur = (v) => v.toFixed(2).replace(".", ",") + " €";

test("étiquette : en attente, sans prix, prix simple", () => {
  assert.equal(D.priceTag([undefined], eur).text, "…");
  assert.equal(D.priceTag([], eur).text, "…");
  assert.equal(D.priceTag([null], eur).text, "—");
  assert.deepEqual(D.priceTag([5], eur), { text: "5,00 €", short: "5,00 €", value: 5, range: false });
});
test("étiquette : éditions aux prix différents = fourchette, jamais un prix au hasard", () => {
  assert.deepEqual(D.priceTag([0.26, 5.08], eur), { text: "0,26 – 5,08 €", short: "dès 0,26 €", value: 0.26, range: true });
  assert.equal(D.priceTag([5.08, 0.26], eur).value, 0.26, "la valeur comptée est la plus prudente");
  assert.equal(D.priceTag([0.1, 0.2], eur).text, "0,10 €", "écart négligeable");
  assert.equal(D.priceTag([3, undefined], eur).text, "…", "une édition encore inconnue : on attend");
  assert.equal(D.priceTag([3, null], eur).text, "3,00 €");
});
test("carte la plus chère : au moins deux prix, pas d'égalité", () => {
  assert.equal(D.topKey([{ key: 1, value: 2 }, { key: 2, value: 9 }, { key: 3, value: null }]), 2);
  assert.equal(D.topKey([{ key: 1, value: 2 }]), null);
  assert.equal(D.topKey([{ key: 1, value: 2 }, { key: 2, value: 2 }]), null);
});
test("résumé : nombre, somme, « dès » s'il reste une fourchette", () => {
  assert.equal(D.summary([], eur), "");
  assert.equal(D.summary([{ value: null }], eur), "1 carte");
  assert.equal(D.summary([{ value: 1.1 }, { value: 2.2 }], eur), "2 cartes · 3,30 €");
  assert.equal(D.summary([{ value: 1, range: true }, { value: 2 }], eur), "2 cartes · dès 3,00 €");
});
test("tout ajouter : ni édition à choisir, ni carte déjà possédée, ni déjà ajoutée", () => {
  const l = [{ id: "a", ids: ["a"] }, { id: "b", ids: ["b", "b2"] }, { id: "c", ids: ["c"] }, { id: "d", ids: ["d"], added: true }];
  assert.deepEqual(D.toAdd(l, (id) => id === "c").map((x) => x.id), ["a"]);
});
test("vidéo vers écran : « cover » centré ; étiquette toujours entière", () => {
  assert.deepEqual(D.cover(1920, 1080, 300, 400), { k: 400 / 1080, x: (300 - 1920 * 400 / 1080) / 2, y: 0 });
  assert.equal(D.keepIn(5, 60, 300), 32); assert.equal(D.keepIn(299, 60, 300), 268); assert.equal(D.keepIn(150, 60, 300), 150);
});
const vues = (s) => s.rows().map((x) => x.ids.join("/") + (x.picked ? "!" : ""));
test("séance : une ligne par carte, ordre d'arrivée, deux exemplaires à l'écran = une ligne qui répond aux deux", () => {
  const s = D.session(), ecran = new Set([1, 2, 3]);
  assert.equal(s.note({ key: 1, id: "a", ids: ["a"] }, null, ecran), true);
  s.note({ key: 2, id: "b", ids: ["b"] }, null, ecran);
  assert.equal(s.note({ key: 3, id: "a", ids: ["a"] }, null, ecran), false);
  assert.deepEqual(vues(s), ["a", "b"]);
  assert.equal(s.row(1), s.row(3));
  // l'un des deux exemplaires hésite : la ligne prend le doute une fois, sans osciller à chaque image
  assert.equal(s.note({ key: 3, id: "a", ids: ["a", "a2"] }, null, ecran), true);
  assert.equal(s.note({ key: 1, id: "a", ids: ["a"] }, null, ecran), false);
  assert.equal(s.note({ key: 3, id: "a2", ids: ["a2", "a"] }, null, ecran), false);
});
test("séance : fiche ouverte, la carte affichée ne change jamais toute seule ; un doute demande l'édition", () => {
  const s = D.session(); s.note({ key: 1, id: "a", ids: ["a"] }, null, new Set([1]));
  const r = s.row(1);
  s.note({ key: 1, id: "b", ids: ["b"] }, r, new Set([1]));
  assert.equal(r.id, "a"); assert.deepEqual(r.ids, ["a", "b"]);
});
test("séance : édition choisie, carte perdue puis revue : toujours une seule ligne, choix gardé", () => {
  const s = D.session(); s.note({ key: 1, id: "a", ids: ["a", "b"] }, null, new Set([1]));
  s.pick(s.row(1), "b");
  s.note({ key: 2, id: "a", ids: ["a", "b"] }, null, new Set([2]));
  s.note({ key: 3, id: "a", ids: ["a"] }, null, new Set([3]));
  assert.deepEqual(vues(s), ["b!"]);
  // la carte tranchée est à l'écran ET une autre, sûre, à côté : ce sont bien deux cartes
  s.note({ key: 4, id: "a", ids: ["a"] }, null, new Set([3, 4]));
  assert.deepEqual(vues(s), ["b!", "a"]);
});
test("séance : une première lecture fausse n'est pas retenue contre la vraie carte", () => {
  const s = D.session(); s.note({ key: 1, id: "mew", ids: ["mew"] }, null, new Set([1]));
  s.note({ key: 1, id: "pika", ids: ["pika"] }, null, new Set([1]));
  const r = s.row(1); r.added = r.picked = true;
  s.note({ key: 2, id: "mew", ids: ["mew"] }, null, new Set([2]));
  assert.deepEqual(vues(s), ["pika!", "mew"]);
  s.drop(r); assert.equal(s.refused({ id: "mew" }), false);
});
test("séance : fiche ouverte pendant une fusion : elle suit la ligne qui reste", () => {
  const s = D.session(), e = new Set([1, 2]);
  s.note({ key: 1, id: "c", ids: ["c"] }, null, e); s.note({ key: 2, id: "b", ids: ["b"] }, null, e);
  const open = s.row(2);
  s.note({ key: 1, id: "b", ids: ["b"] }, open, e);
  assert.ok(s.rows().includes(open)); assert.equal(s.row(1), open);
  // l'autre ligne était déjà ajoutée : c'est elle qui reste, et la fiche est renvoyée vers elle
  s.note({ key: 3, id: "d", ids: ["d"] }, null, new Set([3])); const d = s.row(3); d.added = d.picked = true;
  s.note({ key: 4, id: "e", ids: ["e", "f"] }, null, new Set([4])); const f = s.row(4);
  f.ids = ["e", "f", "d"]; assert.equal(s.pick(f, "d"), d); assert.equal(f.into, d);
});
test("séance : changer d'édition repose la question avec les mêmes éditions", () => {
  const s = D.session(); s.note({ key: 1, id: "a", ids: ["a", "b"] }, null, new Set([1]));
  const r = s.pick(s.row(1), "b"); s.unpick(r);
  assert.deepEqual(r.ids.slice().sort(), ["a", "b"]); assert.equal(s.pick(r, "a").id, "a");
});
test("séance : deux lignes devenues la même carte fusionnent, « Tout ajouter » ne la compte qu'une fois", () => {
  const s = D.session(), e = new Set([1, 2]);
  s.note({ key: 1, id: "b", ids: ["b"] }, null, e); s.note({ key: 2, id: "c", ids: ["c", "d"] }, null, e);
  s.note({ key: 2, id: "b", ids: ["b"] }, null, e);
  assert.deepEqual(vues(s), ["b"]); assert.equal(s.row(1), s.row(2));
  assert.equal(D.toAdd([{ id: "b", ids: ["b"] }, { id: "b", ids: ["b"] }], () => false).length, 1);
});
test("séance : « × » écarte la carte et ses rééditions, même après un choix", () => {
  const s = D.session(); s.note({ key: 1, id: "a", ids: ["a", "b"] }, null, new Set([1]));
  assert.deepEqual(s.drop(s.pick(s.row(1), "b")), [1]);
  assert.ok(s.refused({ id: "a" }) && s.refused({ id: "z", alts: [{ id: "b" }] }) && !s.refused({ id: "c", alts: [] }));
  assert.equal(s.rows().length, 0);
});
