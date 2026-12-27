// Passer d'une carte à l'autre depuis les cartes à échanger, un échange avec un collectionneur, et un classeur.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const titre = page => page.locator("#dlg .card-sheet h2").innerText();
const attendreTitre = (page, re) => page.waitForFunction(r => new RegExp(r).test(document.querySelector("#dlg .card-sheet h2")?.textContent || ""), re.source);
const pos = async page => (await page.locator("#dlg .fiche-pos").innerText()).replace(/\s/g, "");
const meta = (id, name, set) => ({ name, set, setId: id.split("-")[0], n: id.split("-")[1], img: null });

test("cartes à échanger : la fiche passe d'une carte à l'autre, toutes extensions à la suite", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges", storage: {
    "pk.owned": { "sv01-001": true, "sv01-003": true, "sv02-002": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu", "Écarlate et Violet"), "sv01-003": meta("sv01-003", "Carapuce", "Écarlate et Violet"),
      "sv02-002": meta("sv02-002", "Mew", "Évolutions à Paldea") },
    "pk.items": { "sv01-001": { q: 2, c: "", t: 1 }, "sv01-003": { q: 2, c: "", t: 1 }, "sv02-002": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.tradecard[data-id="sv02-002"]').waitFor();
  await page.locator('.tradecard [data-open="sv01-003"]').click();
  await attendreTitre(page, /Carapuce/);
  assert.equal(await pos(page), "2/3");
  // La dernière carte de « Écarlate et Violet » mène à la première de « Évolutions à Paldea »
  await page.keyboard.press("ArrowRight");
  await attendreTitre(page, /Mew/);
  assert.equal(await pos(page), "3/3");
  assert.equal(await page.locator('#dlg .fiche-nav[data-nav="next"]').isDisabled(), true, "dernière : pas de bouclage");
  // Fermer : le focus revient sur la dernière carte vue de la liste
  await page.keyboard.press("Escape");
  // L'événement « close » arrive après coup : le focus est attendu, puis vérifié
  await page.waitForFunction(() => document.activeElement?.dataset.open === "sv02-002", null, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open), "sv02-002");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : la fiche suit l'ordre des pochettes, et le classeur rouvre à la page de la dernière carte vue", async () => {
  // 2 × 1 pochettes par page : Pikachu et Salamèche page 1, Dracaufeu page 2 ; Mew dans le bac
  const a = B.create({ id: "a", cols: 2, rows: 1, sheets: 2, name: "Classeur A", content: ["sv01-001", "sv01-002", "sv01-004"], source: { kind: "pick" } });
  a.tray = ["sv02-002", "sv02-001"];
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { a } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.bd-pocket[data-id="sv01-001"]').click();
  await attendreTitre(page, /Pikachu/);
  assert.equal(await pos(page), "1/3");
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Salamèche/);
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Dracaufeu/);
  assert.equal(await pos(page), "3/3");
  await page.keyboard.press("Escape");
  // Le classeur montre la page de Dracaufeu, et le focus est sur sa pochette
  await page.locator('.bd-pocket[data-id="sv01-004"]').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.id), "sv01-004");
  assert.equal(await page.locator('.bd-pocket[data-id="sv01-001"]').count(), 0, "la page 1 n'est plus affichée");
  // Le bac « Mis de côté » a sa propre suite
  await page.locator('.bd-tcard[data-id="sv02-002"]').click();
  await attendreTitre(page, /Mew/);
  assert.equal(await pos(page), "1/2");
  await page.keyboard.press("ArrowRight");
  await attendreTitre(page, /Évoli/);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  assert.match(await titre(page), /Évoli/, "pas de passage du bac vers les pochettes");
  await page.keyboard.press("Escape");
  await page.locator('.bd-pocket[data-id="sv01-004"]').waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange avec un collectionneur : la suite reste dans la liste touchée, et le retour s'y fait (même carte plus haut)", async () => {
  const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
  const fake = new FakeServer();
  fake.addUser(ALICE);
  fake.setProfile(ALICE, { pseudo: "Alice", share_enabled: true });
  // J'ai commencé « Écarlate et Violet » (Carapuce) : Pikachu et Salamèche sont à la fois dans « Ses doubles
  // qui te manquent » (en haut) et dans « Tous ses doubles » (plus bas)
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu", num: "001" }, { card_id: "sv01-002", name: "Salamèche", num: "002" },
    { card_id: "sv02-002", name: "Mew", num: "002" }]);
  const token = fake.profiles.get(ALICE).share_token;
  const page = await openApp(env.browser, env.url, { fake, hash: "u/" + token, storage: {
    "pk.owned": { "sv01-003": true }, "pk.ownedMeta": { "sv01-003": meta("sv01-003", "Carapuce", "Écarlate et Violet") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("h1", { hasText: "Alice" }).waitFor();
  assert.equal(await page.locator('.grid [data-open="sv01-002"]').count(), 2, "Salamèche est dans les deux listes");
  await page.locator("details.panel > summary", { hasText: "Tous ses doubles" }).click();
  const tous = page.locator("details.panel", { hasText: "Tous ses doubles" });
  await tous.locator('[data-open="sv01-001"]').click();
  await attendreTitre(page, /Pikachu/);
  assert.equal(await pos(page), "1/3");
  // Cartes d'un autre collectionneur : les flèches disent quand même vers quelle carte elles mènent
  assert.equal(await page.locator('#dlg .fiche-nav[data-nav="next"]').getAttribute("aria-label"), "Carte suivante : Salamèche");
  await page.keyboard.press("ArrowRight");
  await attendreTitre(page, /Salamèche/);
  await page.keyboard.press("Escape");
  // Le focus revient dans « Tous ses doubles », pas sur la même carte de la liste du haut
  await page.waitForFunction(() => document.activeElement?.dataset.open === "sv01-002", null, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.evaluate(() => { const a = document.activeElement; return a?.dataset.open + (a?.closest("details") ? " (tous ses doubles)" : " (liste du haut)"); }),
    "sv01-002 (tous ses doubles)");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
