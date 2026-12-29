// Noms à tiret ou à point : « ho oh », « porygon z », « m mime », « jean paul » trouvent « Ho-Oh », « Porygon-Z »,
// « M. Mime » et « Jean-Paul … », à l'accueil comme dans l'Explorer.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// TCGdex compare le texte tel quel (« contient », sans casse) : seule la forme officielle trouve la carte
const CARTES = [
  { id: "sv01-250", localId: "250", name: "Ho-Oh", image: null },
  { id: "sv01-474", localId: "474", name: "Porygon-Z", image: null },
  { id: "sv01-122", localId: "122", name: "M. Mime", image: null },
];
const prepare = async ctx => {
  await ctx.route(/\/v2\/fr\/cards\?name=/, r => {
    const nom = new URL(r.request().url()).searchParams.get("name").toLowerCase();
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(CARTES.filter(c => c.name.toLowerCase().includes(nom))) });
  });
  await ctx.route(/\/v2\/fr\/illustrators/, r => r.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify(["Atsuko Nishida", "Jean-Paul Essai"]) }));
};
async function ouvrir(hash){
  const page = await openApp(env.browser, env.url, { prepare, hash });
  await page.setViewportSize({ width: 390, height: 844 });
  return page;
}

for(const [tape, id, nom] of [["ho oh", "sv01-250", "Ho-Oh"], ["porygon z", "sv01-474", "Porygon-Z"], ["m mime", "sv01-122", "M. Mime"]]){
  test(`accueil : « ${tape} » propose le Pokémon et la carte « ${nom} »`, async () => {
    const page = await ouvrir();
    await page.locator("#homeQ").fill(tape);
    await page.locator(`#homeCards:not([hidden]) [data-carte="${id}"]`).waitFor({ timeout: 8000 });
    assert.deepEqual(await page.locator("#homePoke:not([hidden]) li a").allTextContents(), [nom]);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test("Explorer : « porygon z » est suggéré, « ho oh » validé mène à Ho-Oh", async () => {
  const page = await ouvrir("explorer");
  await page.locator("#exPokeQ").fill("porygon z");
  const option = page.locator("#exPokeQList [role=option]");
  await option.first().waitFor({ timeout: 8000 });
  assert.equal(await option.first().locator("span").textContent(), "Porygon-Z");
  await page.locator("#exPokeQ").fill("ho oh");
  await page.locator("#exPoke button").click();
  await page.waitForFunction(() => location.hash === "#pokemon-250", null, { timeout: 8000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Explorer : « jean paul » suggère et ouvre l'illustrateur « Jean-Paul Essai »", async () => {
  const page = await ouvrir("explorer");
  await page.locator("#exIllusQ").fill("jean paul");
  await page.locator("#exIllusQList [role=option]", { hasText: "Jean-Paul Essai" }).waitFor({ timeout: 8000 });
  await page.locator("#exIllus button").click();
  await page.waitForFunction(() => decodeURIComponent(location.hash) === "#illustrateur-Jean-Paul Essai", null, { timeout: 8000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
