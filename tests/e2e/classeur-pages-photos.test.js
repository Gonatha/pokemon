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

const fige = page => page.evaluate(() => { const b = JSON.parse(localStorage.getItem("pk.binders")).a; return { pageBg: b.pageBg, slots: b.slots }; });
const lettres = { p0: "A", p1: "B", p3: "D" };
async function ouvrir(width, extraBg = {}){
  const c = classeur(); c.pageBg = { 0: "img", 1: "img", 3: "img", ...extraBg };
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: c } } });
  await page.setViewportSize({ width, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.evaluate(v => v.forEach(([k, u]) => localStorage.setItem("pk.binderImg.a." + k, u)), Object.entries(lettres).map(([k, l]) => [k, png(l)]));
  await page.locator('[data-act="edit"]').click();
  return page;
}
async function deplacer(page, from, to){
  await page.locator('[data-act="pages"]').first().click();
  await page.locator('.bp-thumb[data-face="3"]').waitFor();
  await glisser(page, from, to);
  await page.locator(".bp-grid").waitFor();
  // La fermeture redessine le classeur après coup (évènement « close ») : attendre le nouveau dessin, pas seulement
  // la disparition de la fenêtre, sinon on mesure une pochette détachée (vu dans la suite complète)
  await page.evaluate(() => document.querySelector(".bd-pocket").setAttribute("data-vieux", ""));
  await page.keyboard.press("Escape");
  await page.locator(".bd-pocket[data-vieux]").waitFor({ state: "detached" });
}
const annuler = page => page.locator('[data-act="undo"]').click();

for (const width of [390, 1280]) test(`classeur (${width} px) : deux déplacements (dont vers l'arrière) puis deux « Annuler »`, async () => {
  const page = await ouvrir(width, { 9: "#abcdef" });
  const depart = await fige(page);
  await deplacer(page, 2, 0);   // 3 → 1
  assert.deepEqual(await photos(page), { p1: "A", p2: "B", p3: "D" });
  const milieu = await fige(page);
  assert.deepEqual(milieu.pageBg, { 1: "img", 2: "img", 3: "img", 9: "#abcdef" });
  await deplacer(page, 3, 1);
  assert.deepEqual(await photos(page), { p1: "D", p2: "A", p3: "B" });
  await annuler(page);
  assert.deepEqual(await photos(page), { p1: "A", p2: "B", p3: "D" });
  assert.deepEqual(await fige(page), milieu);
  await annuler(page);
  assert.deepEqual(await photos(page), lettres);
  assert.deepEqual(await fige(page), depart);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : page déplacée, puis une carte, puis « Annuler » deux fois ; export entre les deux", async () => {
  const page = await ouvrir(390);
  const depart = await fige(page);
  await deplacer(page, 0, 2);
  const apres = await fige(page);
  const exporte = await page.evaluate(() => CardfolioBinder.exportPhotos(JSON.parse(localStorage.getItem("pk.binders")), Object.keys(localStorage), k => localStorage.getItem(k)).a);
  assert.deepEqual(Object.fromEntries(Object.entries(exporte).map(([k, v]) => [k, v.slice(-1)])), { p0: "B", p2: "A", p3: "D" });
  const a = await page.locator('.bd-pocket[data-slot="0"]').boundingBox(), b = await page.locator('.bd-pocket[data-slot="1"]').boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(s => JSON.stringify(JSON.parse(localStorage.getItem("pk.binders")).a.slots) !== s, JSON.stringify(apres.slots));
  await annuler(page);
  assert.deepEqual(await fige(page), apres);
  assert.deepEqual(await photos(page), { p0: "B", p2: "A", p3: "D" });
  await annuler(page);
  assert.deepEqual(await fige(page), depart);
  assert.deepEqual(await photos(page), lettres);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : stockage plein, ni le déplacement ni « Annuler » ne perdent de photo", async () => {
  const page = await ouvrir(390);
  const depart = await fige(page);
  const plein = on => page.evaluate(on => {
    window.__set = window.__set || Storage.prototype.setItem;
    let refuse = on;   // une seule écriture de photo refusée (deux essais de safeSet compris)
    Storage.prototype.setItem = function (k, v) { if (refuse && k === "pk.binderImg.a.p2") throw new DOMException("plein", "QuotaExceededError"); return window.__set.call(this, k, v); };
  }, on);
  await plein(true);
  await deplacer(page, 0, 2);
  assert.deepEqual(await fige(page), depart);
  assert.deepEqual(await photos(page), lettres);
  assert.equal(await page.locator('[data-act="undo"]').isDisabled(), true, "aucun instantané");
  await plein(false);
  await deplacer(page, 2, 0);
  const apres = await fige(page), ph = await photos(page);
  await page.evaluate(() => { Storage.prototype.setItem = function (k, v) { if (k === "pk.binderImg.a.p0") throw new DOMException("plein", "QuotaExceededError"); return window.__set.call(this, k, v); }; });
  await annuler(page);
  assert.deepEqual(await fige(page), apres, "annulation refusée : rien ne bouge");
  assert.deepEqual(await photos(page), ph);
  await plein(false);
  await annuler(page);
  assert.deepEqual(await fige(page), depart, "l'étape est restée dans la pile");
  assert.deepEqual(await photos(page), lettres);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : photo posée après un déplacement de page, puis « Annuler » → elle revient avec sa page, toujours affichée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: classeur() } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.evaluate(a => localStorage.setItem("pk.binderImg.a.p0", a), png("A"));
  await page.locator('[data-act="edit"]').click();
  await page.locator('[data-act="pages"]').first().click();
  await page.locator('.bp-thumb[data-face="2"]').waitFor();
  await glisser(page, 0, 2);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.binders")).a.pageBg[2] === "img");
  await page.keyboard.press("Escape");
  // Nouvelle photo sur la nouvelle page 1 (ancienne page 2), geste sans instantané
  await page.evaluate(n => { localStorage.setItem("pk.binderImg.a.p0", n); binders.a = { ...binders.a, pageBg: { ...binders.a.pageBg, 0: "img" } }; LS.set("pk.binders", binders); }, png("N"));
  await page.locator('[data-act="undo"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.binders")).a.pageBg[0] === "img" && JSON.parse(localStorage.getItem("pk.binders")).a.slots[0] === "sv01-001");
  assert.deepEqual(await photos(page), { p0: "A", p1: "N" });
  const b = await page.evaluate(() => JSON.parse(localStorage.getItem("pk.binders")).a);
  assert.deepEqual(b.pageBg, { 0: "img", 1: "img" }, "la nouvelle photo garde sa marque « img », avec sa page");
  assert.equal("_pages" in b, false, "l'instantané ne fuit pas dans le classeur enregistré");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
