// Garde-fous d'accessibilité (sans dépendance) : noms accessibles, textes alternatifs, cibles tactiles.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner, fausseVue } = require("./helpers");
const { tcgdex } = require("./fixtures");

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
    // Ce qui répond à un geste (fenêtre, message, barre de sélection ou d'actions) est entier dans l'écran
    // et rien ne le recouvre — sinon l'utilisateur ne voit pas la réponse (PR #50, #52, #53, #54).
    // LIMITE : on contrôle la fenêtre, pas ce qui défile À L'INTÉRIEUR (ex. son bouton principal, PR #62).
    // Le toast laisse passer les touchers : on le rend touchable le temps de la mesure.
    // Une fenêtre modale ouverte recouvre la page par nature : on ne contrôle alors qu'elle, son contenu et les popovers.
    const modale = [...document.querySelectorAll("dialog:modal")].pop();
    const horsEcran = [...document.querySelectorAll("dialog[open], :popover-open, .bd-selbar, .bd-bar")].filter(vu)
      .filter(el => !modale || modale.contains(el) || el.matches(":popover-open")).filter(el => {
      const pe = el.style.pointerEvents; el.style.pointerEvents = "auto";
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 20);
      const dedans = r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1;
      const haut = document.elementFromPoint(x, y);
      // Seule exception voulue : pendant une sélection, sa barre remplace la barre d'actions du classeur (PR #50)
      const remplacee = el.matches(".bd-bar") && !!haut?.closest(".bd-selbar");
      const libre = !!haut && (el.contains(haut) || remplacee);   // un ancêtre au-dessus = recouvert
      el.style.pointerEvents = pe;
      return !(dedans && libre);
    }).map(court);
    return { sansNom, sansAlt, horsEcran };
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

test("accessibilité : dialogue « Ranger … dans un classeur » (mobile)", async () => {
  const b = { id: "b1", name: "Mon classeur", cols: 2, rows: 2, sheets: 1, duplex: true, created: 1, updated: 1,
    slots: ["sv01-001", null, null, null, null, null, null, null] };
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#gShelf").click();
  await page.locator(".bd-shelve").waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] });
  await page.close();
});

test("accessibilité : dans la barre de navigation, la tabulation suit l'ordre affiché (mobile et ordinateur)", async () => {
  for(const [largeur, hauteur] of [[390, 844], [1280, 800]]){
    const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true } } });
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.locator("#scanBtn").waitFor();
    // Ordre affiché : de gauche à droite (la barre est sur une ligne)
    const affiche = await page.evaluate(() => [...document.querySelectorAll(".sections > .btn, #moreBtn")]
      .filter(e => e.checkVisibility()).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map(e => e.id || "collection"));
    // Ordre de tabulation, en partant du premier bouton de la barre
    const tab = [];
    await page.focus(".sections > .btn");
    for(let i = 0; i < affiche.length; i++){
      tab.push(await page.evaluate(() => document.activeElement.id || "collection"));
      await page.keyboard.press("Tab");
    }
    assert.deepEqual(tab, affiche, `${largeur} px`);
    await page.close();
  }
});

test("accessibilité : accueil du premier lancement (aucune carte)", async () => {
  const page = await openApp(env.browser, env.url, {});
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".start").waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] });
  await page.close();
});

