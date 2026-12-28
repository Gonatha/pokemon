// Chargement fluide des vignettes (js/images.js), écran de téléphone haute densité — npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const N = 60, BASE = "https://assets.tcgdex.net/fr/sv/sv99/";
const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="navy"/></svg>`;
const cartes = Array.from({ length: N }, (_, i) => ({ id: `sv99-${i + 1}`, localId: String(i + 1), name: `Carte ${i + 1}`, image: BASE + (i + 1) }));

// Écran 390 × 844 à 3 points par pixel ; `servir(route, url)` répond aux images et `vues` les note dans l'ordre
async function ouvrir(t, servir, storage){
  const vues = [];
  const nav = { newContext: o => env.browser.newContext({ ...o, viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }) };
  const page = await openApp(nav, env.url, { storage, hash: "set-sv99", prepare: async context => {
    await context.route("**/sets/sv99", r => r.fulfill({ json: { id: "sv99", name: "Essai", serie: { id: "sv", name: "EV" }, cardCount: { total: N, official: N }, cards: cartes } }));
    await context.route("https://assets.tcgdex.net/**/sv99/**", r => { vues.push(r.request().url()); return servir(r, r.request().url()); });
  } });
  t.after(() => page.context().close());
  return { page, vues };
}
const normal = (r, url) => r.fulfill({ contentType: "image/svg+xml", headers: { "cache-control": "max-age=3600" }, body: url.includes("/high") ? svg(600, 825) : svg(245, 337) });
const src = (page, n) => page.locator(`.card[data-id="sv99-${n}"] img`).evaluate(i => i.src);
const nette = (page, n) => page.waitForFunction(id => document.querySelector(`.card[data-id="${id}"] img`)?.src.endsWith("/high.webp"), `sv99-${n}`);

test("vignettes : la petite image s'affiche sans attendre la nette, qui ne vient que pour les cartes à l'écran", async t => {
  const enAttente = [];
  const { page, vues } = await ouvrir(t, (r, url) => url.includes("/high") ? enAttente.push(() => normal(r, url)) : normal(r, url));
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 245; });
  while(!enAttente.length) await page.waitForTimeout(20);
  assert.ok((await src(page, 1)).endsWith("/low.webp"), "la carte est visible pendant que la version nette charge");
  const servir = setInterval(() => enAttente.splice(0).forEach(f => f()), 20);
  t.after(() => clearInterval(servir));
  await nette(page, 1); await nette(page, 2);
  // Le reste de l'extension est pris d'avance, en petit seulement
  for(let i = 0; i < 200 && new Set(vues.filter(u => u.includes("/low"))).size < N; i++) await page.waitForTimeout(25);
  assert.equal(new Set(vues.filter(u => u.includes("/low"))).size, N, "toute l'extension est prête");
  assert.ok(vues.filter(u => u.includes("/high")).length <= 8, "aucune version nette hors de l'écran");
  assert.deepEqual(page.errors, []);
});

test("vignettes : une carte cochée ne repasse pas par la petite image", async t => {
  const { page } = await ouvrir(t, normal);
  await nette(page, 1);
  await page.locator('input[data-own="sv99-1"]').check();
  assert.ok((await src(page, 1)).endsWith("/high.webp"));
});

test("vignettes : version nette introuvable, la petite reste affichée", async t => {
  const { page, vues } = await ouvrir(t, (r, url) => url.includes("/high") ? r.fulfill({ status: 404, body: "" }) : normal(r, url));
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && !i.dataset.hd; });
  assert.ok((await src(page, 1)).endsWith("/low.webp"));
  await page.waitForTimeout(500);
  assert.equal(vues.filter(u => u.endsWith("/1/high.webp")).length, 1, "pas redemandée sans fin");
});

test("vignettes : image absente en français, la version anglaise prend le relais, petite puis nette", async t => {
  const { page } = await ouvrir(t, (r, url) => url.includes("/fr/") ? r.fulfill({ status: 404, body: "" }) : normal(r, url));
  await nette(page, 1);
  assert.equal(await src(page, 1), BASE.replace("/fr/", "/en/") + "1/high.webp");
});

test("vignettes : une image qui ne répond pas ne bloque ni les autres ni les prix", async t => {
  const { page } = await ouvrir(t, (r, url) => url.includes("/sv99/1/") ? undefined : normal(r, url));
  let prix = 0;
  page.on("request", r => { if(r.url().includes("/cards/sv99-")) prix++; });
  await nette(page, 2); await nette(page, 3);
  await page.waitForTimeout(2500);
  assert.ok(prix >= 6, `${prix} prix demandés`);
});
