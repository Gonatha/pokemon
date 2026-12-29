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
