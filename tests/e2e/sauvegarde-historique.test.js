// L'historique de la valeur part dans la sauvegarde exportée et revient à l'import sur un nouvel appareil. Avant, il
// n'était pas exporté : changer de téléphone faisait repartir la courbe de zéro.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const snap = (d, prix) => ({ d, mode: "trend", cards: { "sv01-001": [prix, 1] } });
const HIST = { ref: snap("2026-11-02", 3), cur: snap("2026-11-03", 4), days: [{ d: "2026-11-01", v: 2 }, { d: "2026-11-02", v: 3 }, { d: "2026-11-03", v: 4 }] };

test("sauvegarde : l'historique de la valeur est exporté, puis récupéré sur un appareil vierge (sans rien écraser)", async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.valueHist": HIST, "pk.priceMode": "trend" } });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.locator('.card[data-id="sv01-001"]').waitFor();
  const [dl] = await Promise.all([a.waitForEvent("download"), a.evaluate(() => document.querySelector("#exportBtn").click())]);
  const fichier = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.ok(fichier.valueHist, "l'historique est dans la sauvegarde");
  for(const j of HIST.days) assert.ok(fichier.valueHist.days.some(x => x.d === j.d && x.v === j.v), `jour ${j.d} exporté`);
  await a.context().close();

  // Nouveau téléphone : rien sur l'appareil
  // (même mode de prix que l'appareil d'origine : le point de comparaison n'est repris que dans ce cas)
  const b = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.priceMode": "trend" } });
  await b.setViewportSize({ width: 390, height: 844 });
  await b.locator('.card[data-id="sv01-001"]').waitFor();
  await b.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await b.waitForFunction(() => (JSON.parse(localStorage.getItem("pk.valueHist") || "{}").days || []).some(x => x.d === "2026-11-01"), null, { timeout: 5000 });
  const h = await b.evaluate(() => JSON.parse(localStorage.getItem("pk.valueHist")));
  for(const j of HIST.days) assert.ok(h.days.some(x => x.d === j.d && x.v === j.v), `jour ${j.d} récupéré`);
  assert.ok(h.ref && h.ref.d < new Date().toISOString().slice(0, 10), "un point de comparaison d'un jour passé");
  assert.match(await b.locator(".toast").innerText(), /historique de la valeur récupéré \(\d+ jours\)/);
  // Réimporter : rien de nouveau, rien d'écrasé
  await b.locator("#importFile").setInputFiles({ name: "sauvegarde2.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await b.waitForTimeout(400);
  assert.equal((await b.evaluate(() => JSON.parse(localStorage.getItem("pk.valueHist")))).days.length, h.days.length);
  assert.doesNotMatch(await b.locator(".toast").innerText(), /historique/);
  assert.deepEqual(b.errors, []);
  await b.context().close();
});

// Sauvegarde faite dans un autre mode de prix (le mode n'est pas exporté), importée avant que les prix soient chargés
const AUTRE_MODE = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: ["sv01-001"],
  valueHist: { ref: null, cur: { d: "2026-11-03", mode: "low", cards: { "sv01-001": [1000, 1] } }, days: [{ d: "2026-11-03", v: 1000 }] } };
const importer = (p, f) => p.locator("#importFile").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(f)) });

test("sauvegarde : des prix d'un autre mode ne deviennent pas de fausses « baisses »", async () => {
  const p = await openApp(env.browser, env.url);
  await p.setViewportSize({ width: 390, height: 844 });
  await importer(p, AUTRE_MODE);
  await p.waitForFunction(() => localStorage.getItem("pk.valueHist"));
  await p.goto(env.url + "#set-sv01");
  await p.locator('.card[data-id="sv01-001"]').waitFor();
  await p.waitForFunction(() => JSON.parse(localStorage.getItem("pk.valueHist")).cur?.cards["sv01-001"]?.[0] === 5, null, { timeout: 5000 });
  assert.equal(await p.locator(".drop").count(), 0, "prix « le plus bas » comparé à la moyenne 30 jours");
  await p.context().close();
});

test("sauvegarde : l'historique importé n'est pas effacé par un autre onglet resté ouvert", async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-002": true } } });
  await a.locator('.card[data-id="sv01-001"]').waitFor();
  const b = await a.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.locator('.card[data-id="sv01-001"]').waitFor();
  await importer(a, AUTRE_MODE);
  await b.locator('.card.owned[data-id="sv01-001"], .card[data-id="sv01-001"] input:checked').first().waitFor({ state: "attached" });
  await a.waitForTimeout(1500);   // l'autre onglet enregistre son historique avec 600 ms de retard
  const h = await a.evaluate(() => JSON.parse(localStorage.getItem("pk.valueHist")));
  assert.ok(h.days.some(x => x.d === "2026-11-03"), "jour importé toujours là : " + JSON.stringify(h.days));
  await a.context().close();
});

test("deux onglets au repos dans des modes de prix différents : l'historique ne fait pas de va-et-vient", async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await a.locator('.card[data-id="sv01-001"]').waitFor();
  const b = await a.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.locator('.card[data-id="sv01-001"]').waitFor();
  // L'onglet B passe en « le plus bas » (mémoire seulement : l'autre onglet ne relit pas ce réglage)
  await b.evaluate(() => { priceMode = "low"; recordHistory(); });
  await a.waitForTimeout(1500);
  // Compter les écritures de l'historique, au repos, pendant 4 s
  for(const p of [a, b]) await p.evaluate(() => { window.__ecritures = 0; addEventListener("storage", e => { if(e.key === "pk.valueHist") window.__ecritures++; }); });
  await a.waitForTimeout(4000);
  const n = (await a.evaluate(() => window.__ecritures)) + (await b.evaluate(() => window.__ecritures));
  assert.ok(n <= 1, `écritures au repos : ${n}`);
  assert.deepEqual(a.errors, []);
  await a.context().close();
});
