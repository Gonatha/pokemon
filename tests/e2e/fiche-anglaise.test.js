// Base française en panne : une carte cochée en anglais garde une fiche marquée `en`, réécrite en français dès
// qu'il revient (avant : le nom anglais restait pour toujours, synchronisé et publié dans les échanges).
// Un test par chemin d'entrée : grille, « Tout cocher », Explorer, fiche hors extension, scanner.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls, FAKE_CAMERA, fakeScanner } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

// L'anglais a ses propres noms (dans la vraie base aussi)
const EN = { "Dracaufeu ex": "Charizard ex", "Salamèche": "Charmander", "Carapuce": "Squirtle", "Évoli": "Eevee",
  "Écarlate et Violet": "Scarlet & Violet", "Évolutions à Paldea": "Paldea Evolved" };
const anglais = v => Array.isArray(v) ? v.map(anglais) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === "name" && EN[x] ? EN[x] : anglais(x)])) : v;
// `etat.panne` : la base française répond 503 (l'anglaise, elle, répond)
const panneFr = etat => async ctx => {
  await ctx.route("https://api.tcgdex.net/v2/en/**", r => {
    const b = tcgdex(r.request().url());
    return b ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(anglais(b)) }) : r.fallback();
  });
  await ctx.route("https://api.tcgdex.net/v2/fr/**", r => etat.panne ? r.fulfill({ status: 503, contentType: "text/plain", body: "indisponible" }) : r.fallback());
};
const fiche = async (page, id) => (await ls(page, "pk.ownedMeta") || {})[id];

test("grille : cochée pendant la panne → fiche anglaise marquée ; le français revenu → réécrite en français", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panneFr(etat) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('input[data-own="sv01-004"]').check();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]);
  assert.deepEqual(await fiche(page, "sv01-004"), { name: "Charizard ex", set: "Scarlet & Violet", setId: "sv01", n: "004",
    img: "https://assets.tcgdex.net/fr/sv/sv01/004", en: true });
  // Le service revient : l'extension rouverte réécrit la fiche en français, sans la marque
  etat.panne = false;
  await page.reload();
  await page.locator('.card[data-id="sv01-004"] .cname', { hasText: "Dracaufeu" }).waitFor({ timeout: 10000 });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]?.name === "Dracaufeu ex");
  const f = await fiche(page, "sv01-004");
  assert.equal(f.set, "Écarlate et Violet");
  assert.equal("en" in f, false, "réparée : plus de marque");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Tout cocher » pendant la panne : fiches marquées ; une fiche française mise de côté reste française", async () => {
  const etat = { panne: true };
  // Salamèche : décochée avant (exemplaires mis de côté, fiche française gardée avec eux)
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panneFr(etat),
    storage: { "pk.owned": { "sv01-002": true }, "pk.items": { "sv01-002": { q: 2, c: "", t: 0 } },
      "pk.ownedMeta": { "sv01-002": { name: "Salamèche", set: "Écarlate et Violet", setId: "sv01", n: "002", img: null } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('input[data-own="sv01-002"]').uncheck();
  if(!await page.locator("#checkAll").isVisible()) await page.locator(".acts summary").click();
  await page.locator("#checkAll").click();
  await page.waitForTimeout(450);   // délibéré : un 2e toucher sous 400 ms est un double toucher, ignoré
  await page.locator("#checkAll").click();   // « Confirmer (4 cartes) »
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem("pk.owned") || "{}")).length === 4);
  assert.equal((await fiche(page, "sv01-004")).name, "Charizard ex");
  assert.equal((await fiche(page, "sv01-004")).en, true);
  const sal = await fiche(page, "sv01-002");
  assert.equal(sal.name, "Salamèche", "la fiche française mise de côté n'est pas remplacée par l'anglais");
  assert.equal("en" in sal, false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Explorer pendant la panne : fiche anglaise marquée ; rouvert après, réécrite en français", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { prepare: panneFr(etat) });
  await page.setViewportSize({ width: 390, height: 844 });
  const h = await page.evaluate(() => CardfolioCore.exploreHash({ kind: "pokemon", dexId: 6 }));
  await page.evaluate(h => { location.hash = h; }, h);
  await page.locator('input[data-own="sv01-004"]').check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]?.en === true);
  assert.equal((await fiche(page, "sv01-004")).name, "Charizard ex");
  // Le service revient SANS recharger : la liste des extensions reste celle de la panne (anglaise). Rouvert, Explorer
  // a le nom français de la carte mais pas encore celui de l'extension : la fiche reste MARQUÉE (sinon le nom
  // d'extension anglais serait figé pour toujours — testeur)
  etat.panne = false;
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").waitFor();
  await page.evaluate(h => { location.hash = h; }, h);
  await page.locator('input[data-own="sv01-004"]').waitFor();
  await page.waitForTimeout(300);
  const entre = await fiche(page, "sv01-004");
  assert.equal(entre.en, true, `encore marquée tant que l'extension est anglaise : ${JSON.stringify(entre)}`);
  // Rechargée (liste française) puis rouverte : tout en français, marque retirée
  await page.reload();   // l'adresse est celle d'Explorer : il se rouvre
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]?.name === "Dracaufeu ex", null, { timeout: 10000 });
  const f = await fiche(page, "sv01-004");
  assert.equal(f.set, "Écarlate et Violet");
  assert.equal("en" in f, false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche hors extension pendant la panne : « Je l'ai » → fiche anglaise marquée", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { prepare: panneFr(etat) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").waitFor();
  await page.evaluate(() => openCard("sv01-004"));
  await page.locator("#dlg .card-sheet h2", { hasText: "Charizard" }).waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-004"]);
  const f = await fiche(page, "sv01-004");
  assert.equal(f.name, "Charizard ex");
  assert.equal(f.en, true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner pendant la panne : carte ajoutée → fiche anglaise marquée", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panneFr(etat) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  // (la fausse API filtre sur le nom français : Pikachu, même nom dans les deux langues)
  await page.locator("#scanQ").fill("Pikachu");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  await page.locator("#scanDlg [data-scan-ok]").first().click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-001"]);
  const f = await fiche(page, "sv01-001");
  assert.equal(f.set, "Scarlet & Violet", "extension en anglais (liste des séries de secours)");
  assert.equal(f.en, true);
  // Le service revient sans recharger : une carte trouvée en français, mais extension encore nommée en anglais
  // (liste de la panne) → marquée aussi, pour être réparée plus tard
  etat.panne = false;
  await page.locator("#scanQ").fill("Salamèche");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-res h3", { hasText: "Salamèche" }).waitFor({ timeout: 15000 });
  await page.locator("#scanDlg [data-scan-ok]").first().click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.ownedMeta") || "{}")["sv01-002"]);
  const g = await fiche(page, "sv01-002");
  assert.equal(g.name, "Salamèche");
  assert.equal(g.set, "Scarlet & Violet");
  assert.equal(g.en, true, "extension anglaise : marquée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
