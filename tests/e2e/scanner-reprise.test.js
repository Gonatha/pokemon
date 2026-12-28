// Scanner : après une recherche tapée ratée, la caméra reprend sa lecture (le message d'échec reste affiché). Avant,
// la lecture restait en pause sans le dire : la carte suivante présentée n'était jamais lue.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

async function ouvrir(){
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", r => {
    const b = tcgdex(r.request().url()); b.sets.forEach(s => { const n = s.id === "sv01" ? 165 : 102; s.cardCount = { total: n, official: n }; });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) }); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.evaluate(() => { window.__ocrText = ""; });
  await page.locator("#scanBtn").click();
  return page;
}

test("scanner : recherche tapée sans résultat → la caméra lit à nouveau la carte présentée", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  // La carte suivante est présentée à la caméra
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : tant que rien n'est lu, le message d'échec reste affiché", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  assert.match(await page.locator("#scanDlg .scan-out").innerText(), /Aucune carte trouvée pour « zzz introuvable »/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
