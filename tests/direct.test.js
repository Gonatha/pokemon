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
test("liste : la plus chère d'abord, sans prix à la fin", () => {
  assert.deepEqual(D.sortSeen([{ t: 1, value: null }, { t: 2, value: 3 }, { t: 3, value: 8 }]).map((x) => x.t), [3, 2, 1]);
});
