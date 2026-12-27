// Passer d'une fiche à l'autre (extension, collection) : glisser du doigt, flèches, clavier.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const titre = page => page.locator("#dlg .card-sheet h2").innerText();
const attendreTitre = (page, re) => page.waitForFunction(r => new RegExp(r).test(document.querySelector("#dlg .card-sheet h2")?.textContent || ""), re.source);

// Un vrai geste du doigt (événements tactiles de Chromium → pointeurs « touch »)
async function glisser(page, { de, a, pas = 8, ms = 240, dy = 0 }){
  const cdp = await page.context().newCDPSession(page);
  const [x0, y0] = de, [x1] = a;
  const t = (x, y) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: t(x0, y0) });
  for(let i = 1; i <= pas; i++){
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: t(x0 + (x1 - x0) * i / pas, y0 + dy * i / pas) });
    await page.waitForTimeout(ms / pas);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function ouvrir(page, id){
  await page.locator(`#grid [data-open="${id}"]`).click();
  await page.locator("#dlg .price-main").waitFor();
}

test("fiche : glisser du doigt passe à la carte suivante ou précédente de la grille, sans boucler", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await ouvrir(page, "sv01-002");
  assert.match(await titre(page), /Salamèche/);
  assert.equal((await page.locator("#dlg .fiche-pos").innerText()).replace(/\s/g, ""), "2/4");
  const box = await page.locator("#dlg .card-sheet h2").boundingBox();
  const y = box.y + box.height / 2;
  // Vers la gauche : la suivante
  await glisser(page, { de: [300, y], a: [90, y] });
  await attendreTitre(page, /Carapuce/);
  assert.equal((await page.locator("#dlg .fiche-pos").innerText()).replace(/\s/g, ""), "3/4");
  // Vers la droite, sur l'image de la carte elle-même : la précédente
  const art = await page.locator("#dlg .holo-card").boundingBox();
  await glisser(page, { de: [art.x + 20, art.y + art.height / 2], a: [art.x + 230, art.y + art.height / 2] });
  await attendreTitre(page, /Salamèche/);
  // Un geste court et lent : la fiche revient en place, rien ne change
  await glisser(page, { de: [250, y], a: [210, y], ms: 600 });
  await page.waitForTimeout(400);
  assert.match(await titre(page), /Salamèche/);
  assert.equal(await page.locator("#dlg .card-sheet").evaluate(el => el.style.transform), "", "revenue en place");
  // Un défilement vertical un peu en biais reste un défilement
  await glisser(page, { de: [200, 600], a: [230, 600], dy: -200 });
  await page.waitForTimeout(400);
  assert.match(await titre(page), /Salamèche/);
  // Première carte : pas de précédente, la fiche résiste et ne boucle pas vers la dernière
  await glisser(page, { de: [90, y], a: [300, y] });
  await attendreTitre(page, /Pikachu/);
  assert.equal(await page.locator('#dlg .fiche-nav[data-nav="prev"]').isDisabled(), true);
  await glisser(page, { de: [90, y], a: [300, y] });
  await page.waitForTimeout(500);
  assert.match(await titre(page), /Pikachu/, "pas de bouclage vers la dernière carte");
  // Fermer : le focus revient sur la dernière carte vue dans la grille (pas sur celle ouverte au départ)
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.open), "sv01-001");
  // Le geste n'a rien coché par mégarde (il commence sur la fiche, pas un clic)
  assert.deepEqual(await ls(page, "pk.owned") || {}, {});
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche : flèches et clavier, suite figée à l'ouverture, retour sur la dernière carte vue", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-003": true } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  // Filtre « Je l'ai » : la suite est celle de la grille affichée (2 cartes)
  await page.locator('[data-f="owned"]').click();
  await ouvrir(page, "sv01-001");
  assert.equal((await page.locator("#dlg .fiche-pos").innerText()).replace(/\s/g, ""), "1/2");
  assert.equal(await page.locator('#dlg .fiche-nav[data-nav="next"]').getAttribute("aria-label"), "Carte suivante : Carapuce");
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Carapuce/);
  // Le focus reste sur la flèche : on peut enchaîner (ici, la dernière : focus sur la croix)
  assert.equal(await page.evaluate(() => document.activeElement?.className), "close");
  // Décocher sous le filtre « Je l'ai » ne fait pas sauter de carte : la suite reste la même
  await page.locator("#dlgOwn").uncheck();
  await page.keyboard.press("ArrowLeft");
  await attendreTitre(page, /Pikachu/);
  await page.keyboard.press("ArrowRight");
  await attendreTitre(page, /Carapuce/);
  // Les flèches gardent leur rôle dans le champ du prix
  if(!await page.locator("#myPrice").isVisible()) await page.locator('#dlg details[data-k="own"] > summary').click();
  await page.locator("#myPrice").fill("2,5");
  await page.locator("#myPrice").press("ArrowLeft");
  await page.waitForTimeout(300);
  assert.match(await titre(page), /Carapuce/);
  // Un prix tapé puis quitté par une flèche est gardé, comme à la fermeture
  await page.locator('#dlg .fiche-nav[data-nav="prev"]').click();
  await attendreTitre(page, /Pikachu/);
  assert.equal((await ls(page, "pk.custom") || {})["sv01-003"], 2.5);
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Carapuce/);
  // Fermer (Carapuce, décochée, a quitté la grille « Je l'ai ») : rien ne casse
  await page.keyboard.press("Escape");
  // Rouverte depuis la grille : nouvelle suite (le filtre a changé la grille depuis)
  await ouvrir(page, "sv01-001");
  assert.equal(await page.locator("#dlg .fiche-nav").count(), 0, "une seule carte dans la grille : rien à faire défiler");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche : un défilement rapide affiche toujours la dernière carte demandée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: async ctx => {
    // Salamèche répond lentement : demandée puis dépassée, elle ne doit pas écraser la fiche suivante
    await ctx.route(/\/cards\/sv01-002$/, async route => { await new Promise(r => setTimeout(r, 600)); return route.fallback(); });
  } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await ouvrir(page, "sv01-001");
  await page.evaluate(() => { const n = document.querySelector('#dlg .fiche-nav[data-nav="next"]'); n.click(); });
  await page.waitForTimeout(50);
  await page.evaluate(() => document.querySelector("#dlg").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
  await attendreTitre(page, /Carapuce/);
  await page.waitForTimeout(900);
  assert.match(await titre(page), /Carapuce/, "la réponse lente de Salamèche n'a pas pris la place");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche ouverte hors d'une grille (classeur, historique) : pas de flèches", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await page.evaluate(() => openCard("sv01-002"));
  await page.locator("#dlg .price-main").waitFor();
  assert.equal(await page.locator("#dlg .fiche-nav").count(), 0);
  assert.equal(await page.locator("#dlg .fiche-pos").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche : les flèches sont à mi-hauteur de la carte, contre ses bords (téléphone et ordinateur)", async () => {
  for(const [w, h] of [[390, 844], [1280, 900]]){
    const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
    await page.setViewportSize({ width: w, height: h });
    await page.locator('#grid [data-open="sv01-004"]').waitFor();
    await ouvrir(page, "sv01-002");
    await page.waitForTimeout(400);   // fin de l'animation d'ouverture
    const carte = await page.locator("#dlg .holo-card").boundingBox();
    for(const dir of ["prev", "next"]){
      const f = await page.locator(`#dlg .fiche-nav[data-nav="${dir}"]`).boundingBox();
      const ecart = Math.abs((f.y + f.height / 2) - (carte.y + carte.height / 2));
      assert.ok(ecart <= 2, `${w} px, ${dir} : ${ecart.toFixed(1)} px du milieu de la carte`);
      // Contre le bord de la carte : à moins de 16 px de recouvrement, et dans la fenêtre
      const bord = dir === "prev" ? carte.x - f.x : (f.x + f.width) - (carte.x + carte.width);
      assert.ok(bord >= 28, `${w} px, ${dir} : la flèche couvre trop la carte (${bord.toFixed(1)} px dehors)`);
      const dlg = await page.locator("#dlg").boundingBox();
      assert.ok(f.x >= dlg.x && f.x + f.width <= dlg.x + dlg.width, "entière dans la fiche");
    }
    await page.context().close();
  }
});

