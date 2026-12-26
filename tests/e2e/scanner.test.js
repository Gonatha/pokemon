// Scanner, saisie à la main face à la caméra : vider le champ après un ajout ne doit jamais effacer ce que
// l'utilisateur tape quand la proposition vient de la caméra (fausse caméra + faux moteur de lecture).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

async function ouvrir(){
  // Écarlate et Violet annoncée à 165 cartes : « Pikachu 001/165 » lu par la caméra la désigne
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", r => {
    const b = tcgdex(r.request().url()); b.sets.forEach(s => { const n = s.id === "sv01" ? 165 : 102; s.cardCount = { total: n, official: n }; });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) }); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  return page;
}
const oui = p => p.locator("#scanDlg [data-scan-ok]");
const champ = p => p.locator("#scanQ");

test("scanner : une proposition de la caméra pendant la frappe n'efface pas le texte en cours", async () => {
  const p = await ouvrir();
  await champ(p).click();
  await champ(p).pressSequentially("Me");
  await p.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await oui(p).waitFor({ timeout: 15000 });
  assert.equal(await champ(p).inputValue(), "Me");
  await p.evaluate(() => { window.__ocrText = ""; });
  await oui(p).click();
  await p.locator("#scanDone").waitFor();
  assert.equal(await champ(p).inputValue(), "Me", "ajout venu de la caméra : le champ n'est pas touché");
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

test("scanner : saisie, « Non », puis une carte lue par la caméra et ajoutée : le texte tapé reste", async () => {
  const p = await ouvrir();
  await champ(p).fill("Mew");
  await champ(p).press("Enter");
  await oui(p).waitFor();
  await p.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await p.locator("#scanDlg [data-scan-no]").click();
  await p.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  await p.evaluate(() => { window.__ocrText = ""; });
  await oui(p).click();
  await p.locator("#scanDone").waitFor();
  assert.equal(await champ(p).inputValue(), "Mew");
  assert.deepEqual(p.errors, []);
  await p.context().close();
});
