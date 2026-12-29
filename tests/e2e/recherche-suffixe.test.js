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
