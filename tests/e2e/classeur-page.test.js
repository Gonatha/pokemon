// Un classeur se rouvre à la page où on l'a laissé (depuis « Classeurs », ou après un rechargement).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// 2 × 1 pochettes par page : 6 cartes → 3 pages remplies (sur 6 pages : 3 feuilles recto verso)
const classeur = (id, name) => B.create({ id, cols: 2, rows: 1, sheets: 3, name,
  content: ["sv01-001", "sv01-002", "sv01-003", "sv01-004", "sv02-001", "sv02-002"], source: { kind: "pick" } });
const ou = page => page.locator(".bd-where").innerText();
async function suivante(page, n){
  for(let i = 0; i < n; i++){
    const avant = await ou(page);
    await page.locator(".bd-nav.next").click();
    await page.waitForFunction(a => document.querySelector(".bd-where")?.textContent !== a, avant);
  }
}
// Attend le classeur VISÉ (passer d'un classeur à l'autre garde un « .bd-where » à l'écran)
const ouvrir = async (page, id) => {
  await page.evaluate(id => { location.hash = "classeur-" + id; }, id);
  await page.waitForFunction(id => location.hash === "#classeur-" + id && !!document.querySelector(".bd-where") && document.querySelector("h1.bd-name")?.textContent === (id === "a" ? "Classeur A" : "Classeur B"), id);
};
const versListe = async page => { await page.evaluate(() => { location.hash = "classeurs"; }); await page.locator(".bd-where").waitFor({ state: "detached" }); };