test("accessibilité : recherche sans résultat, puis choix entre deux cartes de même numéro au scanner (mobile)", async () => {
  // Deux extensions de même total : « 001/040 » désigne alors une carte de chacune
  const page = await openApp(env.browser, env.url, { prepare: ctx => ctx.route("https://api.tcgdex.net/**", r => {
    const d = tcgdex(r.request().url()), meme = s => { if(s?.cardCount) s.cardCount = { official: 40, total: 40 }; };
    if(d){ meme(d); (d.sets || []).forEach(meme); }
    return r.fulfill({ status: d ? 200 : 404, contentType: "application/json", body: JSON.stringify(d || {}) });
  }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").fill("zzzxxy");
  await page.locator("#shelves", { hasText: "Aucun résultat" }).waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, "recherche sans résultat");
  assert.ok((await cibleOk(page, "#homeClear")).every(Boolean), "« Effacer » : 44 px");
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotFoundError" })); });
  await page.locator("#scanBtn").click();
  await page.locator("#scanQ").fill("001/040"); await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-opt").nth(1).waitFor();
  const attendu = { sansNom: [], sansAlt: [], horsEcran: [] };
  assert.deepEqual(await defauts(page), attendu, "aucune carte choisie");
  await page.locator("#scanDlg .scan-opt").first().click();
  assert.deepEqual(await defauts(page), attendu, "une carte choisie");
  const cibles = await cibleOk(page, "#scanDlg .scan-opt, #scanDlg [data-scan-ok]");
  assert.equal(cibles.length, 3);
  assert.ok(cibles.every(Boolean), "choix et confirmation : 44 px");
  await page.close();
});

test("accessibilité : chaque bouton, lien et champ a un nom ; chaque image un alt", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  const pages = [
    ["extension", async () => page.locator('.card[data-id="sv01-001"]').waitFor()],
    ["extension, menu « Actions » ouvert", async () => {
      await page.locator(".acts summary").click(); await page.locator("#checkAll").waitFor();
      const r = await page.locator(".acts-pop").evaluate(e => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; });
      assert.ok(r, "menu entier à l'écran");
      await page.keyboard.press("Escape"); assert.equal(await page.locator("#checkAll").isVisible(), false, "Échap le ferme"); }],
    ["fiche carte", async () => { await page.locator('[data-open="sv01-001"]').first().click(); await page.locator("#dlg .price-main").waitFor(); }],
    ["fiche carte, marquée prioritaire (message affiché)", async () => {
      await page.locator("#dlgPrio").click(); await page.locator('#dlgPrio[aria-pressed="true"]').waitFor(); await page.locator("#toast").waitFor(); }],
    ["échanges", async () => { await page.locator("#dlg .close").click(); await page.evaluate(() => { location.hash = "echanges"; }); await page.locator("h1", { hasText: "Mes cartes à échanger" }).waitFor(); }],
    ["scanner", async () => { await page.locator("#scanBtn").click(); await page.locator("#scanQ").waitFor(); }],
  ];
  for(const [nomPage, aller] of pages){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomPage);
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
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
  }
  assert.ok((await cibleOk(page, ".ms-tile, #msAdd, .ms-detail .ms-ok, #msAll, .ms-detail [data-ms-skip], .ms-detail .scan-alts button, [data-ms-shoot], [data-ms-fmt]")).every(Boolean), "cibles tactiles de 44 px");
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
    ["accueil : un Pokémon tapé dans la recherche", async () => {
      await page.locator("#homeQ").click(); await page.locator("#homeQ").pressSequentially("drac");
      await page.locator("#homePoke a").first().waitFor(); }],
    ["accueil : cartes trouvées", async () => {
      await page.locator("#homeCards [data-carte]").first().waitFor(); await page.locator("#homeCards").scrollIntoViewIfNeeded(); }],
    ["menu « Plus »", async () => { await page.click("#moreBtn"); await page.locator("#exportBtn").waitFor(); }],
    ["classeurs avec résumé", async () => {
      await page.keyboard.press("Escape"); await page.evaluate(() => { location.hash = "classeurs"; });
      await page.locator(".bs [data-act=shelve]").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
  }
  assert.deepEqual(await cibleOk(page, "#binderBtn, #moreBtn, .bs [data-act=shelve]"), [true, true, true], "cibles tactiles de 44 px");
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").fill("drac");
  await page.locator("#homePoke a").first().waitFor();
  assert.ok((await cibleOk(page, "#homePoke a")).every(Boolean), "propositions de Pokémon : 44 px");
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
    // Comme un doigt : on touche une carte visible en haut de page, sans rien faire défiler ensuite
    // (un clic Playwright sur une action l'amène d'abord à l'écran, et masquerait le défaut de la PR #50)
    ["carte touchée, vue sans défiler", async () => {
      await page.evaluate(() => scrollTo(0, 0)); await page.locator(".bd-pocket[data-id]").first().click();
      await page.locator(".bd-selbar").waitFor(); }],
    ["déplacement au toucher en cours", async () => {
      await page.locator("[data-act=sel-place]").click();
      await page.locator(".bd-selbar.placing").waitFor(); }],
    ["déplacement annulé", async () => { await page.locator("[data-act=sel-place-cancel]").click(); await page.locator("[data-act=sel-clear]").click(); }],
    ["bac « Mis de côté » garni", async () => {
      await page.locator(".bd-pocket[data-id]").first().click(); await page.locator("[data-act=sel-tray]").click(); await page.locator(".bd-tcard").waitFor(); }],
    ["« Terminé » avec des cartes de côté", async () => { await page.locator('.bd-bar [data-act="done"]').click(); await page.locator("[data-td=place]").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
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
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, "écran « ce qu'il me manque »");
  const etoiles = await cibleOk(page, "button.star");
  assert.ok(etoiles.length >= 1);
  assert.deepEqual(etoiles, etoiles.map(() => true), "zone tactile des étoiles ≥ 44 px");
  // Toucher juste à côté de l'étoile la coche bien
  await page.locator("button.star").first().scrollIntoViewIfNeeded();
  const b = await page.locator("button.star").first().boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 - 12);
  await page.locator('button.star[aria-pressed="true"]').first().waitFor();
  // Vue « Mes priorités » (filtre + coût estimé), atteinte comme un doigt depuis le haut
  await page.locator("#prioOnly").waitFor();
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator("#prioOnly").click();
  await page.locator("#prioTotal").waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, "vue « Mes priorités »");
  assert.deepEqual(await cibleOk(page, "#prioOnly"), [true], "filtre de 44 px");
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
  const hp = await page.locator("#dlgPrio").evaluate(e => e.offsetHeight);
  assert.ok(hp >= 44, `« Je la cherche en priorité » : ${hp} px`);
  await page.close();
});

