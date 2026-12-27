// « Ce qu'il me manque » : redessin en place pendant qu'une extension se charge lentement (focus lu après l'attente,
// fiche ouverte entre-temps). Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const meta = (id, name, set) => ({ name, set, setId: id.split("-")[0], n: id.split("-")[1], img: null });
async function lent(){
  let demande; const parti = new Promise(r => { demande = r; });
  let ouvrir; const porte = new Promise(r => { ouvrir = r; });
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque",
    storage: { "pk.owned": { "sv01-001": true }, "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu", "Écarlate et Violet") } },
    prepare: ctx => ctx.route("https://api.tcgdex.net/**/sets/sv02", async route => { demande(); await porte;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(tcgdex(route.request().url())) }); }) });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator('#main [data-open="sv01-002"]').focus();
  const b = await page.context().newPage();
  await b.goto(env.url + "#explorer");
  await b.evaluate(m => { owned["sv02-001"] = true; ownedMeta["sv02-001"] = m; LS.set("pk.owned", owned); LS.set("pk.ownedMeta", ownedMeta); },
    meta("sv02-001", "Évoli", "Évolutions à Paldea"));
  await parti;
  return { page, ouvrir };
}
const fini = page => page.locator('#main [data-open="sv02-002"]').waitFor({ state: "attached" });
const focus = page => page.evaluate(() => document.activeElement?.dataset.open || document.activeElement?.tagName);

test("focus déplacé pendant le chargement : il reste sur la carte choisie", { timeout: 60000 }, async () => {
  const { page, ouvrir } = await lent();
  await page.locator('#main [data-open="sv01-004"]').focus();
  ouvrir(); await fini(page);
  assert.equal(await focus(page), "sv01-004");
  await page.context().close();
});

test("fiche ouverte pendant le chargement : à sa fermeture le focus revient sur la carte", { timeout: 60000 }, async () => {
  const { page, ouvrir } = await lent();
  await page.locator('#main [data-open="sv01-003"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Carapuce" }).waitFor();
  ouvrir(); await page.waitForTimeout(800);
  await page.keyboard.press("Escape");
  await fini(page); await page.waitForTimeout(300);
  assert.equal(await focus(page), "sv01-003");
  await page.context().close();
});
