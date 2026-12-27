// Recette de la revue du 27 décembre 2026 (fiches PK-01 à PK-08), sur ses jeux de données : 151 avec 165 cartes
// principales et 42 secrètes, Pikachu 025 et 173, Élektek 125, et Raichu Expedition 25/165. Prix figés.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const n3 = n => String(n).padStart(3, "0");
const SETS = {
  "sv03.5": { id: "sv03.5", name: "151", serie: { id: "sv", name: "Écarlate et Violet" }, cardCount: { official: 165, total: 207 },
    cards: Array.from({ length: 207 }, (_, i) => ({ id: `sv03.5-${n3(i + 1)}`, localId: n3(i + 1), name: { 25: "Pikachu", 173: "Pikachu", 125: "Élektek" }[i + 1] || `Carte ${i + 1}` })) },
  ecard1: { id: "ecard1", name: "Expedition", serie: { id: "sv", name: "Écarlate et Violet" }, cardCount: { official: 165, total: 165 },
    cards: [["25", "Raichu"], ["26", "Rapasdepic"]].map(([n, name]) => ({ id: `ecard1-${n}`, localId: n, name })) },
};
const toutes = Object.values(SETS).flatMap(s => s.cards.map(c => ({ ...c, set: s })));
const PRIX = id => id === "sv03.5-173" ? 60.18 : id === "sv03.5-025" ? 0.22 : 1;
function api(url){
  const u = new URL(url), p = decodeURIComponent(u.pathname).replace(/^\/v2\/\w+/, "");
  if(p === "/series") return [{ id: "sv", name: "Écarlate et Violet" }];
  if(p === "/series/sv") return { id: "sv", name: "Écarlate et Violet", sets: Object.values(SETS).map(({ id, name, cardCount }) => ({ id, name, cardCount })) };
  if(p.startsWith("/sets/")) return SETS[p.slice(6)] || null;
  if(p.startsWith("/cards/")){
    const c = toutes.find(x => x.id === p.slice(7)); if(!c) return null;
    const v = PRIX(c.id);
    return { ...c, set: { id: c.set.id, name: c.set.name }, pricing: { cardmarket: { updated: "2026-12-01", avg30: v, avg: v, trend: v, low: v } } };
  }
  if(p === "/cards"){
    const [[k, v]] = [...u.searchParams];
    return toutes.filter(c => String(c[k]).toLowerCase().includes(v.toLowerCase())).map(({ set, ...c }) => c);
  }
  return null;
}
// bloque(url) : promesse ou réponse à donner à la place ("panne") — appelé pour chaque requête
async function ouvrir({ largeur = 390, hauteur = 844, bloque = () => null, ...o } = {}){
  const page = await openApp(env.browser, env.url, { ...o, prepare: ctx => ctx.route("https://api.tcgdex.net/**", async r => {
    if(await bloque(r.request().url()) === "panne") return r.fulfill({ status: 503, body: "{}" });
    const d = api(r.request().url());
    return r.fulfill({ status: d ? 200 : 404, contentType: "application/json", body: JSON.stringify(d || {}) });
  }) });
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotFoundError" })); });
  return page;
}
const fin = async page => { assert.deepEqual(page.errors, []); await page.context().close(); };
const visible = (page, sel) => page.locator(sel).first().evaluate(e => {
  const b = e.getBoundingClientRect(); if(b.top < 0 || b.bottom > innerHeight || b.left < 0 || b.right > innerWidth + .5) return false;
  const x = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2); return !!x && (e.contains(x) || x.contains(e));
});

