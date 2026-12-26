// Cocher sous « Il me manque » / décocher sous « Je l'ai » : la carte quitte la grille — c'est dit, et la grille
// vide dit pourquoi. Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const toast = page => page.evaluate(() => { const t = document.querySelector("#toast"); return t && !t.hidden ? t.textContent : ""; });
const cocher = (page, id) => page.locator(`.card[data-id="${id}"] input[data-own]`).click();   // (pas check() : la carte quitte la vue)

test("sous « Il me manque » : carte cochée annoncée (aide la 1re fois, court ensuite) ; la dernière → « Bravo »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.locator('[data-f="missing"]').click();
  await cocher(page, "sv01-001");
  await page.locator('.card[data-id="sv01-001"]').waitFor({ state: "detached" });
  assert.equal(await toast(page), "Carte ajoutée : Pikachu. Pour la revoir ou la décocher : filtre «\u00a0Je l'ai\u00a0».");
  await cocher(page, "sv01-002");
  await page.locator('.card[data-id="sv01-002"]').waitFor({ state: "detached" });
  assert.equal(await toast(page), "Carte ajoutée : Salamèche.", "court ensuite");
  await cocher(page, "sv01-003");
  await cocher(page, "sv01-004");
  // Dernière carte : la grille ne reste pas blanche, et le message est entier à l'écran
  const vide = page.locator("#grid .empty");
  await vide.waitFor();
  assert.match(await vide.innerText(), /Bravo, l'extension est complète !/);
  const r = await vide.boundingBox();
  assert.ok(r.y >= 0 && r.y + r.height <= 844, `message à l'écran (${r.y} → ${r.y + r.height})`);
  assert.equal(Object.keys(await ls(page, "pk.owned")).length, 4);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("sous « Je l'ai » : carte décochée (sans détails) annoncée ; la dernière → message de grille vide ; sous « Toutes » et dans la fiche : rien", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  // Sous « Toutes » : la carte reste, aucun message
  await page.locator('.card[data-id="sv01-003"] input[data-own]').check();
  await page.waitForTimeout(200);
  assert.doesNotMatch(await toast(page), /Carte ajoutée|Carte retirée/);
  await page.locator('.card[data-id="sv01-003"] input[data-own]').uncheck();
  await page.locator('[data-f="owned"]').click();
  await cocher(page, "sv01-001");
  await page.locator('.card[data-id="sv01-001"]').waitFor({ state: "detached" });
  assert.equal(await toast(page), "Carte retirée : Pikachu. Pour la recocher : filtre «\u00a0Il me manque\u00a0».");
  await cocher(page, "sv01-002");
  await page.locator("#grid .empty").waitFor();
  assert.equal(await toast(page), "Carte retirée : Salamèche.");
  assert.match(await page.locator("#grid .empty").innerText(), /Tu n'as encore coché aucune carte de cette extension/);
  // Depuis la fiche (filtre « Toutes ») : pas ce message
  await page.locator('[data-f="all"]').click();
  await page.evaluate(() => { const t = document.querySelector("#toast"); if(t) t.hidden = true; });
  await page.locator('[data-open="sv01-004"]').first().click();
  await page.locator("#dlgOwn").check();
  await page.waitForTimeout(200);
  assert.doesNotMatch(await toast(page), /Carte ajoutée/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("geste inverse depuis la fiche : la dernière manquante cochée puis décochée revient dans la grille (« Bravo » ne reste pas) ; la fiche n'annonce rien", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.locator('[data-f="missing"]').click();
  await page.locator('[data-open="sv01-004"]').first().click();
  await page.locator("#dlgOwn").check();
  await page.locator("#grid .empty", { hasText: "Bravo" }).waitFor({ state: "attached" });
  assert.doesNotMatch(await toast(page), /Carte ajoutée/, "la fiche n'annonce rien (elle montre déjà la carte)");
  await page.locator("#dlgOwn").uncheck();   // erreur corrigée
  await page.keyboard.press("Escape");
  await page.locator('#grid .card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.locator("#grid .empty").count(), 0, "« Bravo » ne reste pas : la carte manquante est revenue");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
