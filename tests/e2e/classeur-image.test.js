// « Retirer l'image » ne retire que la partie choisie (Couverture, Tout le classeur, Page N). Avant, retirer la photo
// d'une page effaçait aussi la couverture et le fond, sans retour possible (les photos ne sont pas synchronisées).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PARTS = ["cover", "bg", "p0"];
const classeur = () => ({ ...B.create({ id: "a", cols: 2, rows: 1, sheets: 2, name: "Classeur A",
  content: ["sv01-001", "sv01-002"], source: { kind: "pick" } }), bg: "img", pageBg: { 0: "img" } });
const photos = page => page.evaluate(parts => Object.fromEntries(parts.map(k => [k, localStorage.getItem("pk.binderImg.a." + k) != null])), PARTS);
const etat = page => page.evaluate(() => { const b = JSON.parse(localStorage.getItem("pk.binders")).a; return { bg: b.bg, p0: (b.pageBg || {})[0] || null }; });

async function ouvrir(){
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: classeur() } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.evaluate(([parts, png]) => parts.forEach(k => localStorage.setItem("pk.binderImg.a." + k, png)), [PARTS, PNG]);
  await page.locator('[data-act="style"]').click();
  await page.locator("#bsNoImg").waitFor();
  return page;
}
const message = page => page.evaluate(() => { const t = document.querySelector(".toast"); return t && !t.hidden ? t.textContent : ""; });

test("classeur : « Retirer l'image » sur une page ne retire que la photo de cette page", async () => {
  const page = await ouvrir();
  await page.locator('[data-scope="page"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: false }, "couverture et fond gardés");
  assert.deepEqual(await etat(page), { bg: "img", p0: null });
  assert.equal(await message(page), "Image retirée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : « Retirer l'image » sur la couverture (par défaut) garde le fond et les pages ; le fond seul ensuite", async () => {
  const page = await ouvrir();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: false, bg: true, p0: true });
  assert.deepEqual(await etat(page), { bg: "img", p0: "img" });
  // Rien de plus sur la couverture : c'est dit, rien d'autre n'est effacé
  await page.locator("#bsNoImg").click();
  assert.match(await message(page), /Pas d'image sur la couverture/);
  assert.deepEqual(await photos(page), { cover: false, bg: true, p0: true });
  // « Tout le classeur » : le fond seulement
  await page.locator('[data-scope="inside"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: false, bg: false, p0: true });
  assert.deepEqual(await etat(page), { bg: null, p0: "img" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : page marquée « image » sans la photo sur cet appareil (synchronisée) → « Retirer » la rend au fond du classeur", async () => {
  const page = await ouvrir();
  await page.evaluate(() => localStorage.removeItem("pk.binderImg.a.p0"));
  await page.locator('[data-scope="page"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await etat(page), { bg: "img", p0: null });
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: false });
  assert.equal(await message(page), "Image retirée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
