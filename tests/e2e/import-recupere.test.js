// Import d'une sauvegarde qui rend des détails et des prix perso à des cartes déjà là : c'est dit (pas « Rien de nouveau »).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("import : exemplaires et prix perso rendus à une carte déjà là → « Cartes déjà là ; détails de 1 carte récupérés, 1 prix perso récupéré »", async () => {
  // Pikachu possédé mais ses 3 exemplaires (dont 2 à l'échange) et son prix perso ont été perdus
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const sauvegarde = { app: "cardfolio", version: 2, date: "2026-12-01", owned: ["sv01-001"],
    items: { "sv01-001": { q: 3, c: "NM", t: 2 } }, customPrices: { "sv01-001": 4 } };
  await page.click("#moreBtn");
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sauvegarde)) });
  await page.locator("#toast").waitFor();
  assert.equal(await page.locator("#toast").innerText(), "Cartes déjà là ; détails de 1 carte récupérés, 1 prix perso récupéré");
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], { q: 3, c: "NM", t: 2 });
  assert.equal((await ls(page, "pk.custom"))["sv01-001"], 4);
  // Réimporter : cette fois, rien de nouveau
  await page.locator("#toast").waitFor({ state: "hidden" });
  await page.click("#moreBtn");
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde2.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(sauvegarde)) });
  await page.locator("#toast").waitFor();
  assert.equal(await page.locator("#toast").innerText(), "Rien de nouveau : tout était déjà dans ta collection");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