test("PK-01 : 025/165 désigne deux cartes : rien n'est confirmé d'office, le choix est explicite et n'ajoute qu'un exemplaire", async () => {
  const page = await ouvrir();
  await page.locator("#allSets .hserie").first().waitFor();
  await page.locator("#scanBtn").click();
  const champ = page.locator("#scanQ"), ok = page.locator("#scanDlg [data-scan-ok]"), opts = page.locator("#scanDlg .scan-opt");
  await champ.fill("025/165"); await champ.press("Enter");
  await opts.first().waitFor();
  assert.equal(await ok.isDisabled(), true, "aucune carte confirmée par défaut");
  assert.equal(await page.locator("#scanDlg input:checked").count(), 0);
  const textes = await opts.allInnerTexts();
  assert.match(textes[0], /Pikachu[\s\S]*151 · n° 025\/165/, "numéro imprimé tel que saisi : en premier");
  assert.match(textes[1], /Raichu[\s\S]*Expedition · n° 25\/165/);
  await opts.first().click();
  assert.equal(await ok.innerText(), "Confirmer Pikachu · 151");
  // Corriger la saisie annule la sélection
  await champ.press("End"); await champ.press("Backspace");
  await page.waitForFunction(() => !document.querySelector("#scanDlg .scan-opt"));
  assert.equal(await ok.count(), 0);
  await champ.fill("025/165"); await champ.press("Enter");
  await opts.first().click();
  await ok.dblclick();
  await page.locator("#toast", { hasText: "Pikachu ajoutée" }).waitFor();
  assert.deepEqual(await ls(page, "pk.owned"), { "sv03.5-025": true });
  assert.equal((await ls(page, "pk.items"))?.["sv03.5-025"]?.q ?? 1, 1, "un seul exemplaire");
  // Une seule correspondance : proposée directement
  await champ.fill("173/165"); await champ.press("Enter");
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor();
  assert.equal(await ok.isEnabled(), true);
  // Rien trouvé : la saisie reste, à corriger
  await champ.fill("999/165"); await champ.press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor();
  assert.equal(await champ.inputValue(), "999/165");
  await fin(page);
});

test("PK-01 : une réponse plus ancienne ne remplace jamais la dernière recherche", async () => {
  let lacher; const retenue = new Promise(r => { lacher = r; });
  const page = await ouvrir({ bloque: url => /localId=25\b/.test(url) ? retenue : null });
  await page.locator("#allSets .hserie").first().waitFor();
  await page.locator("#scanBtn").click();
  const champ = page.locator("#scanQ");
  await champ.fill("025/165"); await champ.press("Enter");
  await champ.fill("173/165"); await champ.press("Enter");
  await page.locator("#scanDlg .scan-res .meta", { hasText: "173/165" }).waitFor();
  lacher();
  await page.waitForTimeout(400);
  assert.match(await page.locator("#scanDlg .scan-res .meta").innerText(), /173\/165/);
  assert.equal(await page.locator("#scanDlg .scan-choix").count(), 0);
  await fin(page);
});

test("PK-02 : calcul en cours, puis sous-total connu à compléter, puis budget complet", async () => {
  // Les 110 premières répondent ; les 97 autres attendent, puis échouent, puis répondent au nouvel essai
  let lacher, etat = "attente"; const retenue = new Promise(r => { lacher = r; });
  const page = await ouvrir({ hash: "set-sv03.5", bloque: async url => {
    const m = /\/cards\/sv03\.5-(\d+)$/.exec(url); if(!m || +m[1] <= 110 || etat === "ok") return null;
    await retenue; return "panne";
  } });
  await page.locator("#kMissTxt", { hasText: "110/207" }).waitFor();
  assert.equal(await page.locator("#kMiss").innerText(), "Calcul en cours", "aucun montant provisoire");
  assert.equal(await page.locator("#retryPrices").isVisible(), false);
  lacher();
  await page.locator("#kMissTxt", { hasText: "sous-total connu · 110/207" }).waitFor();
  assert.match(await page.locator("#kMiss").innerText(), /^109,22\s€$/);
  assert.equal(await page.locator("#retryPrices").innerText(), "Réessayer pour les 97 cartes");
  assert.equal(await visible(page, "#retryPrices"), true);
  etat = "ok";
  await page.locator("#retryPrices").click();
  await page.locator("#kMissTxt", { hasText: /^coût des manquantes$/ }).waitFor();
  // 205 cartes à 1 €, Pikachu 0,22 € et 60,18 €
  assert.match(await page.locator("#kMiss").innerText(), /^265,40\s€$/);
  assert.equal(await page.locator("#retryPrices").isVisible(), false);
  await fin(page);
  // Extension complète : 0 €
  const p2 = await ouvrir({ hash: "set-ecard1", storage: { "pk.owned": { "ecard1-25": true, "ecard1-26": true } } });
  await p2.locator("#kMiss").waitFor();
  assert.match(await p2.locator("#kMiss").innerText(), /^0,00\s€$/);
  await fin(p2);
});

