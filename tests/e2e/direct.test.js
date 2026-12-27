// « Prix en direct » : une fausse caméra filme des cartes dessinées ; vrai Web Worker, vraie reconnaissance,
// prix du faux TCGdex. Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls, FAKE_CAMERA, fakeScanner, fausseVue } = require("./helpers");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

const DEUX = [{ n: 1, x: 120, y: 240, w: 170 }, { n: 2, x: 330, y: 240, w: 170 }];
async function ouvrir(cartes, o = {}) {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", ...o, prepare: async (ctx) => { await fausseVue(ctx, cartes, o.ids); await o.prepare?.(ctx); } });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  await page.waitForFunction(() => document.querySelector("#scanDlg video")?.videoWidth > 0);
  await page.locator("#scanDirect").click();
  return page;
}

test("deux cartes filmées : un prix sur chacune, la plus chère en vert, rien d'ajouté sans accord", async () => {
  const page = await ouvrir(DEUX, { storage: { "pk.owned": { "sv02-002": true } } });
  const tags = page.locator(".dx-tag");
  await page.getByRole("button", { name: "Pikachu : 5,00 €" }).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: "Mew : 12,00 €" }).waitFor();
  assert.equal(await tags.count(), 2);
  assert.equal(await page.locator(".dx-tag.top").innerText(), (await page.getByRole("button", { name: "Mew : 12,00 €" }).innerText()));
  await page.locator(".scan-msg", { hasText: "2 cartes · 17,00 €" }).waitFor();
  // étiquettes posées sur les cartes : Pikachu à gauche, Mew à droite
  const [p, m] = [await page.getByRole("button", { name: /^Pikachu :/ }).boundingBox(), await page.getByRole("button", { name: /^Mew :/ }).boundingBox()];
  assert.ok(p.x < m.x);

  assert.equal((await ls(page, "pk.owned"))["sv01-001"], undefined);
  await page.getByRole("button", { name: /^Pikachu :/ }).dispatchEvent("click");
  await page.locator(".dx-card h3", { hasText: "Pikachu" }).waitFor();
  await page.locator("[data-dx-add]").click();
  await page.locator(".dx-card").getByText("✓ Ajoutée").waitFor();
  assert.equal((await ls(page, "pk.owned"))["sv01-001"], true);
  await page.locator(".ls-list li", { hasText: "Pikachu" }).getByText("✓ Ajoutée").waitFor();

  // mauvaise carte : retirée, elle ne revient pas alors qu'elle est toujours filmée
  await page.getByRole("button", { name: "Retirer Mew de la liste" }).click();
  await page.waitForTimeout(1500);
  assert.equal(await tags.count(), 1); assert.equal(await page.locator(".ls-list li").count(), 1);

  await page.locator("[data-dx-off]").click();
  await page.locator("#scanQ").waitFor();
  assert.equal(await page.locator(".dx-layer, .dx-panel").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("même illustration dans deux extensions : fourchette, puis prix exact une fois l'édition choisie", async () => {
  const page = await ouvrir([{ n: 1, x: 225, y: 240, w: 220 }], { ids: { "sv01-001": 1, "sv02-002": 1 } });
  await page.locator(".dx-tag", { hasText: "dès 5,00 €" }).waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: /^Choisir l'édition/ }).click();
  await page.getByText("Quelle édition ?").waitFor();
  await page.locator('[data-dx-pick="sv02-002"]').click();
  await page.locator(".dx-tag", { hasText: /^12,00\s€$/ }).waitFor();
  await page.locator(".dx-one h3", { hasText: "Mew" }).waitFor();
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("catalogue injoignable : le message dit quoi faire, et rouvrir réessaie", async () => {
  let coupe = true;
  const page = await ouvrir(DEUX, { prepare: (ctx) => ctx.route("**/data/card-prints.bin", (r) => (coupe ? r.abort() : r.fallback())) });
  await page.locator(".scan-msg", { hasText: "vérifie ta connexion" }).waitFor({ timeout: 10000 });
  coupe = false;
  await page.locator("[data-dx-off]").click(); await page.locator("#scanDirect").click();
  await page.getByRole("button", { name: /^Pikachu :/ }).waitFor({ timeout: 20000 });
  await page.locator("#scanDlg .close").click();
  await page.waitForFunction(() => !document.querySelector("#scanDlg").open);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("ajouter à la collection depuis la liste : une carte, puis toutes les nouvelles, sans doubler les possédées", async () => {
  const vue = [{ n: 1, x: 80, y: 240, w: 115 }, { n: 2, x: 225, y: 240, w: 115 }, { n: 3, x: 370, y: 240, w: 115 }];
  const page = await ouvrir(vue, { ids: { "sv01-001": 1, "sv02-002": 2, "sv01-002": 3 }, storage: { "pk.owned": { "sv02-002": true } } });
  await page.locator("[data-dx-all]", { hasText: "Ajouter les 2 nouvelles cartes" }).waitFor({ timeout: 20000 });
  await page.locator(".ls-list li", { hasText: "Déjà ×1" }).getByRole("button", { name: "Voir Mew" }).waitFor();
  await page.locator("[data-dx-all]").click();
  await page.waitForFunction(() => document.querySelectorAll(".dx-seen .ls-ok").length === 2);
  const o = await ls(page, "pk.owned");
  assert.ok(o["sv01-001"] && o["sv01-002"]);
  assert.equal((await ls(page, "pk.items"))?.["sv02-002"]?.q ?? 1, 1, "Mew, déjà possédé, n'est pas doublé");
  assert.equal(await page.locator("[data-dx-all]").count(), 0, "plus rien à ajouter");
  assert.deepEqual(page.errors, []);
  await page.close();

  const p2 = await ouvrir(DEUX);
  await p2.getByRole("button", { name: "Ajouter Pikachu à ma collection" }).click({ timeout: 20000 });
  await p2.locator(".ls-list li", { hasText: "Pikachu" }).getByText("✓ Ajoutée").waitFor();
  const o2 = await ls(p2, "pk.owned");
  assert.ok(o2["sv01-001"]); assert.equal(o2["sv02-002"], undefined);
  await p2.close();
});
