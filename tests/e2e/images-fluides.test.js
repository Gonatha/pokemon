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
async function ouvrir(t, servir, { sw, secours } = {}){
  const vues = [];
  const nav = { newContext: o => env.browser.newContext({ ...o, ...(sw && { serviceWorkers: "allow" }), viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 }) };
  const page = await openApp(nav, env.url, { hash: "set-sv99", prepare: async context => {
    await context.route("**/sets/sv99", r => r.fulfill({ json: { id: "sv99", name: "Essai", serie: { id: "sv", name: "EV" }, cardCount: { total: N, official: N }, cards: secours ? cartes.map(({ image, ...c }) => c) : cartes } }));
    if(secours) await secours(context);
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
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 245; });
  while(!vues.some(u => u.endsWith("/1/high.webp"))) await page.waitForTimeout(20);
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

test("prix : ils cèdent le passage aux images à l'écran", async t => {
  const enAttente = [];
  const { page } = await ouvrir(t, (r, url) => { enAttente.push(() => normal(r, url)); });
  let prix = 0;
  page.on("request", r => { if(r.url().includes("/fr/cards/sv99-")) prix++; });   // une par carte (le repli anglais en ajoute une)
  await page.locator('.card[data-id="sv99-1"]').waitFor();
  while(enAttente.length < 2) await page.waitForTimeout(10);
  prix = 0;
  await page.waitForTimeout(1500);
  assert.ok(prix <= 12, `${prix} prix demandés en 1,5 s pendant que les images attendent (6 par seconde au plus)`);
  const servir = setInterval(() => enAttente.splice(0).forEach(f => f()), 10);
  t.after(() => clearInterval(servir));
  for(let i = 0; i < 400 && prix < N - 12; i++) await page.waitForTimeout(25);
  assert.ok(prix >= N - 12, `${prix} : tous les prix arrivent ensuite`);
});

test("vignettes : une version nette abandonnée en défilant est redemandée au retour", async t => {
  let bloquer = true;
  const { page, vues } = await ouvrir(t, (r, url) => url.includes("/high") && bloquer ? undefined : normal(r, url));
  while(!vues.some(u => u.endsWith("/1/high.webp"))) await page.waitForTimeout(20);
  await page.evaluate(() => scrollTo(0, 5000));
  await page.waitForTimeout(600);
  bloquer = false;
  await page.evaluate(() => scrollTo(0, 0));
  await nette(page, 1);
});

test("secours : Scrydex injoignable, l'image vient de Pokémon TCG API", async t => {
  const { page } = await ouvrir(t, normal, { secours: async context => {
    await context.route("**/data/image-fallbacks.json", r => r.fulfill({ json: { p: { "sv99-1": "abc/1" } } }));
    await context.route("https://images.pokemontcg.io/abc/1.png", r => r.fulfill({ contentType: "image/svg+xml", body: svg(245, 337) }));
  } });
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.src === "https://images.pokemontcg.io/abc/1.png" && i.naturalWidth === 245; });
});

test("hors ligne sur téléphone : une extension gardée reste nette, et une image floue le redevient au retour du réseau", async t => {
  let hdCoupee = false;
  const cors = (r, url) => hdCoupee && url.includes("/high") ? r.abort()
    : r.fulfill({ contentType: "image/svg+xml", headers: { "access-control-allow-origin": "*" }, body: url.includes("/high") ? svg(600, 825) : svg(245, 337) });
  const { page } = await ouvrir(t, cors, { sw: true });
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Coupure pendant l'arrivée des versions nettes : la petite reste, sans être prise pour la nette
  hdCoupee = true;
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.evaluate(async () => { for(const k of (await (await caches.open("images-v2")).keys())) await (await caches.open("images-v2")).delete(k); });
  await page.reload();
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 245; });
  await page.waitForTimeout(800);
  assert.ok((await src(page, 1)).endsWith("/low.webp"));
  // La fiche aussi se rabat sur la petite (service worker : la grande échoue)
  await page.locator('.card[data-id="sv99-1"] .pic').click();
  await page.waitForFunction(() => { const i = document.querySelector("#dlg .holo-card img"); return i?.complete && i.naturalWidth === 245; });
  assert.equal(await page.locator("#dlg .holo-card img").evaluate(i => i.src), BASE + "1/low.webp");
  await page.locator("#dlg .close").click();
  hdCoupee = false;
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await nette(page, 1);
  // Gardée hors ligne : seule la version nette est rangée pour les cartes jamais vues, et elle suffit
  await page.locator(".acts summary").click();
  await page.locator("#keepOffline").click();
  await page.locator("#keepOffline", { hasText: "✓ Disponible hors ligne" }).waitFor();
  await page.evaluate(() => caches.delete("images-petites-v1"));
  await page.context().setOffline(true);
  await page.reload();
  await page.locator(`.card[data-id="sv99-${N}"]`).scrollIntoViewIfNeeded();
  await page.waitForFunction(id => { const i = document.querySelector(`.card[data-id="${id}"] img`); return i?.complete && i.naturalWidth === 600; }, `sv99-${N}`);
  assert.deepEqual(page.errors, []);
});

