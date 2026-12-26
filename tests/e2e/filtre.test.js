// Recherche dans une extension sous un filtre : une carte cachée par le filtre est signalée, et montrée d'un toucher.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const POSSEDE = { "pk.owned": { "sv01-001": true, "sv01-002": true } };

test("filtre « Il me manque » + recherche d'une carte possédée → « tu l'as déjà », et « Voir dans « Toutes » » la montre sans effacer la recherche", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: POSSEDE });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await page.locator('[data-f="missing"]').click();
  await page.locator("#q").fill("pikachu");
  const vide = page.locator("#grid .empty");
  assert.equal(await vide.locator("p").innerText(), "« pikachu » : tu l'as déjà (1 carte).");
  assert.doesNotMatch(await vide.innerText(), /Aucune carte ne correspond/);
  await page.locator("#voirToutes").click();
  await page.locator('#grid [data-open="sv01-001"]').waitFor();
  assert.equal(await page.locator("#q").inputValue(), "pikachu", "la recherche est gardée");
  assert.equal(await page.locator('[data-f="all"]').getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator('[data-f="missing"]').getAttribute("aria-pressed"), "false");
  assert.equal(await page.locator("#grid .card").count(), 1);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open), "sv01-001", "le focus va à la carte trouvée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("filtres « Je l'ai » et « À échanger » : le message dit combien de cartes, et rien nulle part garde le message habituel", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: POSSEDE });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await page.locator('[data-f="owned"]').click();
  await page.locator("#q").fill("dracaufeu");
  assert.equal(await page.locator("#grid .empty p").innerText(), "« dracaufeu » : 1 carte trouvée, aucune cochée.");
  await page.locator('[data-f="trade"]').click();
  await page.locator("#q").fill("pikachu");
  assert.equal(await page.locator("#grid .empty p").innerText(), "« pikachu » : 1 carte trouvée, aucune à échanger.");
  // Rien nulle part : message et bouton habituels
  await page.locator("#q").fill("zzz");
  assert.match(await page.locator("#grid .empty").innerText(), /Aucune carte ne correspond à « zzz » avec ce filtre/);
  assert.equal(await page.locator("#clearQ").count(), 1);
  assert.equal(await page.locator("#voirToutes").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