test("PK-03 : Précédent, croix et Échap ferment la fiche et rendent la grille ; le retour suivant rend la recherche de l'accueil", async () => {
  const page = await ouvrir();
  await page.locator("#homeQ").fill("151");
  await page.locator('#allSets .setlink[href="#set-sv03.5"]').click();
  await page.locator("#sort").selectOption("name");
  await page.locator('[data-f="missing"]').click();
  await page.locator("#q").fill("025");
  const carte = page.locator('#grid [data-open="sv03.5-025"]');
  const grille = async quoi => {
    await page.waitForFunction(() => !document.querySelector("dialog[open]") && !history.state?.couche);
    assert.equal(await page.locator("#q").inputValue(), "025", quoi);
    assert.equal(await page.locator("#grid .card").count(), 1, quoi);
    assert.equal(await page.locator("#sort").inputValue(), "name", quoi);
    assert.equal(await page.locator('[data-f="missing"]').getAttribute("aria-pressed"), "true", quoi);
    await page.waitForFunction(() => document.activeElement?.dataset.open === "sv03.5-025", null, { timeout: 3000 });
  };
  const longueur = [];
  for(const [nom, fermer] of [["Précédent", () => page.goBack()], ["croix", () => page.locator("#dlg .close").click()], ["Échap", () => page.keyboard.press("Escape")]]){
    await carte.click();
    await page.locator("#dlg .price-main").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.matches("#dlg h2")), true, "le focus va au titre");
    assert.equal(await page.locator("#dlg").getAttribute("aria-label"), "Fiche de Pikachu");
    await fermer();
    await grille(nom);
    longueur.push(await page.evaluate(() => history.length));
  }
  assert.equal(new Set(longueur).size, 1, `l'historique ne grossit pas : ${longueur}`);
  await page.goBack();
  await page.locator("#homeQ").waitFor();
  assert.equal(await page.locator("#homeQ").inputValue(), "151");
  assert.equal(await page.locator("dialog[open]").count(), 0);
  assert.deepEqual(await ls(page, "pk.owned") || {}, {}, "aucune carte cochée au passage");
  await fin(page);
});