test("fiche hors ligne d'une carte sans image française : la petite image anglaise, déjà vue, s'affiche", async t => {
  // La grande ne répond dans aucune langue ; seule la petite anglaise existe
  const { page } = await ouvrir(t, (r, url) => url.includes("/en/") && url.includes("/low") ? normal(r, url) : r.abort());
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 245; });
  await page.context().route("https://api.tcgdex.net/**", r => r.abort());   // réseau coupé : la fiche s'ouvre avec ce qu'on sait
  await page.locator('.card[data-id="sv99-1"] .pic').click();
  await page.waitForFunction(() => { const i = document.querySelector("#dlg .holo-card img"); return i?.complete && i.naturalWidth === 245; });
  const fiche = await page.locator("#dlg .holo-card img").evaluate(i => [i.src, i.style.backgroundImage]);
  assert.equal(fiche[0], BASE.replace("/fr/", "/en/") + "1/low.webp");
  assert.ok(fiche[1].includes("/en/"), "le fond d'attente suit la langue");
  assert.deepEqual(page.errors, []);
});

test("fiche hors ligne d'une carte française : la petite image française déjà vue, pas l'anglaise jamais chargée", async t => {
  const { page } = await ouvrir(t, (r, url) => url.includes("/fr/") && url.includes("/low") ? normal(r, url) : r.abort());
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 245; });
  await page.context().route("https://api.tcgdex.net/**", r => r.abort());
  await page.locator('.card[data-id="sv99-1"] .pic').click();
  await page.waitForFunction(() => { const i = document.querySelector("#dlg .holo-card img"); return i?.complete && i.naturalWidth === 245; });
  assert.equal(await page.locator("#dlg .holo-card img").evaluate(i => i.src), BASE + "1/low.webp");
});

test("fiche en ligne d'une carte sans image française : la grande anglaise", async t => {
  const { page } = await ouvrir(t, (r, url) => url.includes("/fr/") ? r.fulfill({ status: 404, body: "" }) : normal(r, url));
  await nette(page, 1);
  await page.context().route("https://api.tcgdex.net/**", r => r.abort());
  await page.locator('.card[data-id="sv99-1"] .pic').click();
  await page.waitForFunction(() => { const i = document.querySelector("#dlg .holo-card img"); return i?.complete && i.naturalWidth === 600; });
  assert.equal(await page.locator("#dlg .holo-card img").evaluate(i => i.src), BASE.replace("/fr/", "/en/") + "1/high.webp");
});

test("extension de secours gardée par une version précédente : toujours « ✓ Disponible », et rien n'est retéléchargé", async t => {
  const demandes = [];
  const { page } = await ouvrir(t, normal, { sw: true, secours: async context => {
    await context.route("**/data/image-fallbacks.json", r => r.fulfill({ json: { p: Object.fromEntries(cartes.map(c => [c.id, "abc/" + c.localId])) } }));
    await context.route("https://images.scrydex.com/pokemon/abc-**", r => { demandes.push(r.request().url()); return r.fulfill({ contentType: "image/svg+xml", headers: { "access-control-allow-origin": "*" }, body: svg(367, 512) }); });
  } });
  await page.evaluate(() => navigator.serviceWorker.ready);
  const ranger = de => page.evaluate(async ([de, n, corps]) => {
    await caches.delete("images-petites-v1"); await caches.delete("images-v2");
    const c = await caches.open("images-v2");
    for(let i = de; i <= n; i++) await c.put(`https://images.pokemontcg.io/abc/${i}_hires.png`, new Response(corps, { headers: { "content-type": "image/svg+xml" } }));
  }, [de, N, svg(734, 1024)]);
  // La page est quittée avant de préparer le cache : ses propres images ne doivent pas s'y ajouter
  await page.goto(env.url + "?r=0");
  await ranger(1);
  demandes.length = 0;
  await page.goto(env.url + "?r=1#set-sv99");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const btn = page.locator("#keepOffline");
  await page.waitForFunction(() => document.querySelector("#keepOffline")?.hidden === false);
  assert.equal(await btn.textContent(), "✓ Disponible hors ligne");
  await page.waitForFunction(() => { const i = document.querySelector('.card[data-id="sv99-1"] img'); return i?.complete && i.naturalWidth === 734; });
  assert.deepEqual(demandes, [], "les images gardées servent");
});

test("carte affichée avec l'image anglaise : la toucher ouvre sa fiche, sans changer le filtre", async t => {
  const { page } = await ouvrir(t, (r, url) => url.includes("/fr/") ? r.abort() : normal(r, url));
  await page.waitForFunction(() => document.querySelector('.card[data-id="sv99-1"] img')?.src.includes("/en/"));
  await page.locator('.card[data-id="sv99-1"] img').click();
  await page.locator("#dlg[open] h2", { hasText: "Carte 1" }).waitFor({ timeout: 5000 });
  assert.equal(await page.locator('[data-f="all"]').getAttribute("aria-pressed"), "true", "avant : le filtre perdait sa sélection");
});
