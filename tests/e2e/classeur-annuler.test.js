// « Annuler » après « Vers un autre classeur » : les cartes reviennent ET quittent le classeur cible.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const OWNED = { "sv01-001": true, "sv01-002": true, "sv01-003": true, "sv01-004": true };

async function deplacer(page, vers){
  await page.locator(".bd-pocket").first().waitFor();
  await page.locator('[data-act="edit"]').first().click();
  await page.locator('.bd-pocket[data-id="sv01-001"]').click();
  await page.locator('.bd-pocket[data-id="sv01-002"]').click();
  await page.locator('.bd-selbar [data-act="sel-move"]').click();
  await page.locator(`.bd-choice[data-to="${vers}"]`).click();
  await page.waitForFunction(() => !binders.a.slots.includes("sv01-001"));
}
const toast = page => page.evaluate(() => { const t = document.querySelector("#toast"); return t && !t.hidden ? t.textContent : ""; });

test("« Annuler » après « Vers un autre classeur » : les cartes reviennent, et quittent l'autre classeur (pas de double)", async () => {
  const a = B.create({ id: "a", cols: 3, rows: 3, sheets: 1, name: "Classeur A", content: ["sv01-001", "sv01-002", "sv01-003"], source: { kind: "pick" } });
  const b = B.create({ id: "b", cols: 3, rows: 3, sheets: 1, name: "Classeur B", content: ["sv01-004"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.owned": OWNED, "pk.binders": { a, b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await deplacer(page, "b");
  assert.deepEqual(await page.evaluate(() => binders.b.slots.filter(Boolean).sort()), ["sv01-001", "sv01-002", "sv01-004"]);
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => binders.a.slots.includes("sv01-001"));
  const r = await page.evaluate(() => ({ a: binders.a.slots.slice(0, 3), b: binders.b.slots.filter(Boolean), bSheets: binders.b.sheets, bRenvoi: "_renvoi" in binders.a }));
  assert.deepEqual(r.a, ["sv01-001", "sv01-002", "sv01-003"], "A retrouve ses cartes à leur place");
  assert.deepEqual(r.b, ["sv01-004"], "B ne garde pas les cartes en double");
  assert.equal(r.bSheets, 1);
  assert.equal(r.bRenvoi, false, "rien de technique enregistré dans le classeur");
  assert.equal(await toast(page), "Déplacement annulé : 2 cartes revenues de « Classeur B »");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Annuler » après un déplacement vers « Un nouveau classeur » : le nouveau classeur, resté vide, disparaît", async () => {
  const a = B.create({ id: "a", cols: 3, rows: 3, sheets: 1, name: "Classeur A", content: ["sv01-001", "sv01-002", "sv01-003"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.owned": OWNED, "pk.binders": { a } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await deplacer(page, "");
  assert.equal(await page.evaluate(() => Object.keys(binders).length), 2);
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => binders.a.slots.includes("sv01-001"));
  assert.deepEqual(await page.evaluate(() => Object.keys(binders)), ["a"], "le classeur créé par le geste annulé a disparu");
  assert.equal(await toast(page), "Déplacement annulé : 2 cartes revenues de « Nouveau classeur »");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