test("PK-03 : liste longue, position gardée ; page rechargée fiche ouverte", async () => {
  const page = await ouvrir({ hash: "set-sv03.5" });
  const c = page.locator('.card[data-id="sv03.5-125"]');
  await c.waitFor();
  await c.evaluate(e => e.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(350);
  await c.locator("[data-open]").click();
  await page.locator("#dlg .price-main").waitFor();
  assert.ok(await page.evaluate(() => scrollY) > 1000);
  // Place de la carte À L'ÉCRAN : l'en-tête, hors de vue, peut perdre une ligne à la fin du calcul du budget
  // (la position absolue change alors, le navigateur compense, et rien ne bouge pour l'utilisateur)
  const place = () => c.evaluate(e => e.getBoundingClientRect().top);
  const y = await place();
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  await page.waitForTimeout(150);
  const y2 = await place();
  assert.ok(Math.abs(y2 - y) < 4, `même position : ${y2} au lieu de ${y}`);
  // Rechargée fiche ouverte : l'entrée de la fiche est retirée, un seul Précédent suffit ensuite à quitter la page
  await c.locator("[data-open]").click();
  await page.locator("#dlg .price-main").waitFor();
  await page.reload();
  await c.waitFor();
  await page.waitForFunction(() => !history.state?.couche);
  assert.equal(await page.evaluate(() => location.hash), "#set-sv03.5");
  await fin(page);
});

test("PK-03 : une page demandée aussitôt la fiche fermée s'ouvre bien, et Précédent rend l'extension", async () => {
  const page = await ouvrir({ hash: "set-sv03.5" });
  await page.locator('.card[data-id="sv03.5-001"]').waitFor();
  for(const attente of [null, 0, 5, 20]){
    await page.locator('.card[data-id="sv03.5-001"] [data-open]').click();
    await page.locator("#dlg .price-main").waitFor();
    await page.evaluate(ms => new Promise(ok => {
      const aller = () => { location.hash = "echanges"; ok(); };
      document.querySelector("#dlg").close();
      if(ms === null) aller(); else setTimeout(aller, ms);
    }), attente);
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => location.hash), "#echanges", `demandée après ${attente} ms`);
    await page.goBack();
    await page.locator('.card[data-id="sv03.5-001"]').waitFor();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => location.hash), "#set-sv03.5", "un seul Précédent");
  }
  await fin(page);
});

test("PK-03 : une autre fiche ouverte aussitôt la première fermée reste ouverte, et Précédent la ferme", async () => {
  const page = await ouvrir({ hash: "set-sv03.5" });
  await page.locator('.card[data-id="sv03.5-001"]').waitFor();
  for(const attente of [null, 0, 2, 10]){
    await page.locator('.card[data-id="sv03.5-001"] [data-open]').click();
    await page.locator("#dlg .price-main").waitFor();
    await page.evaluate(ms => new Promise(ok => {
      const rouvrir = () => { openCard("sv03.5-002"); ok(); }, d = document.querySelector("#dlg");
      // L'événement « close » arrive après coup : le retrait de l'entrée est alors en cours
      d.addEventListener("close", () => { if(ms === null) rouvrir(); else setTimeout(rouvrir, ms); }, { once: true });
      d.close();
    }), attente);
    await page.waitForTimeout(400);
    assert.equal(await page.locator("#dlg[open]").getAttribute("data-card", { timeout: 2000 }), "sv03.5-002", `rouverte après ${attente} ms`);
    await page.goBack();
    await page.waitForFunction(() => !document.querySelector("#dlg[open]"));
    assert.equal(await page.evaluate(() => location.hash), "#set-sv03.5", "Précédent ferme la fiche, pas la page");
    await page.waitForTimeout(100);
  }
  await fin(page);
});

