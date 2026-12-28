// Échange reçu : ce que l'autre personne envoie n'entre dans MA collection que sous des valeurs sûres
// (nom, extension et image TCGdex gardés ; image étrangère et identifiant piège écartés).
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
const IMG = "https://assets.tcgdex.net/fr/sv/sv01/";
const carte = (card_id, name, num, img) => ({ card_id, name, num, set_id: "sv01", set_name: "Écarlate et Violet", img, value: 1 });

function serveur(give, receive){
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  // Bob propose, Alice a accepté, chacun confirmera
  fake.trades.push({ id: "t1", proposer: BOB, recipient: ALICE, give, receive, status: "accepted", proposer_done: true, recipient_done: false,
    proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  return fake;
}
const lire = (page, k) => page.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
async function ouvrir(fake, user, mienne, requetes){
  const page = await openApp(env.browser, env.url, { fake, user, hash: "echanges/propositions",
    storage: { "pk.owned": { [mienne]: true }, "pk.items": { [mienne]: { q: 2, c: "", t: 1 } } },
    prepare: c => c.on("request", r => requetes.push(r.url())) });
  await page.locator('.trade[data-trade="t1"]').waitFor({ state: "attached" });   // terminé : replié dans l'historique
  return page;
}

test("échange terminé : des deux côtés la carte reçue arrive avec son nom, son extension et son image TCGdex", { timeout: 60000 }, async () => {
  const fake = serveur([carte("sv01-003", "Carapuce", "003", IMG + "003")], [carte("sv01-001", "Pikachu", "001", IMG + "001")]);
  const vues = [];
  const alice = await ouvrir(fake, ALICE, "sv01-001", vues);
  await alice.locator('.trade [data-act="done"]').click();
  await alice.waitForFunction(() => owned["sv01-003"] === true);
  assert.deepEqual((await lire(alice, "pk.ownedMeta"))["sv01-003"],
    { name: "Carapuce", set: "Écarlate et Violet", setId: "sv01", n: "003", img: IMG + "003" });
  const bob = await ouvrir(fake, BOB, "sv01-003", vues);
  await bob.waitForFunction(() => owned["sv01-001"] === true);
  assert.deepEqual((await lire(bob, "pk.ownedMeta"))["sv01-001"],
    { name: "Pikachu", set: "Écarlate et Violet", setId: "sv01", n: "001", img: IMG + "001" });
  assert.equal(fake.trades[0].proposer_applied && fake.trades[0].recipient_applied, true);
  assert.deepEqual(alice.errors, []); assert.deepEqual(bob.errors, []);
  await alice.context().close(); await bob.context().close();
});

test("échange piégé : image étrangère, extension fabriquée et card_id piège → appliqué sans erreur, rien d'étranger enregistré", { timeout: 60000 }, async () => {
  const piege = { ...carte("sv01-003", "Carapuce", "003", "https://pisteur.example/p?u=1"), set_id: "../../x" };
  const fake = serveur([piege, carte("constructor", "Piège", "1", null), carte("__proto__", "Piège", "2", "https://pisteur.example/2")],
    [carte("sv01-001", "Pikachu", "001", IMG + "001"), carte("toString", "Piège", "3", null)]);
  const vues = [];
  const page = await ouvrir(fake, ALICE, "sv01-001", vues);
  await page.locator('.trade [data-act="done"]').click();
  await page.waitForFunction(() => owned["sv01-003"] === true);
  await page.waitForFunction(() => /Terminée/.test(document.querySelector('.trade[data-trade="t1"]')?.textContent || ""));
  await page.evaluate(() => Cloud.sync());
  await page.waitForFunction(() => Cloud.syncStatus() === "ok");
  assert.equal(fake.trades[0].recipient_applied, true);
  const meta = await lire(page, "pk.ownedMeta"), owned = await lire(page, "pk.owned"), items = await lire(page, "pk.items");
  assert.deepEqual(meta["sv01-003"], { name: "Carapuce", set: "Écarlate et Violet", setId: "sv01", n: "003", img: null });
  assert.deepEqual(Object.keys(owned).sort(), ["sv01-001", "sv01-003"]);
  assert.deepEqual(Object.keys(items).sort(), ["sv01-001", "sv01-003"]);
  assert.doesNotMatch(JSON.stringify([meta, owned, items, fake.collections.get(ALICE)]), /pisteur|\.\.\/|constructor|__proto__|toString/);
  // La collection s'affiche ensuite sans rien charger d'étranger
  for(const h of ["", "set-sv01"]){
    await page.evaluate(h => { location.hash = h; }, h);
    await page.waitForTimeout(500);
  }
  assert.deepEqual(vues.filter(u => u.includes("pisteur")), []);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
