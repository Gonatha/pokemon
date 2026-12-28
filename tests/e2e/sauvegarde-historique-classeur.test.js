// L'historique de valeur des classeurs (courbes 7 j / 30 j / 1 an) part dans la sauvegarde exportée et revient à
// l'import sur un nouvel appareil. Avant : absent du fichier, les courbes repartaient de zéro.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const classeur = () => B.create({ id: "a", cols: 2, rows: 1, sheets: 1, name: "Classeur A", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } });
const HIST = { a: { days: [{ d: "2026-11-01", v: 2, mk: 0, ch: 2 }, { d: "2026-11-02", v: 3, mk: 1, ch: 0 }, { d: "2026-11-03", v: 4, mk: 1, ch: 0 }],
  snap: { d: "2026-11-03", cards: { "sv01-001": [400, 1] } }, prev: { d: "2026-11-02", cards: { "sv01-001": [300, 1] } } } };
const jours = page => page.evaluate(() => ((JSON.parse(localStorage.getItem("pk.binderHist") || "{}").a || {}).days || []).map(x => x.d));

test("sauvegarde : l'historique des classeurs est exporté, puis récupéré sur un appareil vierge (sans rien écraser)", async () => {
  const a = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { a: classeur() }, "pk.binderHist": HIST } });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.waitForFunction(() => !!document.querySelector("#exportBtn"));
  const [dl] = await Promise.all([a.waitForEvent("download"), a.evaluate(() => document.querySelector("#exportBtn").click())]);
  const fichier = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.ok(fichier.binderHist && fichier.binderHist.a, "l'historique du classeur est dans la sauvegarde");
  for(const j of HIST.a.days) assert.ok(fichier.binderHist.a.days.some(x => x.d === j.d && x.v === j.v), `jour ${j.d} exporté`);
  await a.context().close();

  // Nouveau téléphone : rien sur l'appareil
  const b = await openApp(env.browser, env.url, { hash: "classeurs" });
  await b.setViewportSize({ width: 390, height: 844 });
  await b.waitForFunction(() => !!document.querySelector("#importFile"));
  await b.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await b.waitForFunction(() => ((JSON.parse(localStorage.getItem("pk.binderHist") || "{}").a || {}).days || []).some(x => x.d === "2026-11-01"), null, { timeout: 5000 });
  const recus = await jours(b);
  for(const j of HIST.a.days) assert.ok(recus.includes(j.d), `jour ${j.d} récupéré`);
  assert.match(await b.locator(".toast").innerText(), /historique récupéré pour 1 classeur/);
  // Le classeur ouvert (son historique relevé du jour) ne réécrit pas l'ancien : les jours importés restent
  await b.evaluate(() => { location.hash = "classeur-a"; });
  await b.locator(".bd-where").waitFor();
  await b.waitForTimeout(800);
  for(const j of HIST.a.days) assert.ok((await jours(b)).includes(j.d), `jour ${j.d} toujours là après l'ouverture du classeur`);
  // Réimporter : rien de nouveau
  await b.locator("#importFile").setInputFiles({ name: "sauvegarde2.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await b.waitForTimeout(400);
  assert.doesNotMatch(await b.locator(".toast").innerText(), /historique récupéré/);
  assert.deepEqual(b.errors, []);
  await b.context().close();
});

test("historique des classeurs : un onglet resté ouvert sur le classeur ne réécrit pas l'ancien après un import ailleurs", async () => {
  const a = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { a: classeur() } } });
  await a.locator(".bd-where").waitFor();
  const b = await a.context().newPage();
  await b.goto(env.url + "#classeurs");
  await b.waitForFunction(() => !!document.querySelector("#importFile"));
  const fichier = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: ["sv01-001"], binders: { a: classeur() }, binderHist: HIST };
  await b.locator("#importFile").setInputFiles({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await b.waitForFunction(() => ((JSON.parse(localStorage.getItem("pk.binderHist") || "{}").a || {}).days || []).some(x => x.d === "2026-11-01"));
  // L'onglet A relève à nouveau avec un contenu changé (une carte de plus possédée : son relevé du jour est réécrit)
  await a.evaluate(() => { owned["sv01-002"] = true; LS.set("pk.owned", owned); location.hash = "classeurs"; });
  await a.evaluate(() => { location.hash = "classeur-a"; });
  await a.locator(".bd-where").waitFor();
  await a.waitForFunction(() => ((JSON.parse(localStorage.getItem("pk.binderHist") || "{}").a || {}).snap?.cards || {})["sv01-002"], null, { timeout: 5000 });
  await a.waitForTimeout(800);
  assert.ok((await jours(a)).includes("2026-11-01"), "jours importés toujours là");
  await a.context().close();
});