test("classeur : rouvert depuis « Classeurs » ou après un rechargement, il reprend à sa page ; chacun la sienne", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: classeur("a", "Classeur A"), b: classeur("b", "Classeur B") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  assert.match(await ou(page), /^Page 1 sur 6$/, "jamais ouvert : page 1");
  await suivante(page, 3);
  assert.match(await ou(page), /^Page 4 sur 6$/);
  await versListe(page);
  await ouvrir(page, "a");
  assert.match(await ou(page), /^Page 4 sur 6$/, "rouvert depuis « Classeurs »");
  // L'autre classeur garde la sienne
  await ouvrir(page, "b");
  assert.match(await ou(page), /^Page 1 sur 6$/);
  await suivante(page, 1);
  await page.reload();
  await page.locator(".bd-where").waitFor();
  assert.match(await ou(page), /^Page 2 sur 6$/, "après un rechargement");
  await ouvrir(page, "a");
  assert.match(await ou(page), /^Page 4 sur 6$/);
  // Propre à l'appareil : jamais dans les données synchronisées
  assert.equal(JSON.stringify(await ls(page, "pk.binders")).includes("face"), false);
  assert.deepEqual(await ls(page, "pk.binderFace"), { a: 3, b: 1 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : page retenue au-delà de la fin (feuilles retirées ailleurs) → dernière page, sans erreur ; supprimé → oubliée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.binders": { a: classeur("a", "Classeur A") }, "pk.binderFace": { a: 40, zz: 2 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrir(page, "a");
  assert.match(await ou(page), /^Page 6 sur 6$/);
  // Supprimé : sa page retenue est oubliée (les autres entrées ne bougent pas)
  page.on("dialog", d => d.accept());
  await page.locator('[data-act="more"]').click();
  await page.locator('[data-act="delete"]').click();
  await page.waitForFunction(() => location.hash === "#classeurs");
  assert.deepEqual(await ls(page, "pk.binderFace"), { zz: 2 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("ajout d'une extension à un classeur feuilleté ailleurs : il s'ouvre sur les cartes ajoutées", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv02", storage: { "pk.binders": { a: classeur("a", "Classeur A") }, "pk.binderFace": { a: 0 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv02-002"]').waitFor();
  await page.locator(".acts summary").click();
  await page.locator("#addToBinder").click();
  await page.locator('.bd-choice[data-target="a"]').click();
  await page.locator("#asGo").click();
  await page.waitForFunction(() => location.hash === "#classeur-a");
  await page.locator(".bd-where").waitFor();
  // Les 2 cartes de « Évolutions à Paldea » commencent une nouvelle page, après les 3 remplies : la page 4
  const pages = await page.evaluate(() => [...document.querySelectorAll(".bd-pocket[data-id]")].map(p => p.dataset.id));
  assert.ok(pages.some(id => id.startsWith("sv02-")), `les cartes ajoutées sont à l'écran : ${pages} (${await ou(page)})`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("cartes à ranger, classeur feuilleté ailleurs : il s'ouvre sur les cartes ajoutées", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true, "sv01-004": true, "sv02-001": true, "sv02-002": true },
    "pk.binders": { a: B.create({ id: "a", cols: 2, rows: 1, sheets: 3, name: "A", content: ["sv01-001", "sv01-002", "sv01-003", "sv01-004", "sv02-001"], source: { kind: "pick" } }) }, "pk.binderFace": { a: 0 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-act="shelve"]').click();
  await page.locator('.bd-choice[data-target="a"]').click();
  await page.locator("#shGo").click();
  await page.waitForFunction(() => location.hash === "#classeur-a");
  await page.locator(".bd-where").waitFor();
  assert.equal(await page.locator('.bd-pocket[data-id="sv02-002"]').count(), 1, await ou(page));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Cible pour « Déplacer » et le scan : 2 × 1, 4 cartes (pages 1 et 2 pleines) sur 6 pages
const cible = () => B.create({ id: "b", cols: 2, rows: 1, sheets: 3, name: "Classeur B", content: ["sv01-001", "sv01-002", "sv01-003", "sv01-004"], source: { kind: "pick" } });
async function deplacerVersB(page){
  await page.locator(".bd-pocket").first().waitFor();
  await page.locator('[data-act="edit"]').first().click();
  await page.locator('.bd-pocket[data-id="sv02-001"]').click();
  await page.locator('.bd-pocket[data-id="sv02-002"]').click();
  await page.locator('.bd-selbar [data-act="sel-move"]').click();
  await page.locator('.bd-choice[data-to="b"]').click();
  await page.waitForFunction(() => binders.b.slots.includes("sv02-001"));
}
const sourceA = () => B.create({ id: "a", cols: 2, rows: 1, sheets: 1, name: "Classeur A", content: ["sv02-001", "sv02-002"], source: { kind: "pick" } });

test("« Déplacer » vers un classeur feuilleté ailleurs : ouvert ensuite, il montre les cartes déplacées", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: sourceA(), b: cible() }, "pk.binderFace": { b: 0 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await deplacerVersB(page);
  await ouvrir(page, "b");
  assert.match(await ou(page), /^Page 3 sur \d+$/, "la page des cartes déplacées (après les 4 de B)");
  assert.equal(await page.locator('.bd-pocket[data-id="sv02-001"]').count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Déplacer » puis « Annuler » : le classeur cible retrouve sa page, pas une page vidée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: sourceA(), b: cible() }, "pk.binderFace": { b: 1 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await deplacerVersB(page);
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => !binders.b.slots.includes("sv02-001"));
  await ouvrir(page, "b");
  assert.match(await ou(page), /^Page 2 sur \d+$/, "la page d'avant le déplacement");
  assert.equal(await page.locator('.bd-pocket[data-id="sv01-003"]').count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scan d'une page rangé dans un classeur existant : « Voir le classeur » l'ouvre sur la 1re carte scannée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.binders": { b: cible() }, "pk.binderFace": { b: 0 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#main h1", { hasText: "Mes classeurs" }).waitFor();
  // Le contrat qu'appelle le scan de page (js/multiscan.js) : 2 cases vides puis une carte (grille scannée en partie)
  const r = await page.evaluate(() => BinderUI.importPage([null, null, "sv02-001"], { to: "b" }));
  assert.equal(r.id, "b");
  await ouvrir(page, "b");
  assert.match(await ou(page), /^Page 4 sur \d+$/, "la page de la carte, pas celle des cases vides");
  assert.equal(await page.locator('.bd-pocket[data-id="sv02-001"]').count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
