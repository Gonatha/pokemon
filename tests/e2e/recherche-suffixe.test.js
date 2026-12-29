// Accueil : « dracaufeu ex » (comme on le dit) trouve et met en tête « Dracaufeu-ex » (comme TCGdex l'écrit). Avant,
// la carte au tiret n'était trouvée que par le nom deviné « Dracaufeu », derrière les « Dracaufeu » tout court.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// TCGdex compare le texte tel quel (« contient », sans casse) : chaque forme demandée ne trouve que la sienne
const CARTES = [
  { id: "sv02-010", localId: "010", name: "Dracaufeu", image: null },
  { id: "sv01-010", localId: "010", name: "Dracaufeu", image: null },
  { id: "sv01-125", localId: "125", name: "Dracaufeu-ex", image: null },
];
const demandes = [];
const prepare = ctx => ctx.route(/\/v2\/fr\/cards\?name=/, r => {
  const nom = new URL(r.request().url()).searchParams.get("name");
  demandes.push(nom);
  const corps = CARTES.filter(c => c.name.toLowerCase().includes(nom.toLowerCase()));
  return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(corps) });
});

for(const tape of ["dracaufeu ex", "Dracaufeu-EX"]){
  test(`accueil : « ${tape} » met les cartes « ex » en tête`, async () => {
    demandes.length = 0;
    const page = await openApp(env.browser, env.url, { prepare });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#homeQ").fill(tape);
    await page.locator("#homeCards:not([hidden]) [data-carte]").first().waitFor();
    const ordre = await page.locator("#homeCards [data-carte]").evaluateAll(l => l.map(e => e.dataset.carte));
    // Les cartes « ex » (celle au tiret, et « Dracaufeu ex » des données de test) d'abord, les « Dracaufeu » ensuite
    const ex = ["sv01-125", "sv01-004"].map(id => ordre.indexOf(id)), simples = ["sv01-010", "sv02-010"].map(id => ordre.indexOf(id));
    assert.ok(ex.every(i => i >= 0) && simples.every(i => i >= 0), ordre.join(", "));
    assert.ok(Math.max(...ex) < Math.min(...simples), "la saisie d'abord : " + ordre.join(", "));
    assert.ok(demandes.some(d => /dracaufeu-ex/i.test(d)) && demandes.some(d => /dracaufeu ex/i.test(d)), "les deux formes sont demandées : " + demandes.join(" | "));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

// Sans réseau : « dracaufeu-ex » retrouve mes cartes, qu'elles s'écrivent avec espace ou tiret, les « ex » d'abord —
// au premier rendu ET quand la liste est recalculée (deux chemins distincts dans index.html)
const meta = (id, name) => ({ name, set: "Extension", setId: id.split("-")[0], n: id.split("-")[1], img: null });
const MES_CARTES = {
  "pk.owned": { "sv01-004": true, "sv01-125": true, "sv02-010": true },
  "pk.ownedMeta": { "sv01-004": meta("sv01-004", "Dracaufeu ex"), "sv01-125": meta("sv01-125", "Dracaufeu-ex"),
    "sv02-010": meta("sv02-010", "Dracaufeu"), "sv02-011": meta("sv02-011", "Dracaufeu") },
};
const ordreAccueil = page => page.locator("#homeCards [data-carte]").evaluateAll(l => l.map(e => e.dataset.carte));

test("hors ligne : « dracaufeu-ex » trouve mes cartes, les « ex » d'abord, même après un recalcul", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").fill("dracaufeu-ex");
  await page.locator("#homeCardsT", { hasText: "tes cartes qui correspondent" }).waitFor();
  const premier = await ordreAccueil(page);
  assert.deepEqual(premier.slice(0, 2).sort(), ["sv01-004", "sv01-125"], "les « ex » d'abord : " + premier.join(", "));
  assert.equal(premier[2], "sv02-010");
  await page.evaluate(() => { owned["sv02-011"] = true; LS.set("pk.owned", owned); rafraichirRepliAccueil(); });
  await page.locator('#homeCards [data-carte="sv02-011"]').waitFor();
  const apres = await ordreAccueil(page);
  assert.deepEqual(apres.slice(0, 2).sort(), ["sv01-004", "sv01-125"], "les « ex » toujours d'abord : " + apres.join(", "));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur, « Choisir mes cartes » : « dracaufeu ex » propose aussi « Dracaufeu-ex », pas « Dracaufeu »", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, hash: "classeurs" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".bl-empty [data-act=new]").click();
  await page.locator('#bwFoot [data-go="2"]').click();
  await page.locator('.bw-kind[data-kind="pick"]').click();
  for(const tape of ["dracaufeu ex", "dracaufeu-ex"]){
    await page.locator("#bwPickQ").fill(tape);
    await page.waitForFunction(() => document.querySelectorAll(".bw-pick").length === 2);
    assert.deepEqual((await page.locator(".bw-pick").evaluateAll(l => l.map(b => b.dataset.pick))).sort(), ["sv01-004", "sv01-125"], tape);
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
