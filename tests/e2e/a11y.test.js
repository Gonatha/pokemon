// Garde-fous d'accessibilité (sans dépendance) : noms accessibles, textes alternatifs, cibles tactiles.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Éléments interactifs visibles sans nom accessible (ce qu'un lecteur d'écran annoncerait « bouton »
// sans plus), et images sans attribut alt. Heuristique DOM : aria-label, aria-labelledby, label,
// title, texte visible, alt d'une image enfant.
function defauts(page){
  return page.evaluate(() => {
    const t = s => (s || "").replace(/\s+/g, " ").trim();
    // Texte annoncé : on ignore ce qui est aria-hidden ou invisible (ex. une infobulle décorative)
    const texte = el => [...el.childNodes].map(n => n.nodeType === 3 ? n.textContent
      : n.nodeType !== 1 || n.getAttribute("aria-hidden") === "true" || !n.checkVisibility() ? ""
      : n.tagName === "IMG" ? (n.getAttribute("alt") || "") : (n.getAttribute("aria-label") || texte(n))).join(" ");
    const nom = el => t(el.getAttribute("aria-label"))
      || t((el.getAttribute("aria-labelledby") || "").split(/\s+/).map(i => document.getElementById(i)?.textContent).join(" "))
      || t(el.labels && [...el.labels].map(l => l.textContent).join(" "))
      || t(el.getAttribute("title")) || t(texte(el))
      || (el.type === "submit" || el.type === "button" ? t(el.value) : "");
    // checkVisibility : faux aussi pour le contenu d'un <details> replié
    const vu = el => el.checkVisibility({ visibilityProperty: true });
    const court = el => el.outerHTML.slice(0, 90);
    const sansNom = [...document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')]
      .filter(el => vu(el) && !nom(el)).map(court);
    const sansAlt = [...document.querySelectorAll("img")].filter(el => vu(el) && !el.hasAttribute("alt")).map(court);
    return { sansNom, sansAlt };
  });
}
// La zone réellement cliquable (pseudo-éléments compris) couvre au moins 44 × 44 px autour du centre
function cibleOk(page, sel){
  return page.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.checkVisibility()).map(el => {
    el.scrollIntoView({ block: "center", inline: "center" });   // hors de l'écran, elementFromPoint renvoie null
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const pts = [[-21, 0], [21, 0], [0, -21], [0, 21]];
    return pts.every(([dx, dy]) => el.contains(document.elementFromPoint(cx + dx, cy + dy)));
  }), sel);
}

test("accessibilité : accueil du premier lancement (aucune carte)", async () => {
  const page = await openApp(env.browser, env.url, {});
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".start").waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] });
  await page.close();
});

test("accessibilité : chaque bouton, lien et champ a un nom ; chaque image un alt", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  const pages = [
    ["extension", async () => page.locator('.card[data-id="sv01-001"]').waitFor()],
    ["fiche carte", async () => { await page.locator('[data-open="sv01-001"]').first().click(); await page.locator("#dlg .price-main").waitFor(); }],
    ["échanges", async () => { await page.locator("#dlg .close").click(); await page.evaluate(() => { location.hash = "echanges"; }); await page.locator("h1", { hasText: "Mes cartes à échanger" }).waitFor(); }],
    ["scanner", async () => { await page.locator("#scanBtn").click(); await page.locator("#scanQ").waitFor(); }],
  ];
  for(const [nomPage, aller] of pages){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] }, nomPage);
  }
  await page.close();
});

