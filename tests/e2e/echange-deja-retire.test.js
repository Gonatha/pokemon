// Échange accepté ; en attendant la confirmation de l'autre, je remets la carte et la retire moi-même (« − »).
// Quand l'autre confirme, l'échange ne la retire pas une 2e fois (avant : mon dernier exemplaire disparaissait).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001", BOB = "bbbbbbbb-0000-0000-0000-000000000002";

function serveur(){
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  // Bob donne Carapuce, Alice donne Pikachu (elle en a 2, dont 1 à échanger)
  fake.trades.push({ id: "t1", proposer: BOB, recipient: ALICE, give: [{ card_id: "sv01-003", name: "Carapuce", value: 4.8 }], receive: [{ card_id: "sv01-001", name: "Pikachu", value: 5 }],
    status: "accepted", proposer_done: false, recipient_done: true, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  return fake;
}
const pikachu = page => page.evaluate(() => ({ a: !!owned["sv01-001"], q: items["sv01-001"]?.q ?? 0, t: items["sv01-001"]?.t ?? 0 }));

test("échange : carte retirée à la main depuis l'accord → pas retirée une 2e fois quand l'autre confirme, et c'est dit", { timeout: 60000 }, async () => {
  const fake = serveur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("pk.tradeAccord") || "{}")).length === 1, null, { timeout: 5000 });
  // Alice remet Pikachu à Bob et le retire elle-même (« − » : 2 → 1)
  await page.evaluate(() => { items["sv01-001"] = { ...items["sv01-001"], q: 1 }; LS.set("pk.items", items); });
  // Bob confirme ; Alice revient sur l'onglet : l'échange s'applique
  Object.assign(fake.trades[0], { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /Terminée/.test(document.querySelector('.trade[data-trade="t1"]')?.textContent || ""), null, { timeout: 10000 });
  assert.deepEqual(await pikachu(page), { a: true, q: 1, t: 0 }, "son dernier Pikachu reste, plus marqué « à échanger »");
  assert.equal(await page.evaluate(() => !!owned["sv01-003"]), true, "Carapuce reçu");
  assert.match(await page.locator(".toast").innerText(), /1 carte déjà retirée à la main depuis l'accord : pas retirée une 2e fois/);
  assert.equal(Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem("pk.tradeAccord") || "{}"))).length, 0, "note oubliée une fois l'échange appliqué");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange : sans retrait à la main, la carte donnée est retirée comme avant", { timeout: 60000 }, async () => {
  const fake = serveur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("pk.tradeAccord") || "{}")).length === 1, null, { timeout: 5000 });
  Object.assign(fake.trades[0], { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /Terminée/.test(document.querySelector('.trade[data-trade="t1"]')?.textContent || ""), null, { timeout: 10000 });
  assert.deepEqual(await pikachu(page), { a: true, q: 1, t: 0 });
  assert.doesNotMatch(await page.locator(".toast").innerText(), /déjà retirée/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
