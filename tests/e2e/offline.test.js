// Tests de bout en bout du hors-ligne (service worker actif) — lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup } = require("./helpers");
const { tcgdex } = require("./fixtures");

// Une petite image (l'icône de l'app) servie avec l'en-tête CORS, comme les vrais serveurs d'images
const PNG = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../icons/favicon-16.png"));

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("hors ligne : les images des cartes sont gardées par le service worker et s'affichent sans réseau", async () => {
  const context = await env.browser.newContext({ serviceWorkers: "allow", locale: "fr-FR" });
  await context.route("https://api.tcgdex.net/**", route => {
    const body = tcgdex(route.request().url());
    return body ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }) : route.fulfill({ status: 404, body: "{}" });
  });
  let imageHits = 0;
  await context.route("https://assets.tcgdex.net/**", route => {
    imageHits++;
    return route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG });
  });
  await context.route(/^https:\/\/(?!api\.tcgdex\.net|assets\.tcgdex\.net)/, route => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(env.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();                                   // la page est maintenant contrôlée par le service worker
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto(env.url + "#set-sv01");
  await page.locator('.card[data-id="sv01-004"] img').waitFor();

  // « Garder hors ligne » télécharge les images restantes, puis le bouton l'indique
  await page.locator(".acts summary").click();
  const btn = page.locator("#keepOffline");
  await btn.waitFor({ state: "visible" });
  await btn.click();
  await page.locator("#keepOffline", { hasText: "Disponible hors ligne" }).waitFor();
  const cached = await page.evaluate(async () => (await (await caches.open("images-v2")).keys()).map(r => r.url).sort());
  assert.deepEqual(cached.filter(u => u.includes("/sv01/0")),
    ["001", "002", "003", "004"].map(n => `https://assets.tcgdex.net/fr/sv/sv01/${n}/low.webp`), "les vignettes sont en cache");
  assert.ok(imageHits > 0);

  // Sans réseau : la page et les images s'affichent depuis le cache
  await context.setOffline(true);
  const before = imageHits;
  await page.reload();
  await page.locator('.card[data-id="sv01-004"] img').waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll(".card img")].every(i => i.complete && i.naturalWidth > 0));
  assert.equal(imageHits, before, "aucune image redemandée au réseau");
  assert.equal(await btn.textContent(), "✓ Disponible hors ligne");
  assert.deepEqual(errors, []);
  await context.close();
});