test("accessibilité : aperçu d'un classeur reçu par lien (mobile)", async () => {
  const B = require("../../js/binder.js");
  const b = B.normalize({ id: "b1", name: "Reçu", cols: 3, rows: 3, sheets: 1, slots: ["sv01-001", "sv01-004"] });
  const code = "j" + B.toB64u(new TextEncoder().encode(JSON.stringify(B.shareData(b, id => id === "sv01-001"))));
  const page = await openApp(env.browser, env.url, { hash: "voir-" + code });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#bdSharedTitle").waitFor();
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, "aperçu");
  assert.deepEqual(await cibleOk(page, ".bd-shared-act .btn"), [true, true], "cibles de 44 px");
  await page.locator("#bdSharedView .bd-page").waitFor();
  assert.deepEqual(await cibleOk(page, ".bd-shared-nav .btn"), [true, true], "flèches de 44 px");
  await page.evaluate(() => scrollTo(0, 0));
  assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, "classeur reçu, feuilleté");
  await page.close();
});

test("accessibilité : composeur d'échange et propositions (mobile)", async () => {
  const { FakeServer } = require("./fake-server");
  const A = "aaaaaaaa-0000-0000-0000-000000000001", Bo = "bbbbbbbb-0000-0000-0000-000000000002";
  const meta = (id, name) => ({ setId: "sv01", name, n: id.slice(5), img: null, setName: "Écarlate et Violet" });
  const fake = new FakeServer();
  fake.addUser(A, "a@x.test"); fake.addUser(Bo, "b@x.test");
  fake.setProfile(A, { pseudo: "Alice", visibility: "public" }); fake.setProfile(Bo, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(A, [{ card_id: "sv01-001", name: "Pikachu" }, { card_id: "sv01-002", name: "Salamèche" }]);
  fake.wants.set(A, [{ card_id: "sv01-003" }, { card_id: "sv01-004" }]);
  fake.offers.set(Bo, [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-004", name: "Dracaufeu ex" }]);
  fake.wants.set(Bo, [{ card_id: "sv01-001" }, { card_id: "sv01-002" }]);
  const page = await openApp(env.browser, env.url, { fake, user: A, hash: "echanges/partenaires", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 }, "sv01-002": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const ecrans = [
    ["composeur d'échange", async () => {
      await page.locator(".people li", { hasText: "Bob" }).locator("a", { hasText: "Voir" }).click();
      await page.locator("#propose").click(); await page.locator("#bal .pill").waitFor();
      await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {})))); }],
    ["mes propositions", async () => {
      await page.locator("#sendBtn").click(); await page.locator(".trade").first().waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
  }
  await page.close();
});

test("accessibilité : scanner en continu (carte reconnue, liste, enregistrement, vidéo prête) sur mobile", async () => {
  // Fausse caméra : un autre navigateur. Extensions à la taille de vraies (un total « /4 » n'est pas lu).
  const cam = await setup(FAKE_CAMERA);
  const page = await openApp(cam.browser, cam.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", route => {
    const body = tcgdex(route.request().url());
    body.sets.forEach(s => { s.cardCount = { total: 165, official: 165 }; });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  const ecrans = [
    ["mode continu, en attente", async () => {
      await page.locator("#scanBtn").click(); await page.locator("#scanLive").click(); await page.locator(".live-panel").waitFor(); }],
    ["carte reconnue, filmée", async () => {
      await page.locator("[data-live-rec]").click();
      await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
      await page.locator(".live-hud").getByText("Pikachu").waitFor({ timeout: 15000 });
      await page.locator(".ls-list li").first().waitFor(); }],
    ["vidéo prête", async () => { await page.locator("[data-live-stop]").click(); await page.locator(".live-ready").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
  }
  assert.ok((await cibleOk(page, ".ls-del, .ls-list .btn, [data-live-dl], [data-live-sound], [data-live-off]")).every(Boolean), "cibles tactiles de 44 px");
  assert.deepEqual(page.errors, []);
  await page.close();
  await cam.close();
});

test("accessibilité : prix en direct (étiquettes, liste, fiche, choix de l'édition) sur mobile", async () => {
  const cam = await setup(FAKE_CAMERA);
  const page = await openApp(cam.browser, cam.url, { hash: "set-sv01", prepare: ctx => fausseVue(ctx, [{ n: 1, x: 120, y: 240, w: 170 }, { n: 2, x: 330, y: 240, w: 170 }], { "sv01-001": 1, "sv02-002": 2, "sv02-001": 2 }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  const ecrans = [
    ["bouton du scanner", async () => { await page.locator("#scanBtn").click(); await page.waitForFunction(() => document.querySelector("#scanDlg video")?.videoWidth > 0); await page.locator("#scanDirect").waitFor(); }],
    ["prix sur les cartes", async () => { await page.locator("#scanDirect").click(); await page.waitForFunction(() => document.querySelectorAll(".dx-tag").length === 2 && document.querySelectorAll(".ls-list li").length === 2, null, { timeout: 20000 }); }],
    ["fiche d'une carte", async () => { await page.getByRole("button", { name: /^Pikachu :/ }).dispatchEvent("click"); await page.locator(".dx-one h3").waitFor(); }],
    ["choix de l'édition", async () => { await page.locator(".ls-list li", { hasText: "Plusieurs éditions" }).locator("[data-dx-see]").click(); await page.locator(".dx-alts").waitFor(); }],
  ];
  for(const [nomEcran, aller] of ecrans){
    await aller();
    assert.deepEqual(await defauts(page), { sansNom: [], sansAlt: [], horsEcran: [] }, nomEcran);
  }
  assert.ok((await cibleOk(page, ".ls-del, .ls-list .btn, [data-dx-all], .dx-alts button, .dx-acts .btn, [data-dx-off]")).every(Boolean), "cibles tactiles de 44 px");
  assert.deepEqual(page.errors, []);
  await page.close();
  await cam.close();
});
