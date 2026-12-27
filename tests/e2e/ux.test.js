// Défauts trouvés par l'audit UX du 22 décembre 2026 (docs/ux/audit.md) : ils ne doivent pas revenir.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const DOUBLE = { "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 3, c: "NM", t: 1 } } };
const mobile = async o => { const p = await openApp(env.browser, env.url, o); await p.setViewportSize({ width: 390, height: 844 }); return p; };

test("menu « Actions » : il reste ouvert après « Tout décocher », pour montrer « Annuler »", async () => {
  const page = await mobile({ hash: "set-sv02", storage: { "pk.owned": { "sv02-001": true, "sv02-002": true } } });
  await page.locator(".acts summary").click();
  await page.locator("#checkAll").click();
  await page.waitForTimeout(450);   // un 2e toucher sous 400 ms est ignoré
  await page.locator("#checkAll").click();
  assert.deepEqual(await ls(page, "pk.owned"), {});
  assert.equal(await page.locator("#checkAll").isVisible(), true, "« Annuler » se voit");
  await page.waitForTimeout(450);   // « Annuler » apparaît sous le doigt : un double toucher ne l'actionne pas
  await page.locator("#checkAll").click();
  assert.equal(Object.keys(await ls(page, "pk.owned")).length, 2);
  await page.locator(".sethead h1").click();
  assert.equal(await page.locator("#checkAll").isVisible(), false, "un toucher au dehors ferme le menu");
  await page.close();
});

test("accueil : la recherche trouve aussi les cartes, et ouvre leur fiche dans leur extension", async () => {
  const page = await mobile({});
  await page.waitForFunction(() => pokeNamesList.length > 0);
  await page.locator("#homeQ").fill("dracaufeu");
  const cartes = page.locator("#homeCards [data-carte]");
  await cartes.first().waitFor();
  assert.deepEqual(await cartes.evaluateAll(l => l.map(e => e.dataset.carte)), ["sv01-004"]);
  assert.match(await cartes.first().innerText(), /Dracaufeu[\s\S]*Écarlate et Violet · 004/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "rien ne déborde");
  await cartes.first().click();
  await page.locator("#dlgOwn").waitFor();
  assert.equal(await page.evaluate(() => location.hash), "#set-sv01");
  await page.locator("#dlgOwn").check();
  assert.equal((await ls(page, "pk.ownedMeta"))["sv01-004"].setId, "sv01", "enregistrée avec sa vraie extension");
  await page.locator("#dlg .close").click();
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").fill("zzz");
  await page.waitForTimeout(500);
  assert.equal(await page.locator("#homeCards").isVisible(), false);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("accueil : Précédent après une carte trouvée rend la recherche et la position, sans clavier", async () => {
  const page = await mobile({});
  await page.setViewportSize({ width: 390, height: 560 });   // les résultats sont juste sous le champ : écran court pour défiler
  await page.waitForFunction(() => pokeNamesList.length > 0);
  await page.locator("#homeQ").fill("dracaufeu");
  const cartes = page.locator("#homeCards [data-carte]");
  await cartes.first().waitFor();
  await page.evaluate(() => { document.activeElement.blur(); document.querySelector("#homeCards").scrollIntoView({ block: "center" }); });
  const y = await page.evaluate(() => scrollY);
  assert.ok(y > 100, `page défilée (${y})`);
  await cartes.first().click();
  await page.locator("#dlgOwn").waitFor();
  await page.locator("#dlg .close").click();
  await page.goBack();
  await page.locator("#homeQ").waitFor();
  assert.equal(await page.locator("#homeQ").inputValue(), "dracaufeu", "avant : champ vide, il fallait retaper");
  await cartes.first().waitFor();
  await page.waitForFunction(y => Math.abs(scrollY - y) < 4, y, { timeout: 5000 });
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), "homeQ", "pas de clavier qui surgit");
  assert.equal(await page.evaluate(() => homeScroll), null, "position rendue une seule fois, puis oubliée");
  // Aller ailleurs autrement que par une carte (Classeurs) puis revenir : pareil
  await page.locator("#homeQ").fill("dracaufeu");
  await cartes.first().waitFor();
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.goBack();
  assert.equal(await page.locator("#homeQ").inputValue(), "dracaufeu");
  // Taper avant que les cartes reviennent : l'ancienne position est oubliée (pas de saut sous les doigts)
  await page.locator("#homeQ").fill("pikachu");
  assert.equal(await page.evaluate(() => homeScroll), null);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("accueil : position rendue juste même quand les cartes trouvées naissent au-dessus (ancrage du navigateur)", async () => {
  let lent = false;
  const page = await mobile({ prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, async r => { if(lent) await new Promise(f => setTimeout(f, 900)); return r.fallback(); }) });
  await page.waitForFunction(() => pokeNamesList.length > 0);
  // Une page haute (beaucoup d'extensions chez un vrai collectionneur) : une cale sous l'accueil
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "cale"; d.style.height = "3000px"; document.body.append(d); });
  await page.locator("#homeQ").fill("evol");   // une extension (« Évolutions à Paldea ») ET une carte (« Évoli »)
  await page.locator("#homeCards [data-carte]").first().waitFor();
  assert.ok(await page.locator("#allSets .setlink").count() > 0, "des extensions trouvées aussi");
  await page.evaluate(() => { document.activeElement.blur(); scrollTo({ top: document.querySelector("#cale").offsetTop + 200 }); });
  const y = await page.evaluate(() => scrollY);
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  lent = true;   // au retour, les cartes arrivent après le placement : elles naissent au-dessus de la vue
  await page.goBack();
  await page.locator("#homeCards [data-carte]").first().waitFor();
  await page.waitForTimeout(300);
  const fin = await page.evaluate(() => scrollY);
  assert.ok(Math.abs(fin - y) < 4, `position rendue ${fin}, attendue ${y} (avant : décalée de la hauteur des cartes)`);
  await page.close();
});

