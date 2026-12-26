// Compositeur d'échange : une sélection faite à la main survit à la fermeture (séance seulement).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
const BOB = "bbbbbbbb-0000-0000-0000-000000000002";
const meta = (id, name) => ({ name, set: "Écarlate et Violet", setId: id.split("-")[0], n: id.split("-")[1], img: null });

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("compositeur : la sélection faite à la main est reprise après Échap, sans les cartes devenues indisponibles", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "a@x.test"); fake.addUser(BOB, "b@x.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }, { card_id: "sv01-002", name: "Salamèche" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003" }, { card_id: "sv01-004" }]);
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-004", name: "Dracaufeu ex" }]);
  fake.wants.set(BOB, [{ card_id: "sv01-001" }, { card_id: "sv01-002" }]);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 }, "sv01-002": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const ids = ["sv01-001", "sv01-002", "sv01-003", "sv01-004"];
  const etat = () => page.evaluate(ids => Object.fromEntries(ids.map(id => [id, document.querySelector(`#composer input[value="${id}"]`)?.checked ?? null])), ids);
  const ouvrir = async () => { await page.locator("#propose").click(); await page.locator("#bal").waitFor(); await page.locator("#composer #sendBtn").waitFor(); };
  const message = () => page.evaluate(() => { const t = document.querySelector(".toast"); return t && !t.hidden ? t.textContent : ""; });
  const pageDeBob = async () => {
    await page.evaluate(() => { location.hash = "echanges/partenaires"; });
    await page.evaluate(id => { location.hash = "p/" + id; }, BOB);
    await page.locator("#propose").waitFor();
  };
  await pageDeBob();

  // Proposition de l'app, puis choix à la main : tout cocher sauf Salamèche, écart accepté 30 %
  await ouvrir();
  const auto = await etat();
  for(const id of ids) await page.locator(`#composer input[value="${id}"]`).check();
  await page.locator('#composer input[value="sv01-002"]').uncheck();
  await page.locator("#tol").selectOption("0.3");
  const main = await etat();
  assert.notDeepEqual(main, auto, "la sélection diffère de celle de l'app");
  await page.keyboard.press("Escape");
  await page.locator("#composer").waitFor({ state: "hidden" });

  // Rouverte : la sélection et l'écart reviennent, et c'est dit
  await ouvrir();
  assert.deepEqual(await etat(), main);
  assert.equal(await page.locator("#tol").inputValue(), "0.3");
  assert.equal(await message(), "Ta sélection a été reprise.");

  // Fermée par « Annuler » après un changement : gardé aussi
  await page.locator('#composer input[value="sv01-003"]').uncheck();
  const main2 = await etat();
  await page.locator("#cancelBtn").click();
  await ouvrir();
  assert.deepEqual(await etat(), main2);
  await page.locator("#composer .close").click();

  // Dracaufeu n'est plus proposé par Bob : reprise sans lui, et c'est dit
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }]);
  await pageDeBob();
  await ouvrir();
  const sans = await etat();
  assert.equal(sans["sv01-004"], null, "plus dans la liste");
  assert.deepEqual([sans["sv01-001"], sans["sv01-002"], sans["sv01-003"]], [true, false, false]);
  assert.match(await message(), /\(1 carte n'est plus disponible\)/);

  // « Équilibrer automatiquement » : on repart de zéro, rien n'est repris ensuite
  await page.locator("#autoBtn").click();
  const auto2 = await etat();
  await page.keyboard.press("Escape");
  await page.locator("#composer").waitFor({ state: "hidden" });
  await page.evaluate(() => { const t = document.querySelector(".toast"); if(t) t.hidden = true; });
  await ouvrir();
  assert.deepEqual(await etat(), auto2);
  assert.doesNotMatch(await message(), /reprise/);

  // Envoyée : plus rien à reprendre
  await page.locator('#composer input[value="sv01-002"]').check();
  await page.locator("#sendBtn").click();
  await page.locator("#composer").waitFor({ state: "hidden" });
  assert.equal(fake.trades.length, 1);
  assert.deepEqual(fake.trades[0].give.map(c => c.card_id).sort(), ["sv01-001", "sv01-002"]);
  // L'app passe d'elle-même à « Propositions » APRÈS avoir relu les échanges : l'attendre, sinon ce changement
  // d'adresse tardif recouvre la page de Bob ouverte trop tôt (échec intermittent en CI)
  await page.locator(".trade", { hasText: "En attente de réponse" }).waitFor();
  await pageDeBob();
  await page.evaluate(() => { const t = document.querySelector(".toast"); if(t) t.hidden = true; });
  await ouvrir();
  assert.doesNotMatch(await message(), /reprise/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("compositeur : fermé et rouvert pendant l'envoi, il se ferme quand même (pas de proposition en double)", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "a@x.test"); fake.addUser(BOB, "b@x.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003" }]);
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }]);
  fake.wants.set(BOB, [{ card_id: "sv01-001" }]);
  // L'envoi traîne : le temps de fermer et de rouvrir le compositeur
  const handle = fake.handle.bind(fake);
  fake.handle = (u, m, a) => m === "proposeTrade" ? new Promise(r => setTimeout(() => r(handle(u, m, a)), 800)) : handle(u, m, a);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB, storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#propose").click();
  await page.locator("#composer #sendBtn:not([disabled])").waitFor();
  await page.locator("#sendBtn").click();
  await page.keyboard.press("Escape");
  await page.locator("#composer").waitFor({ state: "hidden" });
  await page.locator("#propose").click();
  await page.locator("#composer #sendBtn").waitFor();
  await page.locator(".trade", { hasText: "En attente de réponse" }).waitFor();
  await page.locator("#composer").waitFor({ state: "hidden" });
  assert.equal(fake.trades.length, 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
