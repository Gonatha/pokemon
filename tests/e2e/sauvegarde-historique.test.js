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
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.valueHist": HIST } });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.locator('.card[data-id="sv01-001"]').waitFor();
  const [dl] = await Promise.all([a.waitForEvent("download"), a.evaluate(() => document.querySelector("#exportBtn").click())]);
  const fichier = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.ok(fichier.valueHist, "l'historique est dans la sauvegarde");
  for(const j of HIST.days) assert.ok(fichier.valueHist.days.some(x => x.d === j.d && x.v === j.v), `jour ${j.d} exporté`);
  await a.context().close();

  // Nouveau téléphone : rien sur l'appareil
  const b = await openApp(env.browser, env.url, { hash: "set-sv01" });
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