test("fiche : un second doigt pendant le geste remet la fiche en place", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  await ouvrir(page, "sv01-002");
  const box = await page.locator("#dlg .card-sheet h2").boundingBox(), y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, yy, id) => ({ x, y: yy, id, radiusX: 4, radiusY: 4, force: 1 });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(300, y, 1)] });
  for(const x of [280, 250, 220]){ await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [pt(x, y, 1)] }); await page.waitForTimeout(30); }
  assert.notEqual(await page.locator("#dlg .card-sheet").evaluate(el => el.style.transform), "", "la fiche suit le doigt");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt(220, y, 1), pt(100, 700, 2)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
  await page.waitForTimeout(400);
  assert.equal(await page.locator("#dlg .card-sheet").evaluate(el => el.style.transform), "", "revenue en place");
  assert.equal(await page.locator("#dlg").evaluate(el => el.classList.contains("glisse")), false, "les reflets reprennent");
  assert.match(await titre(page), /Salamèche/);
  // Le toucher suivant n'est pas avalé : un appui sur la flèche répond tout de suite
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Carapuce/);
  await page.context().close();
});

test("fiche : une voisine préchargée n'est jamais resservie périmée (langue, réouverture)", async () => {
  const appels = [];
  // Prix déjà frais : la file des prix ne lit aucune carte (sinon la voisine, déjà reçue, n'aurait pas à être
  // préchargée — voir fiche-extension.test.js)
  const frais = Object.fromEntries([1, 2, 3, 4].map(i => ["sv01-00" + i, { v: 2, t: Date.now(), cm: { avg30: 1 } }]));
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.prices": frais }, prepare: async ctx => {
    await ctx.route(/\/cards\/sv01-00\d$/, route => { appels.push(new URL(route.request().url()).pathname); return route.fallback(); });
  } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-004"]').waitFor();
  const n002 = () => appels.filter(a => a.endsWith("sv01-002")).length;
  await page.waitForTimeout(500);                     // prix de l'extension chargés : plus d'appel en cours
  const n0 = n002();
  await ouvrir(page, "sv01-001");                     // précharge sv01-002
  await page.waitForTimeout(300);
  const n1 = n002();
  assert.equal(n1, n0 + 1, "voisine préchargée");
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Salamèche/);
  assert.equal(n002(), n1, "la voisine préchargée a servi sans second appel");
  await page.keyboard.press("Escape");
  // Rouverte plus tard : rechargée (prix du jour), pas resservie depuis la mémoire
  await ouvrir(page, "sv01-002");
  assert.equal(n002(), n1 + 1, "rechargée à la réouverture");
  // Une voisine préchargée dans une autre langue n'est pas servie
  await page.keyboard.press("Escape");
  await ouvrir(page, "sv01-002");                     // précharge 001 et 003 en français
  await page.waitForTimeout(300);
  appels.length = 0;   // seuls comptent les appels faits après le changement de langue
  await page.evaluate(() => { lang = "en"; });
  await page.locator('#dlg .fiche-nav[data-nav="next"]').click();
  await attendreTitre(page, /Carapuce/);
  assert.ok(appels.some(a => a.startsWith("/v2/en/cards/sv01-003")), `rechargée en anglais : ${appels.join(", ")}`);
  await page.context().close();
});
