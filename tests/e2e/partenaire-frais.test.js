// Page d'un collectionneur (#p/) : quand ma collection change pendant qu'elle est affichée (carte cochée depuis sa
// fiche, double ajouté dans un autre onglet), ses listes, compteurs, « tu l'as » et « Proposer un échange » suivent,
// EN PLACE. Avant, tout restait figé depuis l'ouverture : en face à face, on pouvait proposer de recevoir une carte
// qu'on venait d'acheter, et un double ajouté ne pouvait pas être donné.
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
const meta = (id, name) => ({ name, set: "Écarlate et Violet", setId: id.split("-")[0], n: id.split("-")[1], img: null });

function serveur(){
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha", visibility: "public" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  fake.offers.set(BOB, [{ card_id: "sv01-001", name: "Pikachu", num: "001" }, { card_id: "sv01-002", name: "Salamèche", num: "002" }]);
  fake.wants.set(BOB, [{ card_id: "sv01-003" }]);
  return fake;
}
const kpis = page => page.locator("#main .kpi b").allInnerTexts();
const listeRecue = page => page.locator("#main .grid").first();
const idsDe = loc => loc.locator("[data-open]").evaluateAll(t => t.map(x => x.dataset.open));

test("page d'un partenaire : une carte cochée depuis sa fiche quitte « Ses doubles qui te manquent » et le compositeur", { timeout: 60000 }, async () => {
  const fake = serveur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB, storage: {
    "pk.owned": { "sv01-003": true }, "pk.items": { "sv01-003": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-003": meta("sv01-003", "Carapuce") } } });
  await page.setViewportSize({ width: 390, height: 600 });
  await page.locator("#main h1", { hasText: "Bob" }).waitFor();
  await page.locator("#propose").waitFor();
  assert.deepEqual(await kpis(page), ["2", "1"]);
  assert.deepEqual(await idsDe(listeRecue(page)), ["sv01-001", "sv01-002"]);
  await page.locator("details.panel > summary", { hasText: "Tous ses doubles" }).click();

  // Pikachu acheté sur place : coché depuis sa fiche
  await listeRecue(page).locator('[data-open="sv01-001"]').click();
  await page.locator("#dlg .price-main").waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-001"] === true);
  await page.waitForTimeout(300);
  // Rien ne bouge sous la fiche ouverte (sa suite de défilement reste juste)
  assert.deepEqual(await kpis(page), ["2", "1"], "pas de redessin sous la fiche");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.querySelector("#main .kpi b")?.textContent === "1", null, { timeout: 5000 }).catch(() => {});

  assert.match(await page.locator("#main h1").textContent(), /Bob/);
  assert.equal(await page.evaluate(() => location.hash), "#p/" + BOB);
  assert.deepEqual(await kpis(page), ["1", "1"], "compteur « de ses doubles te manquent » à jour");
  assert.deepEqual(await idsDe(listeRecue(page)), ["sv01-002"], "Pikachu n'est plus dans ce qui me manque");
  const tous = page.locator("details.panel", { hasText: "Tous ses doubles" });
  assert.equal(await tous.evaluate(d => d.open), true, "« Tous ses doubles » resté déplié");
  assert.match(await tous.locator('[data-open="sv01-001"]').innerText(), /tu l'as/);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open || null), "sv01-002", "focus sur la voisine, au même rang");

  // Le compositeur ne demande plus Pikachu
  await page.locator("#propose").click();
  await page.locator("#composer #sendBtn").waitFor();
  assert.equal(await page.locator('#composer input[data-side][value="sv01-001"]').count(), 0, "Pikachu n'est plus demandé");
  assert.equal(await page.locator('#composer input[data-side][value="sv01-002"]').count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("page d'un partenaire : un double ajouté ailleurs active « Proposer un échange » et peut être donné", { timeout: 60000 }, async () => {
  const fake = serveur();
  // Pikachu et Salamèche déjà possédés : rien à recevoir ; Carapuce en un seul exemplaire : rien à donner
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB, storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true },
    "pk.items": { "sv01-001": { q: 1, c: "", t: 0 }, "sv01-002": { q: 1, c: "", t: 0 }, "sv01-003": { q: 1, c: "", t: 0 } } } });
  await page.setViewportSize({ width: 390, height: 600 });
  await page.locator("#main h1", { hasText: "Bob" }).waitFor();
  await page.locator("#propose").waitFor();
  assert.equal(await page.locator("#propose").isDisabled(), true);
  assert.deepEqual(await kpis(page), ["0", "0"]);

  // Autre onglet : un second Carapuce, prêt à échanger
  const b = await page.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.evaluate(() => { items["sv01-003"] = { q: 2, c: "", t: 1 }; LS.set("pk.items", items); });
  await page.waitForFunction(() => items["sv01-003"]?.t === 1);
  await page.waitForFunction(() => document.querySelector("#propose") && !document.querySelector("#propose").disabled, null, { timeout: 5000 }).catch(() => {});

  assert.match(await page.locator("#main h1").textContent(), /Bob/);
  assert.equal(await page.locator("#propose").isDisabled(), false, "« Proposer un échange » actif");
  assert.deepEqual(await kpis(page), ["0", "1"]);
  assert.deepEqual(await idsDe(page.locator("#main .grid").first()), ["sv01-003"], "Carapuce dans « Tes doubles qu'il cherche »");
  await page.locator("#propose").click();
  await page.locator("#composer #sendBtn").waitFor();
  assert.equal(await page.locator('#composer input[data-side][value="sv01-003"]').count(), 1, "Carapuce peut être donné");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// La collection change (synchro) alors que le clavier est posé sur la page : le focus reste sur le même élément
async function pageAuClavier(owned){
  const items = Object.fromEntries(Object.keys(owned).map(id => [id, { q: 2, c: "", t: 1 }]));
  const page = await openApp(env.browser, env.url, { fake: serveur(), user: ALICE, hash: "p/" + BOB,
    storage: { "pk.owned": owned, "pk.items": items } });
  await page.locator("#propose").waitFor();
  return page;
}
const cocheAilleurs = async (page, id) => {
  await page.evaluate(id => { owned[id] = true; LS.set("pk.owned", owned); majEchanges(); }, id);
  await page.waitForFunction(() => document.querySelector("#main .kpi b")?.textContent === "1");
};

test("page d'un partenaire : le focus posé sur le titre d'un volet ne saute pas sur « Proposer un échange »", { timeout: 60000 }, async () => {
  const page = await pageAuClavier({ "sv01-003": true });
  await page.locator("#main summary", { hasText: "Tous ses doubles" }).focus();
  await cocheAilleurs(page, "sv01-001");
  assert.equal(await page.evaluate(() => document.activeElement.tagName), "SUMMARY");
  assert.match(await page.evaluate(() => document.activeElement.textContent), /Tous ses doubles/);
  await page.context().close();
});

test("page d'un partenaire : une liste qui se vide ne fait pas perdre le focus posé sur une autre", { timeout: 60000 }, async () => {
  const page = await pageAuClavier({ "sv01-002": true, "sv01-003": true });
  await page.locator("#main .grid").nth(1).locator('[data-open="sv01-003"]').focus();   // « Tes doubles qu'il cherche »
  await page.evaluate(() => { owned["sv01-001"] = true; LS.set("pk.owned", owned); majEchanges(); });
  await page.waitForFunction(() => document.querySelector("#main .kpi b")?.textContent === "0");
  assert.equal(await page.evaluate(() => document.activeElement.dataset?.open || document.activeElement.tagName), "sv01-003");
  await page.context().close();
});

test("page d'un partenaire : rien ne se redessine sous le compositeur ouvert ; à sa fermeture la page suit et le focus revient sur « Proposer »", { timeout: 60000 }, async () => {
  const page = await pageAuClavier({ "sv01-003": true });
  await page.locator("#propose").click();
  await page.locator("#composer #sendBtn").waitFor();
  const avant = await page.locator("#propose").elementHandle();
  await page.evaluate(() => { owned["sv01-001"] = true; LS.set("pk.owned", owned); majEchanges(); });
  await page.waitForTimeout(400);
  assert.deepEqual(await kpis(page), ["2", "1"], "pas de redessin sous le compositeur");
  assert.equal(await avant.evaluate(b => b.isConnected), true, "le bouton qui l'a ouvert est toujours là");
  await page.keyboard.press("Escape");
  await page.locator("#composer").waitFor({ state: "hidden" });
  await page.waitForFunction(() => document.querySelector("#main .kpi b")?.textContent === "1", null, { timeout: 5000 }).catch(() => {});
  assert.deepEqual(await kpis(page), ["1", "1"], "la page suit à la fermeture");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "propose");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("page d'un partenaire : la liste du focus se vide → focus sur « Proposer un échange », pas dans une autre liste", { timeout: 60000 }, async () => {
  const page = await pageAuClavier({ "sv01-003": true });
  await listeRecue(page).locator('[data-open="sv01-002"]').focus();
  await page.evaluate(() => { owned["sv01-001"] = owned["sv01-002"] = true; LS.set("pk.owned", owned); majEchanges(); });
  await page.waitForFunction(() => document.querySelector("#main .kpi b")?.textContent === "0");
  assert.equal(await page.evaluate(() => document.activeElement?.id || document.activeElement?.dataset.open || document.activeElement?.tagName), "propose");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
