// « Ce qu'il me manque » : une carte cochée depuis sa fiche (ou dans un autre onglet) quitte la liste SUR PLACE —
// avant, toute la page se redessinait : « Recherche… », retour en haut, extensions repliées, focus perdu.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const meta = (id, name, set) => ({ name, set, setId: id.split("-")[0], n: id.split("-")[1], img: null });
// Commencées : Écarlate et Violet (Pikachu) et Évolutions à Paldea (Évoli) → il manque 002, 003, 004 et sv02-002
const COLLECTION = { "pk.owned": { "sv01-001": true, "sv02-001": true },
  "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu", "Écarlate et Violet"), "sv02-001": meta("sv02-001", "Évoli", "Évolutions à Paldea") } };
const etat = page => page.evaluate(() => ({ y: Math.round(scrollY), focus: document.activeElement?.dataset.open || document.activeElement?.id || null,
  groupes: [...document.querySelectorAll("#main details.setgroup")].map(d => (d.querySelector("[data-exclude]")?.dataset.exclude || "?") + (d.open ? ":ouvert" : ":fermé")),
  cartes: [...document.querySelectorAll("#main details.setgroup [data-open]")].map(b => b.dataset.open), charge: !!document.querySelector("#main .loader") }));

async function ouvrirManque(page){
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator('#main details.setgroup [data-open="sv01-003"]').waitFor();
  // L'utilisateur replie « Évolutions à Paldea » et descend dans la liste
  await page.evaluate(() => { const d = [...document.querySelectorAll("#main details.setgroup")].find(x => x.querySelector('[data-exclude="sv02"]')); d.open = false; });
  await page.locator('#main [data-open="sv01-003"]').scrollIntoViewIfNeeded();
}

test("« Ce qu'il me manque » : « Je l'ai » depuis la fiche retire la carte sur place (place, dépliés, focus sur la voisine)", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: COLLECTION });
  await ouvrirManque(page);
  const avant = await etat(page);
  assert.deepEqual(avant.cartes, ["sv01-002", "sv01-003", "sv01-004", "sv02-002"]);
  await page.locator('#main [data-open="sv01-003"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Carapuce" }).waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-003"] === true);
  // Rien ne bouge sous la fiche ouverte : ses flèches répondent encore
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowRight");
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  await page.keyboard.press("ArrowLeft");
  await page.locator("#dlg .card-sheet h2", { hasText: "Carapuce" }).waitFor();
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector('#main [data-open="sv01-003"]'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const apres = await etat(page);
  assert.deepEqual(apres.cartes, ["sv01-002", "sv01-004", "sv02-002"], "la carte cochée est partie");
  assert.deepEqual(apres.groupes, avant.groupes, "extensions dépliées / repliées comme avant");
  assert.ok(Math.abs(apres.y - avant.y) <= 2, `même place (${avant.y} → ${apres.y})`);
  assert.equal(apres.focus, "sv01-004", "focus sur la voisine (même rang)");
  assert.equal(apres.charge, false);
  assert.match(await page.locator("#main .kpi b").first().innerText(), /^3$/, "compteur « cartes recherchées » à jour");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Ce qu'il me manque » : une carte cochée dans un autre onglet quitte la liste sans tout remettre à zéro", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: COLLECTION });
  await ouvrirManque(page);
  const avant = await etat(page);
  const b = await page.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.locator('input[data-own="sv01-002"]').check();
  await page.waitForFunction(() => !document.querySelector('#main [data-open="sv01-002"]'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  const apres = await etat(page);
  assert.deepEqual(apres.cartes, ["sv01-003", "sv01-004", "sv02-002"]);
  assert.deepEqual(apres.groupes, avant.groupes);
  assert.ok(Math.abs(apres.y - avant.y) <= 40, `place gardée (${avant.y} → ${apres.y})`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Précédent ferme d'abord la fiche, puis quitte la page (PK-03). Second cas : la page quittée d'un coup, fiche ouverte
// (appui long sur Précédent, historique du navigateur).
for(const dUnCoup of [false, true]) test(`« Ce qu'il me manque » : cocher puis « retour »${dUnCoup ? " d'un coup, fiche ouverte" : ""} — la page d'arrivée n'est pas recouverte par la liste`, { timeout: 60000 }, async () => {
  // Départ : une page qui ne change pas l'onglet des échanges (ici, un classeur disparu)
  const page = await openApp(env.browser, env.url, { hash: "classeur-x", storage: COLLECTION });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator("#main .error", { hasText: "n'existe plus" }).waitFor();
  await page.evaluate(() => { location.hash = "echanges/manque"; });
  await page.locator('#main details.setgroup [data-open="sv01-003"]').waitFor();
  await page.locator('#main [data-open="sv01-003"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Carapuce" }).waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-003"] === true);
  if(dUnCoup) await page.evaluate(() => history.go(-2));
  else{
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector("#dlg[open]"));
    assert.equal(await page.evaluate(() => location.hash), "#echanges/manque", "la fiche seule se ferme");
    await page.goBack();   // aussitôt : le redessin de la liste peut être en cours
  }
  await page.waitForFunction(() => location.hash === "#classeur-x");
  await page.locator("#main .error", { hasText: "n'existe plus" }).waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator("#main h1", { hasText: "Ce qu'il me manque" }).count(), 0, "pas de liste par-dessus la page d'arrivée");
  assert.equal(await page.locator("#main .error", { hasText: "n'existe plus" }).isVisible(), true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Ce qu'il me manque » : la dernière carte visible cochée, le focus va à sa voisine visible (pas dans une extension repliée)", { timeout: 60000 }, async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: COLLECTION });
  await ouvrirManque(page);   // « Évolutions à Paldea » (sv02-002) repliée
  await page.locator('#main [data-open="sv01-004"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-004"] === true);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector('#main [data-open="sv01-004"]'), null, { timeout: 5000 });
  await page.waitForTimeout(300);
  assert.equal((await etat(page)).focus, "sv01-003", "voisine visible, pas sv02-002 (repliée)");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
