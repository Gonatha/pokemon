// Garde-fou de design : aucun écran ne devient moins lisible, moins touchable ou plus chargé qu'avant.
// Plafonds : tests/ux/budget.json (ils ne font que baisser, voir docs/ux/harnais.md). Lancer : npm run test:ux
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { chromium } = require("playwright");
const { ECRANS, VUES, RACINE, ouvrir, servir } = require("../../scripts/ux/ecrans");
const { mesurer } = require("../../scripts/ux/mesures");
const { comparer, toutMesurer, FICHIER } = require("../../scripts/ux/budget");

let srv, browser;
test.before(async () => { srv = await servir(RACINE); browser = await chromium.launch(); });
test.after(async () => { await browser.close(); srv.close(); });

test("chaque écran respecte son budget UX (téléphone, petit téléphone, ordinateur)", async () => {
  const { valeurs } = await toutMesurer(browser, srv.url);
  assert.equal(Object.keys(valeurs).length, ECRANS.length * Object.keys(VUES).length);
  assert.deepEqual(comparer(valeurs, JSON.parse(fs.readFileSync(FICHIER, "utf8"))).depassements, []);
});

// Contrôle négatif : un harnais qui ne verrait plus rien donnerait toujours « vert »
test("le harnais voit bien les défauts qu'il prétend mesurer", async () => {
  const ecran = ECRANS.find(e => e.id === "accueil"), page = await ouvrir(browser, srv.url, ecran, VUES.mobile);
  const avant = (await mesurer(page, ecran, VUES.mobile)).valeurs;
  await page.evaluate(() => document.querySelector("#main").insertAdjacentHTML("afterbegin",
    `<div style="width:600px;height:100px;background:#fff"><p style="font-size:9px;color:#ccc;margin:0">illisible</p><button style="all:unset;display:block;width:12px;height:12px">x</button></div>`));
  const apres = (await mesurer(page, ecran, VUES.mobile)).valeurs;
  assert.ok(apres.debordement >= 200, "débordement");
  assert.equal(apres.cibles24, avant.cibles24 + 1);
  assert.equal(apres.cibles44, avant.cibles44 + 1);
  assert.equal(apres.petitTexte, avant.petitTexte + 1);
  assert.equal(apres.contraste, avant.contraste + 1);
  assert.ok(apres.avantContenu >= avant.avantContenu + 100, "contenu repoussé");
  const { depassements } = comparer({ x: apres, nouveau: apres }, { x: avant });
  assert.equal(comparer({ x: {} }, { x: { avantContenu: 5 } }).depassements.length, 1, "une mesure disparue est signalée");
  assert.equal(depassements.length, 7 + 1, depassements.join("\n"));   // les 7 mesures, et l'écran sans budget
  await page.context().close();
});
