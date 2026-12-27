// Proposition d'échange : toucher une carte (ou Entrée / Espace) l'ouvre en grand, avant d'accepter ou de refuser.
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
const titre = page => page.locator("#dlg .card-sheet h2").innerText();
const attendreTitre = (page, re) => page.waitForFunction(r => new RegExp(r).test(document.querySelector("#dlg .card-sheet h2")?.textContent || ""), re.source);

function serveur(){
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  // Bob propose à Alice : il donne Carapuce et Dracaufeu ex, il demande Pikachu
  fake.trades.push({ id: "t1", proposer: BOB, recipient: ALICE,
    give: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX", value: 4.8 }, { card_id: "sv01-004", name: "Dracaufeu ex", value: 30 }],
    receive: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM", value: 5 }],
    status: "pending", proposer_done: false, recipient_done: false, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  return fake;
}

test("proposition reçue : toucher une carte l'ouvre en grand ; la suite reste dans le côté touché ; le focus revient", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { fake: serveur(), user: ALICE, hash: "echanges/propositions" });
  await page.setViewportSize({ width: 390, height: 844 });
  const carapuce = page.locator('.trade .mini [data-open="sv01-003"]');
  await carapuce.waitFor();
  assert.match(await carapuce.getAttribute("aria-label"), /^Voir Carapuce en grand, Excellent, 4,80\s€$/);
  await carapuce.click();
  await attendreTitre(page, /Carapuce/);
  assert.equal((await page.locator("#dlg .fiche-pos").innerText()).replace(/\s/g, ""), "1/2", "« Tu reçois » : 2 cartes");
  await page.keyboard.press("ArrowRight");
  await attendreTitre(page, /Dracaufeu/);
  assert.equal(await page.locator('#dlg .fiche-nav[data-nav="next"]').isDisabled(), true, "Pikachu (l'autre côté) n'est pas dans la suite");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.dataset.open === "sv01-004", null, { timeout: 3000 }).catch(() => {});
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open), "sv01-004", "focus sur la dernière carte vue");
  // La proposition n'a pas bougé : toujours à décider
  assert.equal(await page.locator('.trade [data-act="accept"]').count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("proposition reçue : Entrée et Espace ouvrent la carte ; sans réseau pour les cartes, la fiche porte son nom", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { fake: serveur(), user: ALICE, hash: "echanges/propositions",
    prepare: ctx => ctx.route(/\/v2\/\w+\/cards\//, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  const pikachu = page.locator('.trade .mini [data-open="sv01-001"]');
  await pikachu.waitFor();
  await pikachu.focus();
  await page.keyboard.press("Enter");
  await attendreTitre(page, /Pikachu/);
  assert.doesNotMatch(await titre(page), /sv01-001/, "le nom, pas l'identifiant");
  await page.keyboard.press("Escape");
  const y = await page.evaluate(() => scrollY);
  await page.locator('.trade .mini [data-open="sv01-004"]').focus();
  await page.keyboard.press(" ");
  await attendreTitre(page, /Dracaufeu/);
  assert.equal(await page.evaluate(() => scrollY), y, "Espace n'a pas fait défiler la page");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("proposition : décocher la carte depuis sa fiche ne replie pas l'historique, ne ramène pas en haut, garde le focus", { timeout: 60000 }, async () => {
  const fake = serveur();
  const t = fake.trades[0];
  fake.trades.push({ ...t, id: "t0", status: "declined" });
  // Alice a Carapuce en 2 exemplaires, 1 proposé à l'échange : « Mes doubles (1) »
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-003": true }, "pk.items": { "sv01-003": { q: 2, c: "", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 500 });
  const doubles = () => page.locator('#main .tabs a[data-tab="doubles"] .note').innerText();
  await page.locator("#main details.panel summary").click();
  const v = page.locator('.trade[data-trade="t0"] .mini [data-open="sv01-003"]');
  await v.focus(); await page.keyboard.press("Enter");
  await attendreTitre(page, /Carapuce/);
  assert.equal(await doubles(), "(1)");
  await page.locator("#dlgOwn").uncheck();
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-003"]);
  await page.waitForTimeout(300);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.dataset.open === "sv01-003", null, { timeout: 3000 }).catch(() => {});
  const r = await page.evaluate(() => ({ ouvert: document.querySelector("#main details.panel").open, id: document.activeElement?.dataset.open || null,
    histo: document.activeElement?.closest("[data-trade]")?.dataset.trade || null, y: scrollY }));
  assert.equal(r.ouvert, true, "historique resté déplié " + JSON.stringify(r));
  assert.equal(r.id, "sv01-003");
  assert.equal(r.histo, "t0", "dans la proposition d'où elle a été ouverte");
  assert.ok(r.y > 0, "pas revenu en haut");
  assert.equal(await doubles(), "(0)", "le compteur « Mes doubles » suit");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
