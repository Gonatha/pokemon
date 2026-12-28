// Chargement fluide des vignettes : règles pures (js/images.js). Lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../js/images.js");

test("besoinHD : seulement si la petite image (245 px) serait agrandie", () => {
  assert.equal(I.besoinHD(180, 3), true, "téléphone");
  assert.equal(I.besoinHD(200, 1), false, "écran standard");
  assert.equal(I.besoinHD(58, 3), false, "miniature sur téléphone");
  assert.equal(I.besoinHD(0, 3), false, "pas encore mise en page");
});

test("les petites images visibles passent avant les autres, sans jamais tout bloquer", () => {
  assert.equal(I.placesHD(0, 0), 3);
  assert.equal(I.placesHD(0, 2), 1, "une image qui ne répond pas ne bloque pas le net");
  assert.equal(I.placesHD(3, 2), 0, "jamais négatif");
  assert.equal(I.placesProches(0, 0), 8);
  assert.equal(I.placesProches(1, 4), 2);
  assert.equal(I.placesProches(8, 4), 0);
});

test("attenteCalme : 150 ms sans défiler, 700 ms au plus si on défile sans s'arrêter", () => {
  assert.equal(I.attenteCalme(1000, 1000, 1000), 150);
  assert.equal(I.attenteCalme(1160, 1000, 1000), 0);
  assert.equal(I.attenteCalme(1690, 1690, 1000), 10, "défilement continu depuis 690 ms");
  assert.equal(I.attenteCalme(2000, 2000, 1000), 0);
});

test("prise d'avance : la suite d'abord, et seulement les petites images légères", () => {
  assert.deepEqual(I.ordreAvance(["a", "b", "c", "d"], 2), ["c", "d", "a", "b"]);
  assert.equal(I.avanceUtile("https://assets.tcgdex.net/fr/sv/sv01/001/low.webp"), true);
  assert.equal(I.avanceUtile("https://images.scrydex.com/pokemon/sm35-1/small"), true);
  assert.equal(I.avanceUtile("https://assets.tcgdex.net/fr/sv/sv01/001/high.webp"), false);
  assert.equal(I.avanceUtile("https://images.pokemontcg.io/sm35/1.png"), false);
  assert.equal(I.avanceUtile(undefined), false);
});

test("laisserPasser : rend la main tout de suite quand rien n'est attendu", async () => {
  const t = Date.now(); await I.laisserPasser(); assert.ok(Date.now() - t < 80);
});

test("equivalentes : une taille au moins aussi grande déjà rangée suffit, jamais une plus petite", () => {
  const t = "https://assets.tcgdex.net/fr/sv/sv01/001", x = "https://images.scrydex.com/pokemon/sm35-1", p = "https://images.pokemontcg.io/sm35/1_hires.png";
  assert.deepEqual(I.equivalentes(t + "/low.webp"), [t + "/low.webp", t + "/high.webp"]);
  assert.deepEqual(I.equivalentes(t + "/high.webp"), [t + "/high.webp"]);
  assert.deepEqual(I.equivalentes(x + "/medium"), [x + "/medium", x + "/large", p]);
  assert.deepEqual(I.equivalentes(x + "/small"), [x + "/small", x + "/medium", x + "/large", p]);
  assert.deepEqual(I.equivalentes("https://exemple.fr/a.png"), ["https://exemple.fr/a.png"]);
  assert.deepEqual(I.equivalentes(null), []);
});