test("accessibilité : scan d'une page de classeur (formats, relecture en grille, détail d'une case) sur mobile", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.binders": { b1: { id: "b1", name: "Test", cols: 3, rows: 3, sheets: 1, created: 1, updated: 1, slots: [] } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotFoundError" }));
    const c = (id, name, n, sure) => ({ id, name, localId: n, setId: id.split("-")[0], image: null, score: 90, vis: .8, sure });
    window.MultiScan.analyze = async () => ({ cells: [
      { r: 0, c: 0, cands: [c("sv01-001", "Pikachu", "001", true)] }, { r: 0, c: 1, cands: [c("sv01-003", "Carapuce", "003", false), c("sv02-001", "Évoli", "001")] },
      { r: 0, c: 2, cands: [] }, { r: 1, c: 0, blank: true, cands: [] }, { r: 1, c: 1, cands: [c("sv01-002", "Salamèche", "002", true)] },
      { r: 1, c: 2, cands: [] }, { r: 2, c: 0, cands: [] }, { r: 2, c: 1, cands: [] }, { r: 2, c: 2, cands: [] }] });
  });
  const ecrans = [
    ["page de classeur : choix du format", async () => { await page.locator("#scanBtn").click(); await page.locator("#scanPage").click(); await page.locator(".ms-fmt").waitFor(); }],
    ["relecture en grille", async () => { await page.locator("#msFile").setInputFiles(require("node:path").resolve(__dirname, "../../icons/icon-192.png")); await page.locator(".ms-grid").waitFor(); }],
    ["détail d'une case", async () => { await page.locator('[data-ms-cell="1"]').click(); await page.locator("#msQ").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] }, nomEcran);
  }
  assert.ok((await cibleOk(page, ".ms-tile, .ms-fmt label, #msAdd")).every(Boolean), "cibles tactiles de 44 px");
  await page.close();
});

test("accessibilité : accueil Collection, menu « Plus » et résumé des classeurs sur mobile", async () => {
  const b = { id: "b1", name: "Test", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, slots: ["sv01-001", null, null, null] };
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true, "sv01-004": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const ecrans = [
    ["accueil Collection, séries dépliées", async () => {
      await page.locator("#allSets .hserie").first().waitFor();
      await page.locator("#allSets summary").first().click(); await page.locator("#allSets .setlink").first().waitFor(); }],
    ["menu « Plus »", async () => { await page.click("#moreBtn"); await page.locator("#calBtn").waitFor(); }],
    ["classeurs avec résumé", async () => {
      await page.keyboard.press("Escape"); await page.evaluate(() => { location.hash = "classeurs"; });
      await page.locator(".bs [data-act=shelve]").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] }, nomEcran);
  }
  assert.deepEqual(await cibleOk(page, "#binderBtn, #moreBtn, .bs [data-act=shelve]"), [true, true, true], "cibles tactiles de 44 px");
  await page.close();
});

test("accessibilité : classeurs (liste, création en 3 étapes, lecture, édition) sur mobile", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true, "sv01-004": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const ecrans = [
    ["liste vide", () => page.locator(".bl-empty [data-act=new]").waitFor()],
    ["étape 1 : format", async () => { await page.locator(".bl-empty [data-act=new]").click(); await page.locator('.bw-cell[data-c="1"][data-r="1"]').waitFor(); }],
    ["étape 2 : contenu", async () => {
      await page.locator('#bwFoot [data-go="2"]').click(); await page.locator('[data-kind="set"]').click();
      await page.locator('.bw-set[data-set="sv01"]').click(); await page.locator('.bw-mode[data-mode="complete"]').waitFor(); }],
    ["étape 3 : couverture", async () => { await page.locator('#bwFoot [data-go="3"]').click(); await page.locator("#bwName").waitFor(); }],
    ["classeur", async () => { await page.locator("#bwFoot [data-act=create]").click(); await page.locator('.bd-bar [data-act="pages"]').waitFor(); }],
    ["classeur en édition", async () => {
      await page.locator('.bd-bar [data-act="edit"]').click(); await page.locator('.bd-bar [data-act="done"]').waitFor();
      // Libellé court visible sous chaque icône (« Trier »…), sans changer le nom lu ni déborder de l'écran
      const courts = await page.locator(".bd-bar button[data-short]").evaluateAll(l => l.map(b =>
        [b.dataset.short, getComputedStyle(b, "::after").content, b.textContent.replace(/\s+/g, " ").trim()]));
      assert.deepEqual(courts.map(c => c[0]), ["Ajouter", "Remplir", "Trier", "Pages", "Annuler"]);
      for(const [court, contenu, nom] of courts){
        assert.ok(contenu.includes(court), `libellé « ${court} » affiché (${contenu})`);
        assert.ok(nom.length > court.length || nom === court, `nom complet conservé : ${nom}`);
      }
      assert.equal(await page.locator('.bd-bar [data-act="fill"]').ariaSnapshot(), '- button "Remplir automatiquement"', "le libellé court n'entre pas dans le nom");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "pas de défilement horizontal");
    }],
    ["déplacement au toucher en cours", async () => {
      await page.locator(".bd-pocket[data-id]").first().click(); await page.locator("[data-act=sel-place]").click();
      await page.locator(".bd-selbar.placing").waitFor(); }],
    ["déplacement annulé", async () => { await page.locator("[data-act=sel-place-cancel]").click(); await page.locator("[data-act=sel-clear]").click(); }],
    ["bac « Mis de côté » garni", async () => {
      await page.locator(".bd-pocket[data-id]").first().click(); await page.locator("[data-act=sel-tray]").click(); await page.locator(".bd-tcard").waitFor(); }],
    ["« Terminé » avec des cartes de côté", async () => { await page.locator('.bd-bar [data-act="done"]').click(); await page.locator("[data-td=place]").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] }, nomEcran);
  }
  // La barre du classeur n'affiche que des icônes sur mobile : leur nom reste celui du libellé
  const noms = await page.locator(".bd-bar button").evaluateAll(l => l.map(b => b.textContent.replace(/\s+/g, " ").trim()));
  assert.ok(noms.includes("Remplir automatiquement") && noms.includes("Réorganiser"), noms.join(" | "));
  await page.close();
});

