// Déplacer une page d'un classeur emporte sa photo personnelle (« Voir les pages », mode « Modifier le classeur »).
// Avant, la photo restait au vieux numéro : une autre page l'affichait, et un retrait ou une nouvelle photo à ce
// numéro la détruisait (elle n'est pas synchronisée). « Annuler » la ramène avec sa page.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const png = c => "data:image/png;base64," + c.repeat(8);
// 2 × 1 pochettes, 2 feuilles recto verso : 4 pages ; photo sur la page 1, couleur sur la page 2
const classeur = () => ({ ...B.create({ id: "a", cols: 2, rows: 1, sheets: 2, name: "Classeur A",
  content: ["sv01-001", "sv01-002", "sv01-003", "sv01-004"], source: { kind: "pick" } }), pageBg: { 0: "img", 1: "#123456" } });
const photos = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith("pk.binderImg.a.")).sort().map(k => [k.slice(15), localStorage.getItem(k).slice(-1)])));
const etat = page => page.evaluate(() => { const b = JSON.parse(localStorage.getItem("pk.binders")).a; return { pageBg: b.pageBg, debut: b.slots.slice(0, 2) }; });

async function glisser(page, from, to){
  const a = await page.locator(`.bp-thumb[data-face="${from}"]`).boundingBox(), b = await page.locator(`.bp-thumb[data-face="${to}"]`).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 20, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

test("classeur : une page déplacée emporte sa photo ; « Annuler » la ramène avec elle", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: classeur() } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.evaluate(([a, z]) => { localStorage.setItem("pk.binderImg.a.p0", a); localStorage.setItem("pk.binderImg.a.cover", z); }, [png("A"), png("Z")]);
  await page.locator('[data-act="edit"]').click();
  await page.locator('[data-act="pages"]').first().click();
  await page.locator('.bp-thumb[data-face="2"]').waitFor();

  // Page 1 glissée en position 3 : sa photo, sa marque « img » et ses cartes partent ensemble
  await glisser(page, 0, 2);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.binders")).a.pageBg[2] === "img");
  assert.deepEqual(await photos(page), { cover: "Z", p2: "A" }, "la photo suit sa page, la couverture ne bouge pas");
  assert.deepEqual(await etat(page), { pageBg: { 0: "#123456", 2: "img" }, debut: ["sv01-003", "sv01-004"] });

  // Annuler : tout revient, photo comprise
  await page.keyboard.press("Escape");
  await page.locator('[data-act="undo"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.binders")).a.pageBg[0] === "img");
  assert.deepEqual(await photos(page), { cover: "Z", p0: "A" });
  assert.deepEqual(await etat(page), { pageBg: { 0: "img", 1: "#123456" }, debut: ["sv01-001", "sv01-002"] });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
