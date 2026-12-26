// Échanges hors ligne ou en panne : la page dit l'erreur, sans affirmer « Personne pour l'instant » ni « Rien à faire ».
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
const BOB = "bbbbbbbb-0000-0000-0000-000000000002";

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Faux serveur où les méthodes de `enPanne` échouent comme une coupure réseau
function serveur(enPanne){
  const fake = new FakeServer();
  fake.addUser(ALICE, "a@x.test"); fake.addUser(BOB, "b@x.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.friendships.push({ requester: ALICE, addressee: BOB, status: "accepted" });
  const h = fake.handle.bind(fake);
  fake.handle = (u, m, a) => enPanne.has(m) ? Promise.reject(new TypeError("Failed to fetch")) : h(u, m, a);
  return fake;
}

test("Partenaires, amis et partenaires illisibles : l'erreur, mais ni « Personne pour l'instant » ni « Partage ton code ami » ; le code ami reste", async () => {
  const enPanne = new Set();
  const fake = serveur(enPanne);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".people li", { hasText: "Bob" }).first().waitFor();   // en ligne : Bob est là
  enPanne.add("myFriends"); enPanne.add("findMatches");
  await page.evaluate(() => { location.hash = "echanges"; });
  await page.evaluate(() => { location.hash = "echanges/partenaires"; });
  await page.locator("#main .error").waitFor();
  const t = await page.locator("#main").innerText();
  assert.doesNotMatch(t, /Personne pour l'instant/, "on n'affirme pas qu'il n'y a personne");
  assert.doesNotMatch(t, /Partage ton code ami avec/, "ni que la liste d'amis est vide");
  assert.match(t, /Mon code ami/, "le code ami (local) reste");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Partenaires : un échec de la publication des doubles n'empêche plus de lire les amis", async () => {
  const fake = serveur(new Set(["publishLists"]));
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires", storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".people li", { hasText: "Bob" }).first().waitFor();
  assert.match(await page.locator("#main .error").innerText(), /Tes doubles n'ont pas pu être mis à jour en ligne/, "la publication a bien échoué, et c'est dit précisément");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Partenaires, une seule lecture en panne : l'autre s'affiche (amis sans partenaires, ou partenaires sans « Partage ton code ami »)", async () => {
  // Seuls les partenaires en panne : les amis restent listés, pas de panneau « Partenaires possibles »
  let page = await openApp(env.browser, env.url, { fake: serveur(new Set(["findMatches"])), user: ALICE, hash: "echanges/partenaires" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".people li", { hasText: "Bob" }).first().waitFor();
  await page.locator("#main .error").waitFor();
  assert.doesNotMatch(await page.locator("#main").innerText(), /Partenaires possibles|Personne pour l'instant/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
  // Seuls les amis en panne : le panneau des partenaires reste, mais aucune affirmation sur la liste d'amis
  page = await openApp(env.browser, env.url, { fake: serveur(new Set(["myFriends"])), user: ALICE, hash: "echanges/partenaires" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#main .error").waitFor();
  const t = await page.locator("#main").innerText();
  assert.match(t, /Partenaires possibles/);
  assert.doesNotMatch(t, /Partage ton code ami avec/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Propositions jamais lues (hors ligne) : l'erreur seule, pas « Rien à faire » ni « Aucune proposition en cours »", async () => {
  const fake = serveur(new Set(["myTrades"]));
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#main .error").waitFor();
  const t = await page.locator("#main").innerText();
  assert.doesNotMatch(t, /Rien à faire pour l'instant|Aucune proposition en cours/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
