// Fiche ouverte pendant qu'un autre onglet (ou la synchro) change la priorité ou le prix perso de la carte :
// elle suit — avant, l'étoile pouvait faire l'inverse de ce qu'elle montrait.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");
const { FakeServer } = require("./fake-server");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

async function secondOnglet(page, url, hash){
  const b = await page.context().newPage();
  b.errors = []; b.on("pageerror", e => b.errors.push(e.message));
  await b.goto(url + "#" + hash);
  await b.locator('input[data-own="sv01-001"]').waitFor();
  return b;
}
const estPrio = w => !!(w && w.priority && w.priority["sv01-002"]);
const etoile = page => page.locator("#dlgPrio").getAttribute("aria-pressed");

test("fiche ouverte : la priorité changée dans un autre onglet s'affiche, et l'étoile fait ce qu'elle montre", { timeout: 60000 }, async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await a.setViewportSize({ width: 390, height: 844 });
  const b = await secondOnglet(a, env.url, "set-sv01");
  await a.locator('#grid [data-open="sv01-002"]').click();
  await a.locator("#dlg .price-main").waitFor();
  assert.equal(await etoile(a), "false");
  // B la marque prioritaire : A le montre, sur place (la fiche n'est pas rechargée)
  await a.evaluate(() => { document.querySelector("#dlg .card-sheet").dataset.marque = "1"; });
  await b.evaluate(() => { wantPrefs = CardfolioCore.togglePriority(wantPrefs, "sv01-002"); LS.set("pk.wantPrefs", wantPrefs); });
  await a.waitForFunction(() => document.querySelector("#dlgPrio")?.getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  assert.equal(await a.locator("#dlgPrio .ico-star").innerText(), "★");
  assert.equal(await a.locator("#dlg .card-sheet").getAttribute("data-marque"), "1", "mise à jour sur place");
  // Toucher l'étoile dans A la RETIRE (avant : elle l'ajoutait une 2e fois en croyant l'ajouter)
  await a.locator("#dlgPrio").click();
  assert.equal(await etoile(a), "false");
  assert.equal(estPrio(await ls(a, "pk.wantPrefs")), false, "plus prioritaire");
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.context().close();
});

test("fiche ouverte : le prix perso changé ailleurs s'affiche, sauf pendant qu'on tape le sien", { timeout: 60000 }, async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await a.setViewportSize({ width: 390, height: 844 });
  const b = await secondOnglet(a, env.url, "set-sv01");
  await a.locator('#grid [data-open="sv01-001"]').click();
  await a.locator("#dlg .price-main").waitFor();
  const prixAffiche = () => a.locator("#dlg .price-main").innerText();
  // B pose un prix perso : A l'affiche (« mon prix »), avec « Revenir au prix du marché »
  await b.evaluate(() => { custom["sv01-001"] = 7; LS.set("pk.custom", custom); });
  await a.waitForFunction(() => /mon prix/.test(document.querySelector("#dlg .price-main")?.textContent || ""), null, { timeout: 5000 });
  assert.match(await prixAffiche(), /7,00/);
  assert.equal(await a.locator("#myPriceClear").count(), 1);
  // B l'efface : A revient au prix du marché
  await b.evaluate(() => { delete custom["sv01-001"]; LS.set("pk.custom", custom); });
  await a.waitForFunction(() => !/mon prix/.test(document.querySelector("#dlg .price-main")?.textContent || ""), null, { timeout: 5000 });
  assert.equal(await a.locator("#myPriceClear").count(), 0);
  // Champ seulement TOUCHÉ (rien tapé) : la fiche suit quand même — sinon « Utiliser ce prix » réécrirait l'ancien
  if(!await a.locator("#myPrice").isVisible()) await a.locator('#dlg details[data-k="own"] > summary').click();
  await a.locator("#myPrice").focus();
  await b.evaluate(() => { custom["sv01-001"] = 6; LS.set("pk.custom", custom); });
  await a.waitForFunction(() => document.querySelector("#myPrice")?.value === "6", null, { timeout: 5000 });
  assert.match(await prixAffiche(), /6,00/);
  // Pendant une saisie dans A, un prix posé dans B ne redessine pas la fiche : ce qui est tapé reste
  if(!await a.locator("#myPrice").isVisible()) await a.locator('#dlg details[data-k="own"] > summary').click();
  await a.locator("#myPrice").fill("2,5");
  await b.evaluate(() => { custom["sv01-001"] = 9; LS.set("pk.custom", custom); });
  await a.waitForFunction(() => custom["sv01-001"] === 9);   // A a relu la collection
  await a.waitForTimeout(300);
  assert.equal(await a.locator("#myPrice").inputValue(), "2,5", "la saisie en cours n'est pas perdue");
  assert.equal(await a.evaluate(() => document.activeElement?.id), "myPrice");
  // Et elle gagne quand on la valide
  await a.locator("#myPrice").press("Enter");
  await a.waitForFunction(() => custom["sv01-001"] === 2.5);
  assert.equal((await ls(a, "pk.custom"))["sv01-001"], 2.5);
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.context().close();
});

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
const synchroOk = p => p.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.syncStatus() === "ok", null, { timeout: 15000 });