test("PK-04 : chaque étape du classeur s'ouvre sur son titre ; format, contenu et nom survivent à un aller-retour", async () => {
  const page = await ouvrir({ hash: "classeurs" });
  const creer = page.locator('[data-act="new"]').first();
  await creer.click();
  const d = page.locator("#bdDlg"), titre = page.locator("#bdDlgTitle");
  const enHaut = async nom => {
    assert.match(await titre.innerText(), nom);
    assert.equal(await d.evaluate(e => e.scrollTop), 0, `${nom} : en haut`);
    assert.equal(await visible(page, "#bdDlgTitle"), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), "bdDlgTitle", "le titre de l'étape est annoncé");
  };
  assert.match(await titre.innerText(), /Format du classeur/);
  // 4 × 5 : exactement 20 cases ; 400, 440 puis 400 places ; 200 sans recto-verso
  await page.locator('.bw-cell[data-c="4"][data-r="5"]').click();
  assert.equal(await page.locator(".bw-cell.on").count(), 20);
  const places = n => page.locator("#bwTotal", { hasText: `${n} emplacements` }).waitFor();
  await places(400); await page.locator('[data-sh="1"]').click(); await places(440); await page.locator('[data-sh="-1"]').click(); await places(400);
  await page.locator(".bw-switch", { hasText: "Recto-verso" }).click(); await places(200);
  await page.locator(".bw-switch", { hasText: "Recto-verso" }).click(); await places(400);
  await page.locator('[data-go="2"]').click(); await enHaut(/Contenu du classeur/);
  await page.locator('.bw-kind[data-kind="set"]').click();
  await page.locator("#bwSetQ").fill("151");
  await page.locator('.bw-set[data-set="sv03.5"]').click();
  // PK-08 : la série principale et le Master Set disent ce qu'ils contiennent
  const mode = m => page.locator(`.bw-mode[data-mode="${m}"]`);
  await mode("complete").waitFor();
  assert.match(await mode("complete").innerText(), /Série principale\s+165 cartes/);
  assert.match(await mode("master").innerText(), /Master Set\s+165 \+ 42 secrètes · 207 cartes/);
  assert.equal(await mode("owned").isDisabled(), true, "aucune carte cochée : expliqué, pas proposé");
  assert.match(await page.locator("#bwSplit").innerText(), /165 cartes sur 9 faces de 20 · classeur de 20 faces, 235 places libres/);
  for(const [m, n] of [["complete", 165], ["master", 207]]){
    await mode(m).click();
    await d.evaluate(e => { e.scrollTop = 9999; });
    await page.locator('[data-go="3"]').click(); await enHaut(/Personnaliser/);
    assert.equal(await visible(page, "#bwName"), true, `nom visible sans geste (${n} cartes)`);
    await page.locator('[data-go="2"]').click(); await enHaut(/Contenu du classeur/);
    assert.equal(await mode(m).getAttribute("aria-checked"), "true");
  }
  assert.match(await page.locator("#bwSplit").innerText(), /207 cartes sur 11 faces de 20 · classeur de 20 faces, 193 places libres/);
  await page.locator('[data-go="3"]').click();
  await page.locator("#bwName").fill("Kanto");
  await page.locator('.sw[data-color="#243549"]').click();
  assert.equal(await page.locator('.sw[data-color="#243549"]').getAttribute("aria-label"), "Bleu nuit");
  await page.locator('[data-step="1"]').click(); await enHaut(/Format du classeur/);
  // 3 × 3 : 27 places manquent, c'est annoncé avant de créer, rien n'est tronqué
  await page.locator('.bw-preset[data-c="3"][data-r="3"]').click();
  await page.locator('[data-go="2"]').click();
  assert.match(await page.locator("#bwSplit").innerText(), /207 cartes sur 23 faces de 9 · .*2 feuilles seront ajoutées/);
  await page.locator('[data-go="3"]').click();
  assert.equal(await page.locator("#bwName").inputValue(), "Kanto");
  assert.equal(await page.locator('.sw[data-color="#243549"]').getAttribute("aria-pressed"), "true");
  await page.keyboard.press("Escape");
  assert.deepEqual(Object.keys(await ls(page, "pk.binders") || {}), [], "rien d'enregistré avant validation");
  assert.equal(await creer.evaluate(e => e === document.activeElement), true, "le focus revient au bouton de création");
  await fin(page);
});

test("PK-05 : une rubrique neuve s'ouvre en haut, onglets visibles ; Précédent rend la position", async () => {
  const owned = {}, ownedMeta = {}, items = {};
  SETS["sv03.5"].cards.slice(0, 40).forEach(c => { owned[c.id] = true; ownedMeta[c.id] = { setId: "sv03.5", set: "151", name: c.name, n: c.localId }; items[c.id] = { q: 2, t: 1 }; });
  const { FakeServer } = require("./fake-server");
  for(const largeur of [390, 320]){
    const page = await ouvrir({ largeur, hauteur: largeur === 320 ? 640 : 844, fake: new FakeServer(), hash: "set-sv03.5", storage: { "pk.owned": owned, "pk.ownedMeta": ownedMeta, "pk.items": items } });
    await page.locator('.card[data-id="sv03.5-100"]').waitFor();
    await page.evaluate(() => scrollTo(0, 900));
    await page.locator("#tradeBtn").click();
    await page.locator(".tabs a").first().waitFor();
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.locator(".tabs a").count(), 4);
    for(let i = 0; i < 4; i++) assert.equal(await visible(page, `.tabs a >> nth=${i}`), true, `onglet ${i + 1} à ${largeur} px`);
    assert.equal(await page.locator('.tabs a[aria-current="page"]').innerText().then(t => /doubles/.test(t)), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    // Retour dans une vue déjà consultée : sa position
    await page.evaluate(() => scrollTo(0, 700)); await page.waitForTimeout(400);
    await page.locator("#binderBtn").click(); await page.locator(".bl-head").waitFor();
    await page.goBack(); await page.locator(".tabs a").first().waitFor();
    await page.waitForFunction(() => Math.abs(scrollY - 700) < 4, null, { timeout: 3000 });
    await fin(page);
  }
});

