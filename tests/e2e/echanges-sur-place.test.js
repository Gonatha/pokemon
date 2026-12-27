// Pages d'échange : un changement de la collection (carte cochée depuis une fiche, autre onglet) ne remplace plus la
// page ni ne la remet à zéro. Avant, sur la page d'un collectionneur, « Je l'ai » affichait la liste des partenaires
// (ou mes doubles) à sa place : on perdait l'échange en cours.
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
const OFFRES = [{ card_id: "sv01-001", name: "Pikachu", num: "001" }, { card_id: "sv01-002", name: "Salamèche", num: "002" },
  { card_id: "sv02-002", name: "Mew", num: "002" }];
const etat = page => page.evaluate(() => ({ h1: document.querySelector("#main h1")?.textContent || "", hash: location.hash,
  ouverts: [...document.querySelectorAll("#main details[open]")].length, y: Math.round(scrollY), focus: document.activeElement?.dataset.open || null }));

async function cocherPuisFermer(page, liste, id){
  await liste.locator(`[data-open="${id}"]`).click();
  await page.locator("#dlg .price-main").waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(id => JSON.parse(localStorage.getItem("pk.owned") || "{}")[id] === true, id);
  await page.waitForTimeout(400);
  await page.keyboard.press("Escape");
  await page.waitForFunction(id => document.activeElement?.dataset.open === id, id, { timeout: 3000 }).catch(() => {});
}

test("page d'un partenaire (#p/) : « Je l'ai » depuis la fiche garde la page, ses dépliés, sa place et le focus", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  fake.offers.set(BOB, OFFRES);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB, storage: { "pk.owned": { "sv01-003": true } } });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator("#main h1", { hasText: "Bob" }).waitFor();
  await page.locator("details.panel > summary", { hasText: "Tous ses doubles" }).click();
  const tous = page.locator("details.panel", { hasText: "Tous ses doubles" });
  await tous.locator('[data-open="sv01-002"]').scrollIntoViewIfNeeded();
  const avant = await etat(page);
  await cocherPuisFermer(page, tous, "sv01-002");
  const apres = await etat(page);
  assert.equal(apres.hash, "#p/" + BOB);
  assert.match(apres.h1, /Bob/, `toujours la page de Bob : ${JSON.stringify(apres)}`);
  assert.equal(apres.ouverts, avant.ouverts, "« Tous ses doubles » resté déplié");
  assert.equal(apres.y, avant.y, "même place");
  assert.equal(apres.focus, "sv01-002", "focus revenu sur la carte");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("lien partagé (#u/) : « Je l'ai » depuis la fiche garde la page du collectionneur", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE);
  fake.setProfile(ALICE, { pseudo: "Alice", share_enabled: true });
  fake.offers.set(ALICE, OFFRES);
  const token = fake.profiles.get(ALICE).share_token;
  const page = await openApp(env.browser, env.url, { fake, hash: "u/" + token, storage: { "pk.owned": { "sv01-003": true } } });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator("h1", { hasText: "Alice" }).waitFor();
  await page.locator("details.panel > summary", { hasText: "Tous ses doubles" }).click();
  const tous = page.locator("details.panel", { hasText: "Tous ses doubles" });
  const avant = await etat(page);
  await cocherPuisFermer(page, tous, "sv02-002");
  const apres = await etat(page);
  assert.match(apres.h1, /Alice/, `toujours la page d'Alice : ${JSON.stringify(apres)}`);
  assert.equal(apres.ouverts, avant.ouverts);
  assert.equal(apres.focus, "sv02-002");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("propositions : une carte cochée dans un autre onglet ne replie pas l'historique ni ne ramène en haut", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  const t = { proposer: BOB, recipient: ALICE, give: [{ card_id: "sv01-003", name: "Carapuce", value: 4.8 }], receive: [{ card_id: "sv01-001", name: "Pikachu", value: 5 }],
    proposer_done: false, recipient_done: false, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now };
  fake.trades.push({ ...t, id: "t1", status: "pending" }, { ...t, id: "t0", status: "declined" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions" });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator("#main details.panel summary").click();
  await page.locator('.trade[data-trade="t0"]').scrollIntoViewIfNeeded();
  const avant = await etat(page);
  assert.ok(avant.y > 0);
  // Autre onglet : une carte cochée (événement « storage » → collection relue)
  const b = await page.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.locator('input[data-own="sv01-004"]').check();
  await page.waitForFunction(() => owned["sv01-004"] === true);
  await page.waitForTimeout(400);
  const apres = await etat(page);
  assert.equal(apres.ouverts, avant.ouverts, `historique resté déplié : ${JSON.stringify(apres)}`);
  assert.equal(apres.y, avant.y, "même place");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("propositions : un échange appliqué en arrière-plan (l'autre a confirmé) passe à « Terminée », sans « Annuler »", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: BOB, recipient: ALICE, give: [{ card_id: "sv01-003", name: "Carapuce", value: 4.8 }], receive: [{ card_id: "sv01-001", name: "Pikachu", value: 5 }],
    status: "accepted", proposer_done: false, recipient_done: true, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-003": true }, "pk.items": { "sv01-003": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.trade[data-trade="t1"]').waitFor();
  await page.waitForTimeout(1000);
  assert.match(await page.locator('.trade[data-trade="t1"]').innerText(), /Acceptée/);
  // Bob confirme de son côté ; Alice revient sur l'onglet : l'échange s'applique à sa collection
  Object.assign(fake.trades[0], { proposer_done: true, status: "completed", updated_at: new Date().toISOString() });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /Terminée/.test(document.querySelector('.trade[data-trade="t1"]')?.textContent || ""), null, { timeout: 10000 });
  assert.equal(await page.locator('.trade[data-trade="t1"] [data-act="cancel"]').count(), 0, "plus d'« Annuler » sur un échange appliqué");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("page d'un partenaire (#p/) : les images de secours arrivées tard ne la remplacent pas par la liste", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(BOB, OFFRES);
  let livrer; const attente = new Promise(r => { livrer = r; });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB,
    prepare: c => c.route("**/data/image-fallbacks.json", async r => { await attente; await r.continue(); }) });
  await page.locator("#main h1", { hasText: "Bob" }).waitFor();
  const recu = page.waitForResponse("**/data/image-fallbacks.json");
  livrer(); await recu;
  await page.waitForTimeout(800);
  assert.match(await page.locator("#main h1").textContent(), /Bob/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("page d'un partenaire (#p/) : le compteur « Mes doubles » suit un double ajouté ailleurs, sans redessin", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(BOB, OFFRES);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB,
    storage: { "pk.owned": { "sv01-003": true }, "pk.items": { "sv01-003": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator("#main h1", { hasText: "Bob" }).waitFor();
  const note = page.locator('#main .tabs a[data-tab="doubles"] .note');
  assert.equal(await note.innerText(), "(1)");
  const b = await page.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.evaluate(() => { items["sv01-003"] = { q: 3, c: "", t: 2 }; LS.set("pk.items", items); });
  await page.waitForFunction(() => items["sv01-003"]?.t === 2);
  await page.waitForFunction(() => document.querySelector('#main .tabs a[data-tab="doubles"] .note')?.textContent === "(2)", null, { timeout: 3000 }).catch(() => {});
  assert.equal(await note.innerText(), "(2)");
  assert.match(await page.locator("#main h1").textContent(), /Bob/, "toujours la page de Bob");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
