// Changer le « Prix de référence » met à jour les classeurs (liste et classeur ouvert). Avant, ils restaient aux
// anciens prix alors que le message disait « Prix utilisé : le plus bas ».
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const classeur = B.create({ id: "b1", cols: 2, rows: 2, sheets: 1, name: "Classeur X", content: ["sv01-001"], source: { kind: "pick" } });
const changerMode = (page, mode) => page.evaluate(m => { const s = document.querySelector("#priceMode"); s.value = m; s.dispatchEvent(new Event("change", { bubbles: true })); }, mode);

for(const [hash, sel] of [["classeur-b1", '.bd-page[data-face="0"] .bd-foot'], ["classeurs", ".bl-meta b"]]){
  test(`prix de référence changé : #${hash} suit (moyenne 10 € → le plus bas 1 €)`, async () => {
    const prices = { "sv01-001": { v: 2, t: Date.now(), cm: { avg30: 10, low: 1, trend: 5 } } };
    const page = await openApp(env.browser, env.url, { hash, storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: classeur }, "pk.prices": prices } });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(sel).first().waitFor();
    await page.waitForFunction(s => /10,00/.test(document.querySelector(s)?.textContent || ""), sel, { timeout: 5000 });
    await changerMode(page, "low");
    await page.waitForFunction(s => /1,00/.test(document.querySelector(s)?.textContent || ""), sel, { timeout: 5000 }).catch(() => {});
    assert.match(await page.locator(sel).first().innerText(), /1,00\s€/, "la valeur du classeur suit le prix choisi");
    assert.doesNotMatch(await page.locator(sel).first().innerText(), /10,00/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

// Le menu « Plus » reste à portée même liste défilée : changer de prix ne doit pas renvoyer en haut de la liste
test("prix de référence changé, liste des classeurs défilée : la page ne remonte pas", async () => {
  const binders = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ["b" + i, { ...classeur, id: "b" + i, name: "Classeur " + i }]));
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": binders } });
  await page.setViewportSize({ width: 390, height: 600 });
  await page.locator(".bl-item").nth(11).waitFor();
  await page.evaluate(() => window.scrollTo(0, 500));
  const repere = () => page.evaluate(() => Math.round(document.querySelectorAll(".bl-item")[6].getBoundingClientRect().top));
  const avant = await repere();
  await changerMode(page, "low");
  await page.waitForTimeout(500);
  assert.ok(Math.abs(await repere() - avant) <= 2, `la liste a sauté : ${avant} → ${await repere()} px`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Le changement de prix ne doit pas apparaître comme une baisse « marché » dans la fenêtre de valeur
test("prix de référence changé : la fenêtre de valeur n'invente ni baisse de marché ni évolution", async () => {
  const prices = { "sv01-001": { v: 2, t: Date.now(), cm: { avg30: 10, low: 1, trend: 5 } } };
  const hier = require("../../js/core.js").localDay(new Date(Date.now() - 864e5));
  const hist = { b1: { days: [{ d: hier, v: 10, mk: 0, ch: 0 }], snap: { d: hier, mode: "avg30", cards: { "sv01-001": [1000, 1] } }, prev: null } };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: classeur }, "pk.prices": prices, "pk.binderHist": hist } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => /10,00/.test(document.querySelector(".bd-value b")?.textContent || ""));
  await changerMode(page, "low");
  await page.waitForFunction(() => /1,00/.test(document.querySelector(".bd-value b")?.textContent || "") && !/10,00/.test(document.querySelector(".bd-value b").textContent));
  await page.locator(".bd-value").click();
  const evo = await page.locator("#bdDlg .bf-evo").first().innerText();
  assert.match(evo, /marché 0,00\s€/, evo);
  assert.doesNotMatch(evo, /9,00/, evo);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// « Prix de référence » changé dans un AUTRE onglet : celui-ci le relit (avant : il gardait l'ancien, affichait les
// anciens prix et réécrivait l'historique de la valeur avec l'ancien mode). Prix des fixtures : moyenne 5 €, bas 2,50 €
test("prix de référence changé dans un autre onglet : cet onglet suit, sans rien réécrire ni annoncer", async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await a.setViewportSize({ width: 390, height: 844 });
  const b = await a.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.locator('.card[data-id="sv01-001"]').waitFor();
  // A ouvre la fiche de la carte ; B change le mode
  await a.locator('[data-open="sv01-001"]').first().click();
  await a.waitForFunction(() => /^5,00/.test(document.querySelector("#dlg .price-main b")?.textContent || ""), null, { timeout: 10000 });
  await a.evaluate(() => { window.__ecrits = []; const set = Storage.prototype.setItem; Storage.prototype.setItem = function(k, v){ window.__ecrits.push(k); return set.call(this, k, v); }; });
  await changerMode(b, "low");
  await a.waitForFunction(() => document.querySelector("#priceMode").value === "low", null, { timeout: 5000 });
  await a.waitForFunction(() => /^2,50/.test(document.querySelector("#dlg .price-main b")?.textContent || ""), null, { timeout: 5000 });
  assert.match(await a.locator("#dlg .price-main").innerText(), /prix le plus bas/i, "la fiche ouverte suit");
  await a.locator("#dlg .close").click();
  await a.waitForFunction(() => /2,50/.test(document.querySelector('.card[data-id="sv01-001"] .price')?.textContent || ""), null, { timeout: 5000 });
  assert.equal(await a.locator("#toast", { hasText: "Prix utilisé" }).count(), 0, "pas de message dans l'onglet qui suit");
  assert.ok(!(await a.evaluate(() => window.__ecrits)).includes("pk.priceMode"), "le mode n'est pas réécrit");
  // Un recalcul ici écrit l'historique avec le mode choisi ailleurs
  await a.evaluate(() => updateGlobal());
  await a.waitForFunction(() => JSON.parse(localStorage.getItem("pk.valueHist") || "null")?.cur?.mode === "low", null, { timeout: 5000 });
  assert.deepEqual(a.errors, []);
  await a.context().close();
});

// Deux onglets : A suit, B change (ou abîme) le réglage
async function deuxOnglets({ hash, storage, hashB = "set-sv01" }){
  const a = await openApp(env.browser, env.url, { hash, storage });
  await a.setViewportSize({ width: 390, height: 844 });
  const b = await a.context().newPage();
  b.on("pageerror", e => a.errors.push("onglet B : " + e.message));
  await b.goto(env.url + "#" + hashB);
  await b.locator("#priceMode").waitFor({ state: "attached" });
  return { a, b };
}

test("prix de référence changé ailleurs pendant la saisie d'un prix perso : la saisie n'est pas perdue", async () => {
  const { a, b } = await deuxOnglets({ hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await a.locator('[data-open="sv01-001"]').first().click();
  await a.waitForFunction(() => /^5,00/.test(document.querySelector("#dlg .price-main b")?.textContent || ""), null, { timeout: 10000 });
  await a.locator('#dlg details[data-k="own"] summary').click();
  await a.locator("#myPrice").pressSequentially("9,99");
  await a.evaluate(() => { document.querySelector("#myPrice").__marque = true; });
  await changerMode(b, "low");
  await a.waitForFunction(() => document.querySelector("#priceMode").value === "low", null, { timeout: 5000 });
  // La grille derrière suit (le changement a bien été traité), la fiche n'est pas redessinée
  await a.waitForFunction(() => /2,50/.test(document.querySelector('.card[data-id="sv01-001"] .price')?.textContent || ""), null, { timeout: 5000 });
  await a.waitForTimeout(500);   // une fiche se remplit de façon asynchrone
  const champ = await a.evaluate(() => { const c = document.querySelector("#myPrice"); return { v: c?.value, memeChamp: !!c?.__marque, focus: document.activeElement === c }; });
  assert.deepEqual(champ, { v: "9,99", memeChamp: true, focus: true });
  await a.locator("#myPrice").press("Enter");
  await a.waitForFunction(() => JSON.parse(localStorage.getItem("pk.custom") || "{}")["sv01-001"] === 9.99, null, { timeout: 5000 });
  assert.deepEqual(a.errors, []);
  await a.context().close();
});

test("prix de référence changé ailleurs : le classeur ouvert dans cet onglet suit (10 € → 1 €)", async () => {
  const prices = { "sv01-001": { v: 2, t: Date.now(), cm: { avg30: 10, low: 1, trend: 5 } } };
  const { a, b } = await deuxOnglets({ hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: classeur }, "pk.prices": prices } });
  await a.waitForFunction(() => /10,00/.test(document.querySelector('.bd-page[data-face="0"] .bd-foot')?.textContent || "") && /10,00/.test(document.querySelector(".bd-value b")?.textContent || ""), null, { timeout: 5000 });
  await changerMode(b, "low");
  await a.waitForFunction(() => [".bd-page[data-face=\"0\"] .bd-foot", ".bd-value b"].every(s => { const t = document.querySelector(s)?.textContent || ""; return /1,00/.test(t) && !/10,00/.test(t); }), null, { timeout: 5000 });
  assert.equal(await a.locator("#priceMode").inputValue(), "low");
  assert.deepEqual(a.errors, []);
  await a.context().close();
});

// Valeur abîmée ou hostile dans pk.priceMode : ignorée. Départ en « le plus bas » (pas la valeur par défaut) :
// « rien n'a changé » prouve ainsi qu'elle n'a pas non plus ramené à la moyenne
test("prix de référence hostile écrit par un autre onglet (« constructor »…) : ignoré, aucune erreur", async () => {
  const { a, b } = await deuxOnglets({ hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.priceMode": "low" } });
  const prix = () => a.locator('.card[data-id="sv01-001"] .price').textContent();
  await a.waitForFunction(() => /2,50/.test(document.querySelector('.card[data-id="sv01-001"] .price')?.textContent || ""), null, { timeout: 10000 });
  await a.evaluate(() => { window.__recus = []; addEventListener("storage", e => { if(e.key === "pk.priceMode") window.__recus.push(e.newValue); }); });
  const hostiles = ['"constructor"', '"__proto__"', '"toString"', '["avg30"]', '{"toString":1}', "null", "42"];
  for(const [i, v] of hostiles.entries()){
    await b.evaluate(v => localStorage.setItem("pk.priceMode", v), v);
    await a.waitForFunction(n => window.__recus.length === n, i + 1, { timeout: 5000 });
    await a.evaluate(() => updateGlobal());
    assert.deepEqual(await a.evaluate(() => [priceMode, document.querySelector("#priceMode").value]), ["low", "low"], v);
    assert.match(await prix(), /2,50/, v);
  }
  assert.deepEqual(a.errors, []);
  await a.context().close();
});

test("stockage vidé par un autre onglet : le prix de référence revient à celui par défaut", async () => {
  const { a, b } = await deuxOnglets({ hash: "set-sv01", storage: { "pk.priceMode": "low" } });
  assert.equal(await a.locator("#priceMode").inputValue(), "low");
  await b.evaluate(() => localStorage.clear());
  await a.waitForFunction(() => document.querySelector("#priceMode").value === "avg30" && priceMode === "avg30", null, { timeout: 5000 });
  assert.deepEqual(a.errors, []);
  await a.context().close();
});
