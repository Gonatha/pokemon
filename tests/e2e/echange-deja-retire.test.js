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

const quantite = page => page.evaluate(() => owned["sv01-001"] ? items["sv01-001"].q : 0);
const nbNotes = (page, n) => page.waitForFunction(n => Object.keys(JSON.parse(localStorage.getItem("pk.tradeAccord") || "{}")).length === n, n, { timeout: 8000 });
const revenir = page => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
async function confirmer(page, fake, i){
  Object.assign(fake.trades[i], { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await revenir(page);
  await page.waitForFunction(id => /Terminée/.test(document.querySelector(`.trade[data-trade="${id}"]`)?.textContent || ""), fake.trades[i].id, { timeout: 10000 });
}

// Ce que le premier échange retire n'est pas un « retrait à la main » pour le second
test("échange : deux échanges acceptés donnent chacun un Pikachu → les deux sont retirés", { timeout: 60000 }, async () => {
  const fake = serveur();
  fake.trades.push({ ...fake.trades[0], id: "t2" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 3, c: "", t: 2 } } } });
  await page.locator('.trade[data-trade="t2"]').waitFor();
  await nbNotes(page, 2);
  await confirmer(page, fake, 0);
  assert.equal(await quantite(page), 2);
  await confirmer(page, fake, 1);
  assert.equal(await quantite(page), 1, "le 2e Pikachu donné est bien retiré");
  await page.context().close();
});

// La note ne doit pas partir d'une copie en retard (retrait fait ailleurs AVANT que l'appareil voie l'accord)
test("échange : accord noté sur une copie en retard → la carte donnée est quand même retirée", { timeout: 60000 }, async () => {
  const fake = serveur();
  fake.trades[0].status = "pending";
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 3, c: "", t: 1 } } } });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await page.evaluate(() => Cloud.sync());
  // Un autre appareil a retiré un Pikachu (sans rapport avec l'échange) ; la lecture du cloud échoue ici
  const doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE)));
  doc.items["sv01-001"].q = 2; doc.stamps["sv01-001"] = doc.updatedAt = Date.now();
  fake.collections.set(ALICE, doc);
  const orig = fake.handle.bind(fake);
  fake.handle = (me, m, a) => { if(m === "loadCollection" || m === "collectionVersion") throw new Error("network down"); return orig(me, m, a); };
  fake.trades[0].status = "accepted";
  await revenir(page);
  await page.waitForTimeout(1500);
  // Synchro impossible : aucune note prise sur la copie en retard
  assert.equal(Object.keys(await page.evaluate(() => JSON.parse(localStorage.getItem("pk.tradeAccord") || "{}"))).length, 0);
  fake.handle = orig;
  await confirmer(page, fake, 0);
  assert.equal(await quantite(page), 1, "3 − 1 retiré ailleurs − 1 donné");
  await page.context().close();
});

test("échange : carte reçue cochée à la main avant la confirmation → ajoutée quand même, et signalée", { timeout: 60000 }, async () => {
  const fake = serveur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await nbNotes(page, 1);
  // Bob a remis Carapuce : Alice le coche sans attendre
  await page.evaluate(() => { owned["sv01-003"] = true; items["sv01-003"] = { q: 1, c: "", t: 0 }; LS.set("pk.owned", owned); LS.set("pk.items", items); });
  await confirmer(page, fake, 0);
  assert.equal(await page.evaluate(() => items["sv01-003"].q), 2, "ajouté quand même : rien n'est sauté");
  assert.match(await page.locator(".toast").innerText(), /1 carte reçue était peut-être déjà ajoutée à la main : vérifie sa quantité/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

const cocher = (page, id, q = 1) => page.evaluate(([id, q]) => { owned[id] = true; items[id] = { q, c: "", t: 0 }; LS.set("pk.owned", owned); LS.set("pk.items", items); }, [id, q]);
const texteToast = page => page.locator(".toast").innerText();

// Je suis le PROPOSANT, je reçois 2 Carapuce (1 déjà coché) et mon Pikachu est déjà retiré : les deux messages, entiers
test("échange (proposant) : 2 exemplaires reçus dont 1 coché + carte déjà retirée → les deux avertissements, à l'écran en 390 px", { timeout: 60000 }, async () => {
  const fake = serveur();
  Object.assign(fake.trades[0], { proposer: ALICE, recipient: BOB, proposer_done: true, recipient_done: false,
    give: [{ card_id: "sv01-001", name: "Pikachu" }], receive: [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-003", name: "Carapuce" }] });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await nbNotes(page, 1);
  await cocher(page, "sv01-001", 1);
  await cocher(page, "sv01-003", 1);
  Object.assign(fake.trades[0], { recipient_done: true, status: "completed", updated_at: new Date().toISOString() });
  await revenir(page);
  await page.locator(".toast").filter({ hasText: "terminé" }).waitFor({ timeout: 10000 });
  const m = await texteToast(page);
  assert.match(m, /1 carte déjà retirée à la main/);
  assert.match(m, /1 carte reçue était peut-être déjà ajoutée à la main/);
  assert.equal(await page.evaluate(() => items["sv01-003"].q), 3);
  assert.equal(await quantite(page), 1);
  const r = await page.evaluate(() => { const b = document.querySelector(".toast").getBoundingClientRect(); return { x: b.left, y: b.top, d: b.right, b: b.bottom, w: innerWidth, h: innerHeight }; });
  assert.ok(r.x >= 0 && r.y >= 0 && r.d <= r.w && r.b <= r.h, "message entier à l'écran : " + JSON.stringify(r));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange : connexion coupée à l'application → à la reprise, la carte reçue déjà cochée est signalée", { timeout: 60000 }, async () => {
  const fake = serveur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await nbNotes(page, 1);
  await cocher(page, "sv01-003");
  const orig = fake.handle.bind(fake);
  let coupe = true;
  fake.handle = (me, m, a) => { const r = orig(me, m, a); if(coupe && m === "respondTrade" && a[1] === "applied"){ coupe = false; throw new Error("network down"); } return r; };
  Object.assign(fake.trades[0], { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await revenir(page);
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => items["sv01-003"].q), 1, "pas encore appliqué");
  await revenir(page);
  await page.locator(".toast").filter({ hasText: "la connexion avait coupé" }).waitFor({ timeout: 10000 });
  assert.match(await texteToast(page), /1 carte reçue était peut-être déjà ajoutée à la main/);
  assert.equal(await page.evaluate(() => items["sv01-003"].q), 2);
  await page.context().close();
});

// Deux échanges m'apportent Carapuce, confirmés pendant mon absence : l'avertissement du 1er doit rester lisible
test("échange : deux échanges appliqués d'un coup → le message du second n'efface pas l'avertissement du premier", { timeout: 60000 }, async () => {
  const fake = serveur();
  fake.trades.push({ ...fake.trades[0], id: "t2" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 3, c: "", t: 2 } } } });
  await page.locator('.trade[data-trade="t2"]').waitFor();
  await nbNotes(page, 2);
  await cocher(page, "sv01-003");
  for(const t of fake.trades) Object.assign(t, { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await revenir(page);
  await page.waitForFunction(() => items["sv01-003"]?.q === 3, null, { timeout: 10000 });
  const m = await texteToast(page);
  assert.match(m, /peut-être déjà ajoutée à la main/);
  assert.equal((m.match(/terminé/g) || []).length, 2, "les deux échanges dans le même message");
  assert.equal(await quantite(page), 1, "deux Pikachu donnés par deux échanges : 3 → 1 (#198)");
  await page.context().close();
});