test("PK-06 : collection vide ou remplie, le champ et Scanner sont visibles sans défiler", async () => {
  const un = { "pk.owned": { "sv03.5-025": true }, "pk.ownedMeta": { "sv03.5-025": { setId: "sv03.5", set: "151", name: "Pikachu", n: "025" } } };
  for(const [largeur, hauteur] of [[320, 640], [390, 844]]) for(const storage of [undefined, un]){
    const page = await ouvrir({ largeur, hauteur, storage });
    await page.locator("#allSets .hserie").first().waitFor();
    const quoi = `${largeur} px, ${storage ? "remplie" : "vide"}`;
    assert.equal(await visible(page, "#homeQ"), true, quoi);
    assert.equal(await visible(page, "#scanBtn"), true, quoi);
    if(!storage){ assert.equal(await visible(page, "#startScan"), true, quoi); assert.equal(await page.locator(".gstats").isVisible(), false, "pas de statistiques à zéro"); }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, quoi);
    // Libellés du bas : aucun ne touche son voisin
    const ecarts = await page.evaluate(() => { const r = [...document.querySelectorAll(".sections > .btn, #moreBtn")].map(b => { const t = [...b.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()), g = document.createRange(); g.selectNodeContents(t); return g.getBoundingClientRect(); }); return r.slice(1).map((x, i) => x.left - r[i].right); });
    assert.ok(ecarts.every(e => e >= 4), `${quoi} : ${ecarts}`);
    await fin(page);
  }
});

test("PK-07 : aucun résultat, saisie rapide et service en panne ne disent pas la même chose", async () => {
  let panne = false;
  const page = await ouvrir({ bloque: url => panne && /\/cards\?/.test(url) ? "panne" : null });
  await page.locator("#allSets .hserie").first().waitFor();
  const q = page.locator("#homeQ"), cartes = page.locator("#homeCards [data-carte]");
  await q.fill("Pikachu");
  await cartes.first().waitFor();
  await q.fill("zzzxxy");
  assert.equal(await cartes.count(), 0, "les cartes de la saisie d'avant partent tout de suite");
  await page.locator("#allSets", { hasText: "Aucune carte ni extension trouvée pour « zzzxxy »." }).waitFor();
  assert.match(await page.locator("#homeSr").textContent(), /Aucune carte ni extension/);
  await page.locator("#homeClear").click();
  assert.equal(await q.inputValue(), "");
  assert.ok(await page.locator("#allSets .hserie").count() > 0, "le catalogue revient");
  assert.equal(await page.evaluate(() => document.activeElement.id), "homeQ");
  // Cartes en panne : la saisie et ce qui est trouvé restent, relance des cartes seules
  panne = true;
  await q.fill("Élektek");
  await page.locator("#homeCards [data-relance]").waitFor();
  assert.doesNotMatch(await page.locator("#allSets").innerText(), /ni extension/, "on ne sait pas : pas « aucun résultat »");
  assert.equal(await q.inputValue(), "Élektek");
  panne = false;
  await page.locator("#homeCards [data-relance]").click();
  await cartes.first().waitFor();
  await fin(page);
});