test("accueil : « d'Alola » trouve aussi les cartes écrites « d’Alola » (et l'inverse) : TCGdex mélange les apostrophes", async () => {
  // Comme l'API réelle : le texte est comparé tel quel, et chaque extension a choisi son apostrophe
  const cartes = { "'": { id: "sv01-001", localId: "001", name: "Raichu d'Alola" }, "\u2019": { id: "sv02-001", localId: "001", name: "Goupix d\u2019Alola" } };
  const vus = [];
  const page = await mobile({ prepare: ctx => ctx.route(/\/v2\/fr\/cards\?name=/, r => {
    const q = new URL(r.request().url()).searchParams.get("name"); vus.push(q);
    if(!/alola/i.test(q)) return r.fallback();
    return r.fulfill({ json: Object.entries(cartes).filter(([a]) => q.includes(a)).map(([, c]) => c) });
  }) });
  await page.waitForFunction(() => pokeNamesList.length > 0);
  for(const tape of ["d'Alola", "d\u2019Alola"]){
    await page.locator("#homeQ").fill(tape);
    await page.locator('#homeCards [data-carte="sv02-001"]').waitFor();
    assert.deepEqual((await page.locator("#homeCards [data-carte]").evaluateAll(l => l.map(e => e.dataset.carte))).sort(), ["sv01-001", "sv02-001"],
      `« ${tape} » : les deux cartes (avant : seulement celle écrite pareil)`);
  }
  assert.ok(vus.includes("d'Alola") && vus.includes("d\u2019Alola"), "les deux formes demandées");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("accueil : une variante injoignable n'efface pas les cartes trouvées par l'autre", async () => {
  const page = await mobile({ prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?name=/, r => {
    const q = new URL(r.request().url()).searchParams.get("name");
    if(!/alola/i.test(q)) return r.fallback();
    if(q.includes("\u2019")) return r.abort();   // la forme « ’ » ne passe pas
    return r.fulfill({ json: [{ id: "sv01-001", localId: "001", name: "Raichu d'Alola" }] });
  }) });
  await page.waitForFunction(() => pokeNamesList.length > 0);
  await page.locator("#homeQ").fill("d'Alola");
  await page.locator('#homeCards [data-carte="sv01-001"]').waitFor();
  assert.doesNotMatch(await page.locator("#homeCardsT").innerText(), /connexion/, "pas de faux « il faut une connexion »");
  await page.close();
});

test("ordinateur : les cartes trouvées par la recherche se voient sans défiler", async () => {
  const page = await openApp(env.browser, env.url, { storage: DOUBLE });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.locator("#homeQ").click();
  await page.locator("#homeQ").pressSequentially("pikachu");
  await page.locator("#homeCards [data-carte]").first().waitFor();
  const [haut, bas, champ] = await page.evaluate(() => { const c = document.querySelector("#homeCards [data-carte]").getBoundingClientRect(); return [c.top, c.bottom, document.querySelector("#homeQ").getBoundingClientRect().top]; });
  assert.ok(champ >= 60 && haut > champ && bas <= 600, `champ ${champ}, carte ${haut}–${bas}`);
  await page.close();
});

test("carte trouvée : changer de page pendant le chargement, ou une panne, n'ouvre jamais de fiche surprise", async () => {
  let lacher, panne = false, demandes = 0; const retenue = new Promise(r => { lacher = r; });
  const page = await mobile({ prepare: ctx => ctx.route(/\/v2\/\w+\/sets\/sv01/, async route => { demandes++; if(panne) return route.abort(); await retenue; return route.fallback(); }) });
  const chercher = async () => { await page.locator("#homeQ").fill("dracaufeu"); await page.locator("#homeCards [data-carte]").first().click(); };
  await chercher();
  await page.locator("#main .loader").waitFor();
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  assert.ok(demandes > 0, "le chargement était bien en cours");
  lacher();
  await page.waitForTimeout(800);
  assert.equal(await page.locator(".bl-head").isVisible(), true, "la page choisie reste affichée");
  assert.equal(await page.locator("#dlg").isVisible(), false);
  // Panne, puis visite ordinaire de la même extension : pas de fiche
  await page.evaluate(() => { Object.keys(localStorage).filter(k => k.startsWith("pk.set.")).forEach(k => localStorage.removeItem(k)); location.hash = ""; });
  panne = true;
  await chercher();
  await page.locator("#main .error").waitFor();
  panne = false;
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").waitFor();
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#dlg").isVisible(), false);
  await page.close();
});

test("recherche de cartes sans connexion : c'est dit, sans faire croire qu'elles n'existent pas", async () => {
  const page = await mobile({ prepare: ctx => ctx.route(/\/v2\/\w+\/cards\?/, r => r.abort()) });
  await page.locator("#homeQ").fill("dracaufeu");
  await page.locator("#homeCardsT", { hasText: "il faut une connexion" }).waitFor();
  await page.close();
});

test("un choix sélectionné est bleu (--sel), jamais de la couleur de l'action ni du vert « je l'ai »", async () => {
  const page = await mobile({ hash: "set-sv01", storage: DOUBLE });
  const couleur = sel => page.locator(sel).first().evaluate(e => getComputedStyle(e).color);
  const jeton = nom => page.evaluate(n => { const i = document.createElement("i"); i.style.color = `var(${n})`; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; }, nom);
  const choix = await jeton("--sel");
  assert.notEqual(choix, await jeton("--accent"));
  assert.notEqual(choix, await jeton("--ok"));
  assert.equal(await couleur('.seg [aria-pressed="true"]'), choix);
  assert.equal(await couleur("#kOwned"), await jeton("--ok"), "le vert reste à ce qu'on possède");
  await page.evaluate(() => { location.hash = "calendrier"; });
  await page.locator(".cal-seg").waitFor();
  assert.equal(await couleur('.cal-seg [aria-pressed="true"]'), choix);
  await page.close();
});

test("une recherche sans résultat ne félicite pas à tort, et ne suit pas dans l'extension suivante", async () => {
  const page = await mobile({ hash: "set-sv01", storage: DOUBLE });
  await page.locator('[data-f="missing"]').click();
  await page.locator("#q").fill("zzz");
  const vide = await page.locator("#grid .empty").textContent();
  assert.match(vide, /Aucune carte ne correspond à « zzz » avec ce filtre/);
  assert.doesNotMatch(vide, /Bravo/);
  await page.locator("#clearQ").click();
  assert.equal(await page.locator("#grid .card").count(), 2);
  await page.locator("#q").fill("zzz");
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator('.card[data-id="sv02-001"]').waitFor();
  assert.equal(await page.locator("#q").inputValue(), "");
  await page.close();
});

test("mes doubles : la valeur suit l'arrivée des prix au lieu de rester à 0,00 €", async () => {
  // L'API ne répond pour les prix qu'une fois l'écran affiché
  let ouvrir; const porte = new Promise(r => { ouvrir = r; });
  const { tcgdex } = require("./fixtures");
  const page = await mobile({ hash: "echanges", storage: DOUBLE, prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/cards/*", async route => {
    await porte; return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(tcgdex(route.request().url())) }); }) });
  await page.locator("#tradeVal").waitFor();
  assert.equal(await page.locator("#tradeVal").textContent(), "—");
  assert.equal(await page.locator("#tradeValTxt").textContent(), "valeur · 0/1 prix");
  ouvrir();
  await page.waitForFunction(() => /^5,00/.test(document.querySelector("#tradeVal").textContent));
  assert.equal(await page.locator("#tradeValTxt").textContent(), "valeur estimée");
  await page.close();
});

test("téléphone : badges compacts, barre du bas sans chevauchement, un seul onglet courant", async () => {
  const page = await mobile({ hash: "set-sv01", storage: DOUBLE });
  await page.locator(".card .tags").first().waitFor();
  const hauteurs = await page.locator(".card .tag").evaluateAll(l => l.map(e => e.offsetHeight));
  assert.ok(hauteurs.length >= 3 && Math.max(...hauteurs) <= 24, `badges : ${hauteurs}`);
  const bords = await page.evaluate(() => [...document.querySelectorAll(".sections > .btn, #moreBtn")].map(e => e.getBoundingClientRect()).map(r => [r.left, r.right]));
  bords.slice(1).forEach(([g], i) => assert.ok(g >= bords[i][1] - .5, `boutons ${i + 1} et ${i + 2} se chevauchent`));
  const courant = () => page.locator(".sections [aria-current=page]").evaluateAll(l => l.map(e => e.textContent.trim()));
  assert.deepEqual(await courant(), ["Collection"]);
  for(const [hash, nom] of [["classeurs", /^Classeurs/], ["echanges", /^Échanges/], ["calendrier", /^Collection/], ["explorer", /^Collection/], ["pokemon-25", /^Collection/], ["", /^Collection/]]){
    await page.evaluate(h => { location.hash = h; }, hash);
    await page.waitForTimeout(50);
    const c = await courant(); assert.equal(c.length, 1, hash); assert.match(c[0], nom);
    // Et il se voit : lui seul a un fond (Scanner mis à part)
    const colores = await page.evaluate(() => [...document.querySelectorAll(".sections > .btn:not(.primary), #moreBtn")]
      .filter(e => getComputedStyle(e).backgroundColor !== "rgba(0, 0, 0, 0)").map(e => e.textContent.trim()));
    assert.deepEqual(colores, c, `onglet coloré sur #${hash}`);
  }
  await page.close();
});

test("fiche sur téléphone : le prix se voit sans défiler, et la croix reste à portée", async () => {
  const page = await mobile({ hash: "set-sv01", storage: DOUBLE });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  const bas = await page.evaluate(() => [document.querySelector("#dlg .price-main b").getBoundingClientRect().bottom, document.querySelector("#dlg").getBoundingClientRect().bottom]);
  assert.ok(bas[0] <= bas[1], `prix à ${bas[0]} px, bas de la fiche à ${bas[1]} px`);
  await page.evaluate(() => { document.querySelector("#dlg").scrollTop = 1e4; });
  const libre = await page.evaluate(() => { const r = document.querySelector("#dlg .close").getBoundingClientRect(); return document.elementFromPoint(r.left + 22, r.top + 22)?.className; });
  assert.equal(libre, "close", "la croix est visible et touchable en bas de la fiche");
  await page.close();
});