test("fiche ouverte : un prix perso venu de la synchro cloud s'affiche, sans perdre sa place dans la fiche", { timeout: 90000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const tel = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  const pc = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await tel.setViewportSize({ width: 390, height: 640 });
  await synchroOk(tel); await synchroOk(pc);
  await tel.locator('#grid [data-open="sv01-002"]').click();
  await tel.locator("#dlg .price-main").waitFor();
  await tel.waitForTimeout(400);
  // Descendu dans la fiche
  const y = await tel.evaluate(() => { const d = document.querySelector("#dlg"); d.scrollTop = 200; return d.scrollTop; });
  assert.ok(y > 0, "la fiche défile");
  // L'autre appareil pose un prix perso et marque la carte prioritaire, puis synchronise
  await pc.evaluate(() => Cloud.checkRemote());
  await pc.evaluate(() => { custom["sv01-002"] = 7; LS.set("pk.custom", custom);
    wantPrefs = CardfolioCore.togglePriority(wantPrefs, "sv01-002"); LS.set("pk.wantPrefs", wantPrefs); });
  await pc.evaluate(() => Cloud.sync()); await synchroOk(pc);
  await tel.evaluate(() => Cloud.checkRemote());
  await tel.waitForFunction(() => /mon prix/.test(document.querySelector("#dlg .price-main")?.textContent || ""), null, { timeout: 10000 });
  assert.match(await tel.locator("#dlg .price-main").innerText(), /7,00/);
  assert.equal(await tel.locator("#dlgPrio").getAttribute("aria-pressed"), "true");
  assert.equal(await tel.evaluate(() => document.querySelector("#dlg").scrollTop), y, "même place dans la fiche");
  assert.notEqual(await tel.evaluate(() => document.activeElement?.tagName), "BODY", "le focus reste dans la fiche");
  assert.deepEqual(tel.errors, []); assert.deepEqual(pc.errors, []);
  await tel.context().close(); await pc.context().close();
});

test("fiche ouverte : une sauvegarde importée qui rend priorité et prix perso est affichée", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-002"]').click();
  await page.locator("#dlg .price-main").waitFor();
  const importer = o => page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: [], details: {}, ...o })) });
  await importer({ wantPrefs: { priority: { "sv01-002": true } } });
  await page.waitForFunction(() => document.querySelector("#dlgPrio")?.getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
  await importer({ customPrices: { "sv01-002": 11 } });
  await page.waitForFunction(() => /mon prix/.test(document.querySelector("#dlg .price-main")?.textContent || ""), null, { timeout: 5000 });
  assert.match(await page.locator("#dlg .price-main").innerText(), /11,00/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
