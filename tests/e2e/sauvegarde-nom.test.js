// Le fichier de sauvegarde porte le jour du téléphone, pas le jour UTC. Avant, en France, une sauvegarde faite peu
// après minuit portait la date de la veille (deux fichiers « du même jour », le mauvais choisi à la restauration).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

for(const [zone, utc, attendu] of [
  ["Europe/Paris", "2026-12-28T23:30:00Z", "2026-12-29"],        // 0 h 30 à Paris
  ["America/Montreal", "2026-12-29T03:30:00Z", "2026-12-28"],    // 22 h 30 la veille à Montréal
]){
  test(`sauvegarde à ${utc} (${zone}) → classeur-pokemon-${attendu}.json`, async () => {
    const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } },
      prepare: ctx => ctx.clock.setFixedTime(new Date(utc)) });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setTimezoneOverride", { timezoneId: zone });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.card[data-id="sv01-001"]').waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => document.querySelector("#exportBtn").click())]);
    assert.equal(dl.suggestedFilename(), `classeur-pokemon-${attendu}.json`);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}
