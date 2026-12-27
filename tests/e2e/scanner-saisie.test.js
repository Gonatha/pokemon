// Scanner, numéro tapé sans « / » (clavier de téléphone) : « 001 165 » vaut « 001/165 ».
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner, ls } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

async function ouvrir(){
  // Écarlate et Violet annoncée à 165 cartes : « 001/165 » désigne Pikachu
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", r => {
    const b = tcgdex(r.request().url()); b.sets.forEach(s => { const n = s.id === "sv01" ? 165 : 102; s.cardCount = { total: n, official: n }; });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) }); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  return page;
}

for(const saisie of ["001 165", "001-165", "001.165"]){
  test(`scanner : « ${saisie} » tapé à la main trouve la carte comme « 001/165 »`, async () => {
    const page = await ouvrir();
    await page.locator("#scanQ").fill(saisie);
    await page.locator("#scanQ").press("Enter");
    await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
    assert.doesNotMatch(await page.locator("#scanDlg .scan-out").innerText(), /Aucune carte trouvée/);
    // Ajout : la carte est cochée et le champ se vide (comme avec « 001/165 »)
    await page.locator("#scanDlg [data-scan-ok]").click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-001"] === true);
    assert.equal(await page.locator("#scanQ").inputValue(), "");
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}
