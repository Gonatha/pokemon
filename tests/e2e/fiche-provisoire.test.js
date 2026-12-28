// Carte cochée HORS LIGNE depuis une proposition d'échange ou la page d'un partenaire (ni chargée ni connue de
// l'appareil) : sa fiche est enregistrée avec le nom de la liste. Avant, elle ne l'était pas : la carte manquait à la
// recherche hors ligne de l'accueil et « Mes doubles » montrait son identifiant. Extension et image sont complétées
// à la prochaine ouverture de l'extension, en ligne.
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
const COUPE = /\/v2\/\w+\/cards\//;
const fiche = (page, id) => page.evaluate(id => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")[id] || null, id);
const attendreTitre = (page, re) => page.waitForFunction(r => new RegExp(r).test(document.querySelector("#dlg .card-sheet h2")?.textContent || ""), re.source);

function serveur(){
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: BOB, recipient: ALICE,
    give: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX", value: 4.8 }],
    receive: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM", value: 5 }],
    status: "pending", proposer_done: false, recipient_done: false, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  fake.offers.set(BOB, [{ card_id: "sv01-004", name: "Dracaufeu ex", num: "004" }]);
  return fake;
}
async function cocher(page, tuile, re){
  await tuile.click();
  await attendreTitre(page, re);
  await page.locator("#dlgOwn").check();
}

test("hors ligne, depuis une proposition : la carte cochée garde son nom, même décochée puis recochée ; complétée en ligne", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { fake: serveur(), user: ALICE, hash: "echanges/propositions",
    prepare: ctx => ctx.route(COUPE, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  const carapuce = page.locator('.trade .mini [data-open="sv01-003"]');
  await carapuce.waitFor();
  await cocher(page, carapuce, /Carapuce/);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-003"]?.name === "Carapuce", null, { timeout: 5000 }).catch(() => {});
  const f = await fiche(page, "sv01-003");
  assert.equal(f?.name, "Carapuce", "le nom de la liste, pas l'identifiant");
  assert.equal(f.n, "003");
  assert.equal(f.setId, undefined, "provisoire : à compléter");
  // Retrouvée par la recherche hors ligne (ce que lit l'accueil)
  assert.deepEqual(await page.evaluate(() => CardfolioCore.cartesPossedees(owned, ownedMeta).map(c => c.name)), ["Carapuce"]);

  // Décocher puis recocher, toujours hors ligne : le nom reste
  await page.locator("#dlgOwn").uncheck();
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-003"]);
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-003"]?.name === "Carapuce", null, { timeout: 5000 }).catch(() => {});
  assert.equal((await fiche(page, "sv01-003"))?.name, "Carapuce");
  await page.keyboard.press("Escape");

  // Réseau revenu : ouvrir l'extension complète la fiche (extension, numéro)
  await page.context().unroute(COUPE);
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-003"]?.setId === "sv01", null, { timeout: 10000 });
  const complete = await fiche(page, "sv01-003");
  assert.equal(complete.name, "Carapuce");
  assert.equal(complete.n, "003");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("hors ligne, depuis la page d'un partenaire : la carte cochée garde son nom", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { fake: serveur(), user: ALICE, hash: "p/" + BOB,
    prepare: ctx => ctx.route(COUPE, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("details.panel > summary", { hasText: "Tous ses doubles" }).click();
  const dracaufeu = page.locator('details.panel [data-open="sv01-004"]');
  await dracaufeu.waitFor();
  await cocher(page, dracaufeu, /Dracaufeu/);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]?.name, null, { timeout: 5000 }).catch(() => {});
  assert.equal((await fiche(page, "sv01-004"))?.name, "Dracaufeu ex");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Carte SEULE dans un classeur, hors ligne : fiche ouverte sans flèches, cochée avec le nom que le classeur connaît.
// Nom inconnu du classeur : son libellé de remplacement (« Carte n° 003 ») n'est jamais enregistré comme un nom.
for(const [libelle, connue] of [["nom connu du classeur", true], ["nom inconnu du classeur", false]]){
  test(`hors ligne, carte seule dans un classeur (${libelle})`, { timeout: 60000 }, async () => {
    const page = await openApp(env.browser, env.url, { hash: "classeurs",
      prepare: ctx => ctx.route(/api\.tcgdex\.net\/v2\/\w+\/(cards|sets)/, r => r.abort()) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => window.BinderUI && window.CardfolioBinder);
    await page.evaluate(connue => {
      const b = window.CardfolioBinder.create({ id: "b1", name: "T", cols: 3, rows: 3, sheets: 1 });
      b.slots[0] = "sv01-003";
      binders = { b1: b }; LS.set("pk.binders", binders);
      if(connue) LS.set("pk.set.fr.sv01", { t: Date.now(), d: { id: "sv01", name: "Écarlate et Violet", cards: [{ id: "sv01-003", localId: "003", name: "Carapuce" }] } });
      location.hash = "classeur-b1";
    }, connue);
    await page.locator('.bd-pocket[data-id="sv01-003"]').click();
    await page.locator("#dlgOwn").waitFor();
    assert.equal(await page.locator("#dlg .fiche-nav").count(), 0, "carte seule : pas de flèches");
    await page.locator("#dlgOwn").check();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-003"]);
    const f = await fiche(page, "sv01-003");
    if(connue) assert.equal(f?.name, "Carapuce");
    else assert.doesNotMatch(f?.name || "", /^Carte n°/, "le libellé de remplacement n'est pas un nom");
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}
