// Les photos de classeur (couverture, fond, pages) suivent la sauvegarde exportée : avant, un changement de
// téléphone les perdait (elles ne sont pas synchronisées).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { setup, openApp, ls } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const COUV = "data:image/jpeg;base64,/9j/AAAA", FOND = "data:image/png;base64,iVBORw0K", PAGE = "data:image/png;base64,iVBORw1K";
const classeur = () => ({ ...B.create({ id: "a", cols: 3, rows: 3, sheets: 2, name: "Mon classeur", content: ["sv01-001"], source: { kind: "pick" } }),
  color: "#123456", bg: "img", pageBg: { 1: "img" }, updated: Date.now() - 60000 });
const photos = page => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith("pk.binderImg.")).map(k => [k, localStorage.getItem(k)])));
const toast = page => page.evaluate(() => { const t = document.querySelector("#toast"); return t && !t.hidden ? t.textContent : ""; });
async function importer(page, data){
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(data)) });
}
// Seules les photos de l'appareil d'origine (posées brutes, comme l'app les écrit)
const avecPhotos = async ctx => ctx.addInitScript(([c, f, p]) => {
  if(sessionStorage.getItem("__photos")) return; sessionStorage.setItem("__photos", "1");
  localStorage.setItem("pk.binderImg.a.cover", c); localStorage.setItem("pk.binderImg.a.bg", f); localStorage.setItem("pk.binderImg.a.p1", p);
}, [COUV, FOND, PAGE]);

test("exportée avec ses photos, la sauvegarde les rend sur un appareil vierge", async () => {
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { a: classeur() } }, prepare: avecPhotos });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => document.querySelector("#exportBtn").click())]);
  const data = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.deepEqual(data.photos, { a: { cover: COUV, bg: FOND, p1: PAGE } });
  assert.equal(await toast(page), "Sauvegarde exportée, avec 3 photos de classeur");
  await page.context().close();
  // Nouveau téléphone
  const neuf = await openApp(env.browser, env.url);
  await neuf.setViewportSize({ width: 390, height: 844 });
  await neuf.locator("#homeQ").waitFor();
  await importer(neuf, data);
  await neuf.waitForFunction(() => !!localStorage.getItem("pk.binderImg.a.cover"));
  assert.deepEqual(await photos(neuf), { "pk.binderImg.a.cover": COUV, "pk.binderImg.a.bg": FOND, "pk.binderImg.a.p1": PAGE });
  assert.match(await toast(neuf), /1 classeur récupéré, 3 photos de classeur récupérées/);
  assert.deepEqual(neuf.errors, []);
  await neuf.context().close();
});

test("classeur déjà là (arrivé par la synchro, sans ses photos) : seules les photos reviennent, rien n'est tamponné", async () => {
  const data = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: ["sv01-001"], details: {}, binders: { a: classeur() },
    photos: { a: { cover: COUV, bg: FOND, p1: PAGE } } };
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { a: classeur() }, "pk.stamps": { "x": 1 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  await importer(page, data);
  await page.waitForFunction(() => !!localStorage.getItem("pk.binderImg.a.p1"));
  assert.equal(await toast(page), "Cartes déjà là ; 3 photos de classeur récupérées ; 1 classeur déjà présent, gardé tel quel");
  assert.equal(JSON.stringify(await ls(page, "pk.stamps")).includes("binderImg"), false, "photos jamais tamponnées (pas synchronisées)");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("une photo de l'appareil est gardée ; une couverture remplacée par une couleur ne revient pas", async () => {
  const data = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: [], details: {}, binders: { a: classeur() },
    photos: { a: { cover: COUV, bg: FOND, p1: PAGE } } };
  // Sur l'appareil : couverture devenue rouge (photo retirée), fond repassé en couleur, page 1 avec SA photo
  const local = { ...classeur(), color: "#ff0000", bg: "#ffffff" };
  const page = await openApp(env.browser, env.url, { storage: { "pk.binders": { a: local } },
    prepare: ctx => ctx.addInitScript(() => { if(!sessionStorage.getItem("__p")){ sessionStorage.setItem("__p", "1"); localStorage.setItem("pk.binderImg.a.p1", "data:image/png;base64,MIENNE"); } }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  await importer(page, data);
  await page.waitForFunction(() => /classeur/.test(document.querySelector("#toast")?.textContent || ""));
  assert.deepEqual(await photos(page), { "pk.binderImg.a.p1": "data:image/png;base64,MIENNE" });
  assert.doesNotMatch(await toast(page), /photo/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("mémoire pleine : le classeur est importé, les photos non récupérées sont dites", async () => {
  const data = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: [], details: {}, binders: { a: classeur() },
    photos: { a: { cover: COUV, bg: FOND } } };
  const page = await openApp(env.browser, env.url, { prepare: ctx => ctx.addInitScript(() => {
    const ecrire = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v){ if(String(k).startsWith("pk.binderImg.")) throw new DOMException("plein", "QuotaExceededError"); return ecrire.call(this, k, v); };
  }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  await importer(page, data);
  await page.waitForFunction(() => /non récupérées/.test(document.querySelector("#toast")?.textContent || ""));
  assert.match(await toast(page), /1 classeur récupéré ; 2 photos de classeur non récupérées : mémoire de l'appareil pleine/);
  assert.ok((await ls(page, "pk.binders")).a, "le classeur, lui, est là");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("mémoire pleine, classeur déjà là : jamais « Rien de nouveau » quand des photos n'ont pas pu revenir", async () => {
  const data = { app: "classeur-pokemon", version: 1, date: new Date().toISOString(), owned: [], details: {}, binders: { a: classeur() },
    photos: { a: { cover: COUV, bg: FOND } } };
  const page = await openApp(env.browser, env.url, { storage: { "pk.binders": { a: classeur() } }, prepare: ctx => ctx.addInitScript(() => {
    const ecrire = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v){ if(String(k).startsWith("pk.binderImg.")) throw new DOMException("plein", "QuotaExceededError"); return ecrire.call(this, k, v); };
  }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  await importer(page, data);
  await page.waitForFunction(() => /non récupérées/.test(document.querySelector("#toast")?.textContent || ""));
  assert.equal(await toast(page), "1 classeur déjà présent, gardé tel quel ; 2 photos de classeur non récupérées : mémoire de l'appareil pleine");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("export : une photo de fond remplacée par une couleur ne part pas dans le fichier", async () => {
  const page = await openApp(env.browser, env.url, { storage: { "pk.binders": { a: { ...classeur(), bg: "#ffffff", pageBg: {} } } }, prepare: avecPhotos });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => document.querySelector("#exportBtn").click())]);
  const data = JSON.parse(fs.readFileSync(await dl.path(), "utf8"));
  assert.deepEqual(data.photos, { a: { cover: COUV } }, "seule la couverture, encore utilisée");
  assert.equal(await toast(page), "Sauvegarde exportée, avec 1 photo de classeur");
  await page.context().close();
});
