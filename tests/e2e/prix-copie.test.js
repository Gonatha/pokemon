// Fiche servie par la copie du service worker (hors ligne, panne) : son prix garde la date de la copie. Avant, il était
// daté « maintenant » : une copie de la semaine passée passait pour fraîche 24 h et entrait dans l'historique.
// (Le service worker est bloqué dans les e2e : sa réponse marquée est jouée par une route ; sw.js a ses tests à part.)
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const IL_Y_A_3_JOURS = Date.now() - 3 * 864e5;
const copie = ctx => ctx.route(/\/v2\/fr\/cards\/sv01-001$/, r => r.fulfill({ status: 200, contentType: "application/json",
  headers: { "X-Cardfolio-Copie": String(IL_Y_A_3_JOURS), "Access-Control-Expose-Headers": "X-Cardfolio-Copie", "Access-Control-Allow-Origin": "*" },
  body: JSON.stringify(tcgdex(r.request().url())) }));
const prixEnregistre = page => page.evaluate(() => JSON.parse(localStorage.getItem("pk.prices") || "{}")["sv01-001"] || null);

test("fiche servie par une copie de 3 jours : le prix garde sa date (pas frais, redemandé plus tard)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } }, prepare: copie });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.prices") || "{}")["sv01-001"], null, { timeout: 5000 });
  const p = await prixEnregistre(page);
  assert.ok(Math.abs(p.t - IL_Y_A_3_JOURS) < 5000, `daté de la copie, pas de maintenant : ${new Date(p.t).toISOString()}`);
  assert.equal(await page.evaluate(() => priceFresh("sv01-001")), false, "pas frais : il sera redemandé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("un prix déjà connu plus récent n'est pas remplacé par une vieille copie", async () => {
  const hier = Date.now() - 864e5;
  const prices = { "sv01-001": { v: 2, t: hier, cm: { avg30: 7, low: 3, trend: 7 } } };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.prices": prices }, prepare: copie });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  await page.waitForTimeout(500);
  const p = await prixEnregistre(page);
  assert.equal(p.t, hier, "le prix d'hier reste");
  assert.equal(p.cm.avg30, 7);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Actualiser les prix » d'un classeur demande au service worker d'ignorer sa copie (cache « no-cache »)", async () => {
  const B = require("../../js/binder.js");
  const classeur = B.create({ id: "b1", cols: 2, rows: 2, sheets: 1, name: "Classeur X", content: ["sv01-001"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: classeur } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { window.__modes = []; const f = window.fetch; window.fetch = (u, o) => { if(/\/cards\/sv01-001$/.test(String(u))) window.__modes.push(o?.cache || "default"); return f(u, o); }; });
  await page.locator(".bd-value").click();
  await page.locator("#bfRefresh").click();
  await page.waitForFunction(() => window.__modes.length > 0, null, { timeout: 10000 });
  assert.ok((await page.evaluate(() => window.__modes)).every(m => m === "no-cache"), await page.evaluate(() => window.__modes.join(",")));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// « Actualiser les prix » quand le service worker rend ses copies (réseau lent, panne) : pas « Prix à jour »
const toutesEnCopie = (seule) => ctx => ctx.route(/\/v2\/(fr|en)\/cards\/[^/?]+$/, r => {
  const marque = !seule || r.request().url().endsWith("/" + seule);
  return r.fulfill({ status: 200, contentType: "application/json",
    headers: marque ? { "X-Cardfolio-Copie": String(IL_Y_A_3_JOURS), "Access-Control-Expose-Headers": "X-Cardfolio-Copie", "Access-Control-Allow-Origin": "*" } : { "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify(tcgdex(r.request().url())) });
});
// Le bouton est dans le menu « Actions » de l'extension, ouvert comme un doigt le ferait
async function actualiser(page){
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("details.acts > summary").click();
  const b = page.locator("#loadPrices", { hasText: "Actualiser les prix" });
  await b.waitFor({ timeout: 15000 });
  await page.waitForFunction(() => !document.querySelector("#loadPrices").disabled);
  await page.evaluate(() => { window.__toasts = []; const t = document.querySelector("#toast"); new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  await page.locator("#loadPrices").click();
  await page.waitForFunction(() => window.__toasts.some(x => /prix/i.test(x) && !/Prix…/.test(x)), null, { timeout: 15000 });
  return page.evaluate(() => window.__toasts.filter(x => /prix/i.test(x)).pop());
}
// Les 4 prix de sv01 déjà connus (il y a une heure) : le bouton propose « Actualiser les prix »
const PRIX_HIER = Object.fromEntries(["001", "002", "003", "004"].map(n => [`sv01-${n}`, { v: 2, t: Date.now() - 36e5, cm: { avg30: 1, low: 1, trend: 1 } }]));

for(const [cas, seule, attendu] of [
  ["toutes revenues en copie", null, /^Prix non actualisés pour le moment : les derniers connus restent affichés\.$/],
  ["une seule en copie", "sv01-002", /^3 prix actualisés, 1 non : les derniers connus restent affichés\.$/],
]){
  test(`« Actualiser les prix », ${cas} : le message le dit (avant : « Prix à jour »)`, async () => {
    const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.prices": PRIX_HIER }, prepare: toutesEnCopie(seule) });
    assert.match(await actualiser(page), attendu);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test("« Actualiser les prix » sur un réseau normal : toujours « Prix à jour »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.prices": PRIX_HIER } });
  assert.equal(await actualiser(page), "Prix à jour");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Mélange : des cartes revenues en copie ET des cartes en panne (503 dans les deux langues)
const melange = (copies, pannes) => ctx => ctx.route(/\/v2\/(fr|en)\/cards\/[^/?]+$/, r => {
  const id = r.request().url().split("/").pop();
  if(pannes.includes(id)) return r.fulfill({ status: 503, body: "{}", headers: { "Access-Control-Allow-Origin": "*" } });
  const h = { "Access-Control-Allow-Origin": "*" };
  if(copies.includes(id)) Object.assign(h, { "X-Cardfolio-Copie": String(IL_Y_A_3_JOURS), "Access-Control-Expose-Headers": "X-Cardfolio-Copie" });
  return r.fulfill({ status: 200, contentType: "application/json", headers: h, body: JSON.stringify(tcgdex(r.request().url())) });
});
for(const [cas, copies, pannes, attendu] of [
  ["1 copie + 1 panne : total des non actualisés = 2", ["sv01-002"], ["sv01-003"], "2 prix actualisés, 2 non : les derniers connus restent affichés."],
  ["2 copies + 2 pannes : aucun actualisé", ["sv01-001", "sv01-002"], ["sv01-003", "sv01-004"], "Prix non actualisés pour le moment : les derniers connus restent affichés."],
  ["pannes seules : message d'avant inchangé", [], ["sv01-003"], "3 prix chargés, 1 indisponibles"],
  ["toutes en panne, aucune copie", [], ["sv01-001", "sv01-002", "sv01-003", "sv01-004"], "Prix indisponibles pour le moment : les prix connus restent affichés."],
]){
  test(`« Actualiser les prix », ${cas}`, async () => {
    const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.prices": PRIX_HIER }, prepare: melange(copies, pannes) });
    assert.equal(await actualiser(page), attendu);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test("« Charger les prix » (non forcé) avec des copies : message inchangé (« Prix à jour »)", async () => {
  let copies = 0;
  // Hors ligne à l'ouverture : le chargement automatique ne part pas, le bouton reste « Charger les prix »
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: async ctx => {
    await ctx.addInitScript(() => { window.__enLigne = false; Object.defineProperty(Navigator.prototype, "onLine", { get: () => window.__enLigne }); });
    await ctx.route(/\/v2\/(fr|en)\/cards\/[^/?]+$/, r => { copies++; return r.fulfill({ status: 200, contentType: "application/json",
      headers: { "X-Cardfolio-Copie": String(IL_Y_A_3_JOURS), "Access-Control-Expose-Headers": "X-Cardfolio-Copie", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(tcgdex(r.request().url())) }); });
  } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-001"]').waitFor();
  assert.equal(copies, 0, "rien n'est chargé hors ligne");
  await page.evaluate(() => { window.__enLigne = true; });
  await page.locator("details.acts > summary").click();
  await page.locator("#loadPrices", { hasText: "Charger les prix" }).waitFor();   // donc non forcé
  await page.evaluate(() => { window.__toasts = []; const t = document.querySelector("#toast"); new MutationObserver(() => window.__toasts.push(t.textContent)).observe(t, { childList: true, characterData: true, subtree: true }); });
  await page.locator("#loadPrices").click();
  await page.waitForFunction(() => window.__toasts.some(x => /prix/i.test(x) && !/Prix…/.test(x)), null, { timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__toasts.filter(x => /prix/i.test(x)).pop()), "Prix à jour");
  assert.equal(copies, 4, "les 4 cartes ont été servies en copie");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