// Contraste réel (WCAG) d'un texte sur son fond, tels que le navigateur les calcule (color-mix résolu)
function contrastes(page, sel){
  return page.evaluate(sel => {
    const rgb = s => { const n = s.match(/[\d.]+/g).map(Number); return s.startsWith("color(") ? n.slice(0, 3).map(v => v * 255) : n.slice(0, 3); };
    const lum = c => c.map(v => v / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
    return [...document.querySelectorAll(sel)].filter(e => e.checkVisibility()).map(e => {
      const cs = getComputedStyle(e), [p, q] = [lum(rgb(cs.color)), lum(rgb(cs.backgroundColor))].sort((a, b) => b - a);
      return { texte: e.textContent.trim(), r: Math.round((p + 0.05) / (q + 0.05) * 100) / 100 };
    });
  }, sel);
}

test("accessibilité : étoile « prioritaire » des cartes manquantes, zone tactile de 44 px (mobile)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("button.star").first().waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [] }, "écran « ce qu'il me manque »");
  const etoiles = await cibleOk(page, "button.star");
  assert.ok(etoiles.length >= 1);
  assert.deepEqual(etoiles, etoiles.map(() => true), "zone tactile des étoiles ≥ 44 px");
  // Toucher juste à côté de l'étoile la coche bien
  await page.locator("button.star").first().scrollIntoViewIfNeeded();
  const b = await page.locator("button.star").first().boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 - 12);
  await page.locator('button.star[aria-pressed="true"]').first().waitFor();
  await page.close();
});

test("accessibilité : pastilles d'état lisibles (≥ 4,5:1), cochées ou non, en clair et en sombre", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 1, c: "", t: 0 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#mC .cpill").first().waitFor();
  await page.waitForFunction(() => document.querySelector("#dlg").getAnimations().every(a => a.playState !== "running"));
  // Mesurer après la fin réelle des transitions de couleur (pas d'attente fixe : fragile en CI chargée)
  const finTransitions = () => page.waitForFunction(() => [...document.querySelectorAll("#mC .cpill span")]
    .every(e => e.getAnimations().every(a => a.playState !== "running")));
  const faibles = [];
  for(const theme of ["light", "dark"]){
    await page.emulateMedia({ colorScheme: theme });
    for(const label of await page.locator("#mC .cpill").all()){
      await label.click();   // coche cette pastille : on mesure les autres non cochées, et elle cochée
      await finTransitions();
      for(const c of await contrastes(page, "#mC .cpill span")) if(c.r < 4.5) faibles.push(`${theme} ${c.texte} ${c.r}`);
    }
  }
  assert.deepEqual([...new Set(faibles)], []);
  await page.close();
});

test("accessibilité : cibles tactiles de 44 px dans la fiche carte (mobile)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  // Attendre la fin de l'animation d'ouverture (mise à l'échelle) avant de viser des points
  await page.waitForFunction(() => document.querySelector("#dlg").getAnimations().every(a => a.playState !== "running"));
  const icones = await cibleOk(page, "#dlg a.ex-ico");
  assert.ok(icones.length >= 1, "icônes « toutes les cartes de… » présentes");
  assert.deepEqual(icones, icones.map(() => true), "zone tactile des icônes ≥ 44 px");
  const h = await page.locator("#dlg label.own").evaluate(e => e.offsetHeight);   // hors transformations
  assert.ok(h >= 44, `« Je possède cette carte » : ${h} px`);
  await page.close();
});
