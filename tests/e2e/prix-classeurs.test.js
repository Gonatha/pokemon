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
