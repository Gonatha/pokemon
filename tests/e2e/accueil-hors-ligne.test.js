// Accueil sans réseau (ou service en panne) : chercher une carte répond quand même « est-ce que je l'ai ? »
// avec les cartes possédées enregistrées sur l'appareil.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const meta = (id, name, set) => ({ name, set, setId: id.split("-")[0], n: id.split("-")[1], img: null });
const MES_CARTES = {
  "pk.owned": { "sv01-004": true, "sv02-001": true },
  "pk.ownedMeta": { "sv01-004": meta("sv01-004", "Dracaufeu ex", "Écarlate et Violet"), "sv02-001": meta("sv02-001", "Évoli", "Évolutions à Paldea"),
    "sv01-002": meta("sv01-002", "Salamèche", "Écarlate et Violet") },   // fiche restée d'une carte décochée
};
const titre = page => page.locator("#homeCardsT").innerText();
async function chercher(page, q){
  await page.locator("#homeQ").fill("");
  await page.locator("#homeQ").fill(q);
  await page.locator("#homeCards:not([hidden])").waitFor();
  await page.waitForFunction(t => document.querySelector("#homeQ").value === t && !!document.querySelector("#homeCardsT").textContent, q);
}

test("hors ligne : l'accueil trouve mes cartes (accents ignorés), et le toucher ouvre la fiche sur place", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await chercher(page, "dracaufeu");
  await page.locator("#homeCardsT", { hasText: "Hors ligne : tes cartes qui correspondent" }).waitFor();
  assert.match(await titre(page), /1$/);
  const b = page.locator('#homeCards [data-carte="sv01-004"]');
  assert.equal(await b.getAttribute("aria-label"), "Dracaufeu ex, Écarlate et Violet, n° 004, je l'ai");
  // Le toucher ouvre la fiche ici : l'adresse ne change pas (l'extension ne s'ouvrirait peut-être pas hors ligne)
  const avant = await page.evaluate(() => location.hash);
  await b.click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  assert.equal(await page.evaluate(() => location.hash), avant);
  // Fermée : l'accueil et sa recherche sont toujours là
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#homeQ").inputValue(), "dracaufeu");
  assert.equal(await page.locator('#homeCards [data-carte="sv01-004"]').isVisible(), true);
  // Sans accent ; une carte non possédée (Salamèche, fiche restée) n'apparaît jamais
  await chercher(page, "evoli");
  await page.locator('#homeCards [data-carte="sv02-001"]').waitFor();
  await chercher(page, "salam");
  await page.locator("#homeCardsT", { hasText: "il faut une connexion pour les chercher" }).waitFor();
  assert.equal(await page.locator("#homeCards [data-carte]").count(), 0, "jamais « tu ne l'as pas » : le message d'avant");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("service des cartes en panne : mes cartes aussi, titre « Le service ne répond pas » ; en ligne, rien ne change", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r =>
    etat.panne ? r.fulfill({ status: 503, contentType: "text/plain", body: "indisponible" }) : r.fallback()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await chercher(page, "dracaufeu");
  await page.locator("#homeCardsT", { hasText: "Le service ne répond pas : tes cartes qui correspondent" }).waitFor();
  await page.locator('#homeCards [data-carte="sv01-004"]').waitFor();
  // Le service revient : la vraie recherche, et le toucher ramène à l'extension comme avant
  etat.panne = false;
  await chercher(page, "dracaufeu");
  await page.locator("#homeCardsT", { hasText: /^Cartes/ }).waitFor();
  await page.locator('#homeCards [data-carte="sv01-004"]').click();
  await page.waitForFunction(() => location.hash === "#set-sv01");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("réseau coupé pour le français seulement (l'anglais répond vide) : titre « Le réseau ne répond pas », pas « le service »", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r =>
    /\/v2\/fr\//.test(r.request().url()) ? r.abort() : r.fulfill({ status: 200, contentType: "application/json", body: "[]" })) });
  await page.setViewportSize({ width: 390, height: 844 });
  await chercher(page, "dracaufeu");
  await page.locator("#homeCardsT", { hasText: "tes cartes qui correspondent" }).waitFor();
  assert.match(await page.locator("#homeCardsT").innerText(), /^Le réseau ne répond pas : tes cartes qui correspondent/);
  await page.locator('#homeCards [data-carte="sv01-004"]').waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("hors ligne, depuis l'accueil : décocher puis recocher garde le nom de la carte, et la liste suit la collection", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards(\?|\/)/, r => r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await chercher(page, "dracaufeu");
  await page.locator('#homeCards [data-carte="sv01-004"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  // Erreur de doigt : décochée puis recochée
  await page.locator("#dlgOwn").uncheck();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-004"] === true);
  assert.equal((await ls(page, "pk.ownedMeta"))["sv01-004"]?.name, "Dracaufeu ex", "le nom n'est pas perdu (synchronisé tel quel)");
  // Décochée, fiche REDESSINÉE (prix perso posé), puis recochée : le nom tient toujours
  await page.locator("#dlgOwn").uncheck();
  await page.evaluate(() => { custom["sv01-004"] = 12; LS.set("pk.custom", custom); openCard("sv01-004"); });
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  await page.locator("#dlgOwn").check();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.owned") || "{}")["sv01-004"] === true);
  assert.equal((await ls(page, "pk.ownedMeta"))["sv01-004"]?.name, "Dracaufeu ex", "nom gardé après un redessin hors ligne");
  // Décochée pour de bon puis fermée : elle quitte « tes cartes qui correspondent » (plus de « je l'ai » mensonger)
  await page.locator("#dlgOwn").uncheck();
  await page.keyboard.press("Escape");
  await page.locator("#homeCardsT", { hasText: "il faut une connexion pour les chercher" }).waitFor({ timeout: 3000 });
  assert.equal(await page.locator("#homeCards [data-carte]").count(), 0);
  // Le focus va au titre du bloc, pas au champ (le clavier du téléphone ne surgit pas)
  assert.equal(await page.evaluate(() => document.activeElement?.id), "homeCardsT");
  // Recochée dans un autre onglet : elle revient dans la liste, sans retaper
  const autre = await page.context().newPage();
  await autre.goto(env.url + "#set-sv01");
  await autre.evaluate(() => { owned["sv01-004"] = true; ownedMeta["sv01-004"] = { name: "Dracaufeu ex", set: "Écarlate et Violet", setId: "sv01", n: "004", img: null };
    LS.set("pk.ownedMeta", ownedMeta); LS.set("pk.owned", owned); });
  await page.locator('#homeCards [data-carte="sv01-004"]').waitFor({ timeout: 5000 });
  await page.locator("#homeCardsT", { hasText: "Hors ligne : tes cartes qui correspondent" }).waitFor();
  await autre.close();
  // Recochée ailleurs (autre onglet) pendant que le repli d'une autre recherche est affiché : elle y apparaît
  await chercher(page, "evoli");
  await page.locator('#homeCards [data-carte="sv02-001"]').waitFor();
  const b = await page.context().newPage();
  await b.goto(env.url + "#set-sv01");
  await b.evaluate(() => { owned["sv02-002"] = true; ownedMeta["sv02-002"] = { name: "Évoli de Paldea", set: "Évolutions à Paldea", setId: "sv02", n: "002", img: null };
    LS.set("pk.ownedMeta", ownedMeta); LS.set("pk.owned", owned); });
  await page.locator('#homeCards [data-carte="sv02-002"]').waitFor({ timeout: 5000 });
  assert.match(await titre(page), /2$/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

const tcg = langue => new RegExp(`/v2/${langue}/`);
const repli = page => page.locator("#homeCardsT", { hasText: "tes cartes qui correspondent" }).waitFor();
for(const [enErreur, coupee] of [["fr", "en"], ["en", "fr"]]){
  test(`${enErreur} en 503 et ${coupee} coupé : le service l'emporte sur le réseau dans le titre`, async () => {
    const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r =>
      tcg(coupee).test(r.request().url()) ? r.abort() : r.fulfill({ status: 503, contentType: "text/plain", body: "indisponible" })) });
    await chercher(page, "dracaufeu");
    await repli(page);
    assert.match(await titre(page), /^Le service ne répond pas : /);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}

test("navigateur hors ligne avec une seule langue coupée : « Hors ligne » ; réseau revenu, « Rechercher » rend les vraies cartes", async () => {
  const etat = { coupe: true };
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r => {
    if(!etat.coupe) return r.fallback();
    return tcg("fr").test(r.request().url()) ? r.abort() : r.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  }) });
  await page.context().setOffline(true);
  await chercher(page, "dracaufeu");
  await repli(page);
  assert.match(await titre(page), /^Hors ligne : /);
  etat.coupe = false;
  await page.context().setOffline(false);
  await chercher(page, "dracaufeu");
  await page.locator("#homeCardsT", { hasText: /^Cartes/ }).waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("titre « Le réseau ne répond pas » : décocher puis recocher depuis la fiche, le titre et le message suivent", async () => {
  const page = await openApp(env.browser, env.url, { storage: MES_CARTES, prepare: ctx => ctx.route(/\/v2\/\w+\/cards(\?|\/)/, r =>
    tcg("fr").test(r.request().url()) ? r.abort() : /cards\?/.test(r.request().url()) ? r.fulfill({ status: 200, contentType: "application/json", body: "[]" }) : r.abort()) });
  await page.setViewportSize({ width: 390, height: 844 });
  await chercher(page, "dracaufeu");
  await repli(page);
  await page.locator('#homeCards [data-carte="sv01-004"]').click();
  await page.locator("#dlg .card-sheet h2", { hasText: "Dracaufeu" }).waitFor();
  await page.locator("#dlgOwn").uncheck();
  await page.keyboard.press("Escape");
  await page.locator("#homeCardsT", { hasText: "Cartes : le réseau ne répond pas" }).waitFor({ timeout: 3000 });
  assert.equal(await page.locator("#homeCards [data-carte]").count(), 0);
  // Recochée (geste de l'app) : elle revient sous le même titre
  await page.evaluate(m => { owned["sv01-004"] = true; ownedMeta["sv01-004"] = m; LS.set("pk.ownedMeta", ownedMeta); LS.set("pk.owned", owned); rafraichirRepliAccueil(); }, MES_CARTES["pk.ownedMeta"]["sv01-004"]);
  await page.locator('#homeCards [data-carte="sv01-004"]').waitFor();
  assert.match(await titre(page), /^Le réseau ne répond pas : tes cartes qui correspondent/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
