// Un jour « AAAA-MM-JJ » (sortie d'une extension, prix mis à jour, historique d'un classeur) s'affiche ce jour-là
// dans tous les fuseaux. Avant, lu à minuit UTC, il s'affichait la veille à l'ouest de Greenwich (Québec, Antilles).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

async function ouvrir(zone, opts){
  const page = await openApp(env.browser, env.url, opts);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: zone });
  await page.reload();
  await page.setViewportSize({ width: 390, height: 844 });
  return page;
}

for(const zone of ["America/Montreal", "Europe/Paris", "Pacific/Kiritimati"]){
  test(`extension et fiche (${zone}) : sortie le 31 mars 2023, prix du 01/12/2026`, async () => {
    const page = await ouvrir(zone, { hash: "set-sv01" });
    await page.locator('.card[data-id="sv01-001"]').waitFor();
    assert.match(await page.locator("main").innerText(), /31 mars 2023/);
    assert.doesNotMatch(await page.locator("main").innerText(), /30 mars 2023/);
    await page.locator('[data-open="sv01-001"]').first().click();
    await page.locator("#dlg .updated").first().waitFor({ state: "attached" });   // dans le détail replié
    assert.match(await page.locator("#dlg .updated").first().textContent(), /Mis à jour le 01\/12\/2026/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test("fenêtre de valeur d'un classeur à Montréal : « depuis le » et la courbe gardent leur jour", async () => {
  const classeur = B.create({ id: "b1", cols: 2, rows: 2, sheets: 1, name: "Classeur X", content: ["sv01-001"], source: { kind: "pick" } });
  const hier = require("../../js/core.js").localDay(new Date(Date.now() - 864e5));
  const hist = { b1: { days: [{ d: "2026-12-01", v: 4, mk: 0, ch: 0 }, { d: hier, v: 5, mk: 1, ch: 0 }], snap: null, prev: null } };
  const page = await ouvrir("America/Montreal", { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: classeur }, "pk.binderHist": hist } });
  await page.locator(".bd-value").click();
  const dlg = page.locator("#bdDlg");
  await dlg.locator(".bf-evo").first().waitFor();
  assert.match(await dlg.locator(".bf-chart figcaption").innerText(), /^01\/12\/2026 →/);
  assert.match(await dlg.locator(".bf-evos").innerText(), /depuis le 01\/12\/2026/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
