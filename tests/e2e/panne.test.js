// Panne du service des cartes (TCGdex) : un message juste, jamais une liste vide sans un mot.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Répond 503 aux adresses TCGdex qui correspondent à `motif` tant que `etat.panne` est vrai
const panne = (motif, etat) => async ctx => {
  await ctx.route(motif, route => etat.panne ? route.fulfill({ status: 503, body: "{}" }) : route.fallback());
};

test("panne : toutes les séries en 503 → message « service » puis reprise au retour sur l'app (avant : « Aucune extension » sans un mot)", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { prepare: panne(/\/v2\/(fr|en)\/series\/[^/?]+$/, etat) });
  // Sur l'accueil, le message est montré dans la page (et recopié dans la barre latérale des extensions)
  await page.locator("#shelves .error").waitFor();
  assert.match(await page.locator("#shelves .error").innerText(), /le service des cartes ne répond pas pour le moment/);
  assert.equal(await page.locator("#series .error").getAttribute("data-reessai"), "series");
  // Le service revient ; l'utilisateur revient sur l'app
  etat.panne = false;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.locator('a[href="#set-sv01"]').first().waitFor({ state: "attached" });   // liste chargée (repliée à l'accueil)
  assert.equal(await page.locator(".error").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("panne : la base française en 503, l'anglaise répond → les extensions s'affichent (en anglais), sans message", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { prepare: panne(/\/v2\/fr\/series\/[^/?]+$/, etat) });
  await page.locator('a[href="#set-sv01"]').first().waitFor({ state: "attached" });   // liste chargée (repliée à l'accueil)
  assert.equal(await page.locator(".error").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("panne : une seule série en 503 → les autres s'affichent, sans message", async () => {
  // Le faux service n'a qu'une série : on en ajoute une seconde qui tombe en panne
  const page = await openApp(env.browser, env.url, { prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/series$/, route => route.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify([{ id: "sv", name: "Écarlate et Violet" }, { id: "xy", name: "XY" }]) }));
    await ctx.route(/\/v2\/(fr|en)\/series\/xy$/, route => route.fulfill({ status: 503, body: "{}" }));
  } });
  await page.locator('a[href="#set-sv01"]').first().waitFor({ state: "attached" });   // liste chargée (repliée à l'accueil)
  assert.equal(await page.locator(".error").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("panne : Explorer en 503 dit « service des cartes », pas « le réseau ne répond pas »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "pokemon-25", prepare: panne(/\/v2\/(fr|en)\/cards\?/, { panne: true }) });
  await page.locator("#main .error").waitFor();
  const t = await page.locator("#main .error").innerText();
  assert.match(t, /le service des cartes ne répond pas/);
  assert.doesNotMatch(t, /réseau/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("panne : séries (détails, puis liste française elle-même) en 503 — une extension ouverte par son adresse s'affiche quand même", async () => {
  // Détails des séries en panne dans les deux langues : message, mais la page demandée s'ouvre (pas seulement l'erreur)
  let page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panne(/\/v2\/(fr|en)\/series\/[^/?]+$/, { panne: true }) });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  assert.match(await page.locator("#series .error").innerText(), /le service des cartes ne répond pas/, "barre latérale : le message, pas « Aucune extension »");
  assert.equal(await page.locator("#series .error").getAttribute("data-reessai"), "series", "le nouvel essai reste armé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
  // La liste française elle-même en panne, l'anglaise répond : l'extension s'affiche, sans message
  page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panne(/\/v2\/fr\/series(\/[^/?]+)?$/, { panne: true }) });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await page.waitForFunction(() => seriesData.length > 0);   // liste des extensions venue de l'anglais
  assert.equal(await page.locator(".error").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("panne : un nouvel essai raté (retour sur l'app) ne recharge pas la page en cours ni ne la remonte", async () => {
  let essais = 0;   // requêtes de détail des séries (chaque chargement de la liste en fait)
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/series\/[^/?]+$/, route => { essais++; return route.fulfill({ status: 503, body: "{}" }); });
  } });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await page.evaluate(() => { window.__grille = document.querySelector("#grid"); scrollTo(0, 300); });
  await page.waitForTimeout(200);
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 100, "page défilée");
  // Retour sur l'app : le nouvel essai part (le message perd sa marque), échoue (elle revient)
  const avant = essais;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  for(let i = 0; i < 100 && essais === avant; i++) await page.waitForTimeout(50);
  assert.ok(essais > avant, "le nouvel essai est bien parti");
  await page.waitForFunction(() => !!document.querySelector("#series .error[data-reessai='series']"));
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => scrollY), y, "même position");
  assert.equal(await page.evaluate(() => window.__grille === document.querySelector("#grid")), true, "la grille n'a pas été redessinée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Recherche de cartes (/cards?…) en 503 tant que `etat.panne` ; `etat.fr` : seule la base française en panne
const panneRecherche = (etat, demandes) => async ctx => {
  await ctx.route(/\/v2\/(fr|en)\/cards\?/, route => {
    const u = route.request().url(); demandes && demandes.push(u);
    const touche = etat.panne && (!etat.fr || /\/v2\/fr\//.test(u));
    return touche ? route.fulfill({ status: 503, body: "{}" }) : route.fallback();
  });
};

test("recherche pendant une panne : Explorer dit « service », pas « Aucun Pokémon… Vérifie l'orthographe » ; rien n'est gardé, le retour du service suffit", async () => {
  const etat = { panne: true };
  const page = await openApp(env.browser, env.url, { hash: "explorer", prepare: panneRecherche(etat) });
  await page.locator("#exPokeQ").waitFor();
  await page.locator("#exPokeQ").fill("Zzzorglub");   // absent de la liste locale : demandé au service
  await page.locator("#exPoke button").click();
  const msg = page.locator("#exPoke .msg");
  await msg.filter({ hasText: /Recherche impossible/ }).waitFor();
  assert.match(await msg.innerText(), /le service des cartes ne répond pas pour le moment/);
  assert.doesNotMatch(await msg.innerText(), /Aucun Pokémon|orthographe/);
  // Le service revient : la même recherche, sans recharger, répond vraiment (le vide n'a pas été gardé)
  etat.panne = false;
  await page.locator("#exPoke button").click();
  await msg.filter({ hasText: /Aucun Pokémon trouvé pour « Zzzorglub »/ }).waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("recherche pendant une panne : l'accueil le dit (avant : le bloc Cartes disparaissait) ; base française seule en panne → cartes, et rien de gardé", async () => {
  const etat = { panne: true }, demandes = [];
  const page = await openApp(env.browser, env.url, { prepare: panneRecherche(etat, demandes) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").fill("dracaufeu");
  await page.locator("#homeCardsT", { hasText: "le service ne répond pas pour le moment" }).waitFor();
  // Le service revient : retaper suffit
  etat.panne = false;
  await page.locator("#homeQ").fill("");
  await page.locator("#homeQ").fill("dracaufeu");
  await page.locator("#homeCardsT", { hasText: /Cartes/ }).filter({ hasNotText: /service|connexion/ }).waitFor();
  // Seule la base française en panne : les cartes de l'anglaise s'affichent ; la réponse partielle n'est pas gardée
  Object.assign(etat, { panne: true, fr: true });
  await page.locator("#homeQ").fill("");
  await page.locator("#homeQ").fill("pikachu");
  await page.locator("#homeCardsT", { hasText: /Cartes/ }).filter({ hasNotText: /service|connexion/ }).waitFor();
  const n = demandes.filter(u => /\/v2\/fr\/cards\?name=pikachu/i.test(u)).length;
  await page.locator("#homeQ").fill("");
  await page.locator("#homeQ").fill("pikachu");
  for(let i = 0; i < 40 && demandes.filter(u => /\/v2\/fr\/cards\?name=pikachu/i.test(u)).length === n; i++) await page.waitForTimeout(50);
  assert.ok(demandes.filter(u => /\/v2\/fr\/cards\?name=pikachu/i.test(u)).length > n, "réponse partielle redemandée (pas gardée)");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("recherche du scanner pendant une panne partielle : un numéro parasite ne fait pas tout échouer ; panne totale → cause notée, pas d'erreur", async () => {
  const etat = { panne: true, fr: true };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: panneRecherche(etat) });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  // Base française en panne, anglaise qui répond : « 001/4 » (Pikachu) et un numéro parasite « 999/4 »
  const r = await page.evaluate(() => findCards({ nums: [{ num: "001", total: 4, raw: "001/4" }, { num: "999", total: 4, raw: "999/4" }], nameText: "Pikachu" })
    .then(l => ({ ids: l.map(c => c.id), panne: !!l.panne }), e => ({ erreur: String(e && e.message || e) })));
  assert.equal(r.erreur, undefined, `aucune erreur levée (${r.erreur})`);
  assert.ok(r.ids.includes("sv01-001"), `Pikachu trouvé malgré le numéro parasite : ${JSON.stringify(r)}`);
  // Tout en panne : liste vide qui porte la cause (l'écran la dira), sans lever
  etat.fr = false;
  const v = await page.evaluate(() => findCards({ nums: [{ num: "002", total: 4, raw: "002/4" }], nameText: "" })
    .then(l => ({ n: l.length, cause: l.panne ? CardfolioCore.causeRecherche(l.panne, true) : null }), e => ({ erreur: String(e && e.message || e) })));
  assert.deepEqual(v, { n: 0, cause: "le service des cartes ne répond pas pour le moment" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Explorer SANS RÉSEAU : « pas de connexion », pas « Aucun Pokémon… Vérifie l'orthographe » ; au retour du réseau, la vraie réponse", async () => {
  let coupe = true;
  const page = await openApp(env.browser, env.url, { hash: "explorer", prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/cards\?/, route => coupe ? route.abort() : route.fallback());
  } });
  await page.locator("#exPokeQ").waitFor();
  await page.context().setOffline(true);
  await page.locator("#exPokeQ").fill("Zzzorglub");
  await page.locator("#exPoke button").click();
  const msg = page.locator("#exPoke .msg");
  await msg.filter({ hasText: /Recherche impossible/ }).waitFor();
  assert.match(await msg.innerText(), /pas de connexion internet/);
  assert.doesNotMatch(await msg.innerText(), /orthographe/);
  coupe = false;
  await page.context().setOffline(false);
  await page.locator("#exPoke button").click();
  await msg.filter({ hasText: /Aucun Pokémon trouvé pour « Zzzorglub »/ }).waitFor();
  assert.deepEqual(page.errors.filter(e => !/Failed to fetch|ERR_INTERNET/i.test(e)), []);
  await page.context().close();
});

test("accueil : une langue coupée par le réseau, l'autre vide → « le réseau ne répond pas », pas « le service »", async () => {
  const page = await openApp(env.browser, env.url, { prepare: async ctx => {
    await ctx.route(/\/v2\/fr\/cards\?/, route => route.abort());   // coupure réseau (sans statut)
    await ctx.route(/\/v2\/en\/cards\?/, route => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").fill("dracaufeu");
  await page.locator("#homeCardsT", { hasText: "le réseau ne répond pas" }).waitFor();
  assert.doesNotMatch(await page.locator("#homeCardsT").innerText(), /service/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
