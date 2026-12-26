// Tests de bout en bout des classeurs virtuels (js/binder.js) — lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");
const { FakeServer } = require("./fake-server");

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const binders = async page => Object.values(await ls(page, "pk.binders") || {});
const first = async page => (await binders(page))[0];
// Le classeur se redessine pendant le chargement des prix en arrière-plan (autoPrice → render) :
// une mesure qui tombe pendant un redessin renvoie null. On remesure jusqu'à obtenir la position.
async function boite(page, sel){
  for(let i = 0; i < 60; i++){ const r = await page.locator(sel).boundingBox().catch(() => null); if(r) return r; await page.waitForTimeout(50); }
  throw new Error(`élément introuvable : ${sel}`);
}
async function dragTo(page, from, to){
  // Attendre la fin des animations (ouverture de la fenêtre) : sinon les positions mesurées sont décalées
  await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))));
  const a = await boite(page, from), b = await boite(page, to);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

test("créer un classeur en trois étapes : format à la souris, extension complète, nom automatique", async () => {
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true, "sv01-004": true } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".bl-empty [data-act=new]").click();
  // Étape 1 : on fait glisser sur la grille jusqu'à 2 colonnes × 2 lignes, comme dans un traitement de texte
  await dragTo(page, '.bw-cell[data-c="1"][data-r="1"]', '.bw-cell[data-c="2"][data-r="2"]');
  assert.equal(await page.locator("#bwDims").innerText(), "2 colonnes × 2 lignes = 4 cartes par face");
  assert.equal(await page.locator(".bw-cell.on").count(), 4);
  assert.equal(await page.locator("select").filter({ has: page.locator("#bdDlg") }).count(), 0, "aucun menu déroulant");
  // Feuilles : bouton +, saisie directe ; capacité calculée tout de suite
  await page.locator('[data-sh="1"]').click();
  await page.locator("#bwSheetsN").fill("5");
  await page.locator("#bwSheetsN").dispatchEvent("change");
  assert.match(await page.locator("#bwTotal").innerText(), /5 feuilles · recto-verso activé\s+40 emplacements disponibles/);
  await page.locator("label:has(#bwDuplex)").click();
  assert.match(await page.locator("#bwTotal").innerText(), /20 emplacements disponibles/);
  await page.locator("label:has(#bwDuplex)").click();
  // Étape 2 : une extension complète, manquantes réservées
  await page.locator('#bwFoot [data-go="2"]').click();
  await page.locator('[data-kind="set"]').click();
  await page.locator('.bw-set[data-set="sv01"]').click();
  await page.locator('.bw-mode[data-mode="complete"]').waitFor();
  assert.equal(await page.locator('.bw-mode[data-mode="complete"]').getAttribute("aria-checked"), "true", "complète par défaut");
  assert.match(await page.locator("#bwSplit").innerText(), /4 cartes sur 1 face de 4/);
  await page.waitForFunction(() => /2 possédées · valeur actuelle 35,00\s€/.test(document.querySelector("#bwSplit").textContent));
  // Étape 3 (facultative) : nom proposé depuis l'extension, modifiable sur la couverture
  await page.locator('#bwFoot [data-go="3"]').click();
  assert.equal(await page.locator("#bwName").inputValue(), "Écarlate et Violet");
  await page.locator("#bwName").fill("Mon premier classeur");
  await page.locator('[data-pal="foret"]').click();
  await page.locator("#bwFoot [data-act=create]").click();
  await page.locator(".bd-head").waitFor();
  const b = await first(page);
  assert.equal(b.name, "Mon premier classeur");
  assert.equal(b.color, "#106048");
  assert.deepEqual([b.cols, b.rows, b.sheets, b.duplex], [2, 2, 5, true]);
  assert.deepEqual(b.slots.slice(0, 5), ["sv01-001", "sv01-002", "sv01-003", "sv01-004", null]);
  // En-tête : valeur, progression ; pied de page : page, cartes, valeur
  await page.waitForFunction(() => /35,00/.test(document.querySelector(".bd-value b").textContent));
  assert.match(await page.locator(".bd-prog").innerText(), /2\s*\/ 4 cartes/);
  assert.match(await page.locator('.bd-page[data-face="0"] .bd-foot').innerText(), /Page 1 · 2\/4 cartes · 35,00\s€/);
  assert.equal(await page.locator(".bd-pocket.miss").count(), 2, "les manquantes ont leur place réservée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("renommer un classeur : Entrée et toucher ailleurs enregistrent, Échap annule, aucune erreur ; changé ailleurs pendant la saisie : rien d'écrasé", async () => {
  const B = require("../../js/binder.js");
  const cl = B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Mes préférées", content: ["sv01-001"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: cl } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-name").waitFor();
  const renommer = async () => { await page.evaluate(() => document.querySelector('[data-act="rename"]').click()); await page.locator("#bdNameIn").waitFor(); };
  const nom = async () => (await first(page)).name;
  // Échap : l'ancien nom reste
  await renommer(); await page.locator("#bdNameIn").fill("Brouillon"); await page.locator("#bdNameIn").press("Escape");
  await page.locator("#bdNameIn").waitFor({ state: "detached" });
  assert.equal(await nom(), "Mes préférées", "Échap annule");
  // Entrée : enregistré, une seule fois, sans erreur
  await renommer(); await page.locator("#bdNameIn").fill("Favoris"); await page.locator("#bdNameIn").press("Enter");
  await page.locator("#bdNameIn").waitFor({ state: "detached" });
  assert.equal(await nom(), "Favoris");
  assert.match(await page.locator(".bd-name").innerText(), /Favoris/);
  // Un rendu d'arrière-plan pendant la saisie (prix qui arrivent, synchro) : le champ reste, rien n'est écrit
  await renommer(); await page.locator("#bdNameIn").fill("Rar");
  await page.evaluate(() => window.BinderUI.refresh());
  assert.equal(await page.locator("#bdNameIn").inputValue(), "Rar", "la saisie n'est pas interrompue");
  assert.equal(await nom(), "Favoris", "rien d'enregistré à moitié");
  // Perte du focus (toucher ailleurs) : enregistré
  await page.locator("#bdNameIn").fill("Rares");
  await page.evaluate(() => document.getElementById("bdNameIn").blur());
  await page.locator("#bdNameIn").waitFor({ state: "detached" });
  assert.equal(await nom(), "Rares");
  // Renommé dans un autre onglet pendant que le champ est ouvert, sans rien y taper : le nom distant reste
  const b = await page.context().newPage(); await b.goto(env.url + "#classeurs");
  await renommer();
  await b.evaluate(() => { const x = binders.b1; binders = { ...binders, b1: { ...x, name: "Nom venu d'ailleurs", updated: Date.now() } }; LS.set("pk.binders", binders); });
  await page.waitForFunction(() => binders.b1.name === "Nom venu d'ailleurs");
  await page.evaluate(() => document.getElementById("bdNameIn").blur());   // le champ est resté ouvert
  assert.equal(await nom(), "Nom venu d'ailleurs", "l'ancien nom n'est pas réécrit");
  // Quitter la page champ ouvert (bouton retour) : le nom tapé est gardé, l'accueil s'affiche, sans erreur
  await renommer(); await page.locator("#bdNameIn").fill("Parti");
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#allSets").waitFor();
  assert.equal(await page.locator(".bd-name, .bd-pocket").count(), 0, "le classeur n'est pas redessiné par-dessus l'accueil");
  assert.equal(await nom(), "Parti");
  await page.evaluate(() => { location.hash = "classeur-b1"; });
  await page.locator(".bd-name").waitFor();
  // Supprimé dans l'autre onglet pendant la saisie : ni erreur, ni classeur ressuscité
  await renommer();
  await page.locator("#bdNameIn").fill("Trop tard");
  await b.evaluate(() => { binders = {}; LS.set("pk.binders", binders); });
  await page.waitForFunction(() => location.hash === "#classeurs");
  assert.deepEqual(await ls(page, "pk.binders"), {}, "pas de résurrection");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Un classeur présent seulement dans le cloud, et le module des classeurs lent (ou absent) à charger
function cloudAvecClasseur(){
  const B = require("../../js/binder.js");
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const t = Date.now() - 3600000;
  const cl = { ...B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Fait main", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } }), updated: t };
  fake.collections.set(ALICE, { v: 2, owned: { "sv01-001": true }, items: {}, custom: {}, ownedMeta: {}, prefs: { "binder:b1": cl },
    stamps: { "sv01-001": t, "#binder:b1": t }, updatedAt: t });
  return fake;
}

test("module des classeurs lent à charger : la 1re synchro l'attend, aucun classeur n'est supprimé du cloud", { timeout: 90000 }, async () => {
  const fake = cloudAvecClasseur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01",
    prepare: ctx => ctx.route(/\/js\/binder\.js$/, async r => { await new Promise(x => setTimeout(x, 1500)); await r.continue(); }) });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok", null, { timeout: 20000 });
  await page.waitForFunction(() => !!binders.b1, null, { timeout: 5000 });   // reçu sans rien faire
  await page.locator('input[data-own="sv01-003"]').click();
  await page.evaluate(() => Cloud.sync());
  await page.waitForFunction(() => Cloud.syncStatus() === "ok" && Cloud.lastSyncAt > 0);
  const doc = fake.collections.get(ALICE);
  assert.ok(doc.prefs["binder:b1"], "le classeur est toujours dans le cloud");
  assert.equal(doc.owned["sv01-003"], true, "la carte cochée est bien partie");
  assert.ok((await ls(page, "pk.binders")).b1, "et sur l'appareil");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("module des classeurs qui ne charge pas : pas de synchro plutôt qu'une perte", { timeout: 90000 }, async () => {
  const fake = cloudAvecClasseur();
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01",
    prepare: ctx => ctx.route(/\/js\/binder\.js$/, r => r.abort()) });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready, null, { timeout: 20000 });
  await page.locator('input[data-own="sv01-003"]').click();
  await page.waitForTimeout(2500);   // délibéré : laisser à une synchro (fautive) le temps de partir
  assert.ok(fake.collections.get(ALICE).prefs["binder:b1"], "le classeur reste dans le cloud");
  assert.equal(fake.calls.filter(c => c.method === "saveCollection").length, 0, "rien n'est envoyé");
  assert.equal(await page.evaluate(() => Cloud.enabled), false, "synchro coupée pour cette ouverture");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pk.owned"))["sv01-003"]), true, "la carte cochée reste sur l'appareil");
  await page.context().close();
});

test("cocher une carte depuis sa fiche dans un classeur : elle est enregistrée avec son nom et son image", async () => {
  const B = require("../../js/binder.js");
  const cl = B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "À compléter", content: ["sv01-001", "sv01-004"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: cl } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-name").waitFor();
  assert.equal(await page.evaluate(() => current), null, "aucune extension affichée");
  await page.evaluate(() => openCard("sv01-004"));
  await page.locator("#dlgOwn").check();
  const m = (await ls(page, "pk.ownedMeta"))["sv01-004"];
  assert.ok(m, "avant : rien d'écrit, la carte s'affichait « sv01-004 » sans image ailleurs");
  assert.equal(m.name, "Dracaufeu ex");
  assert.equal(m.setId, "sv01");
  assert.equal(m.set, "Écarlate et Violet");
  assert.equal(m.n, "004");
  assert.ok(m.img, "avec son image");
  await page.locator("#dlg .close").click();
  // Hors ligne : la fiche de secours n'est jamais enregistrée (elle a l'identifiant pour nom)
  await page.context().route("https://api.tcgdex.net/**", r => r.abort());
  await page.evaluate(() => { const k = Object.keys(localStorage).filter(x => x.includes("sv01-002")); k.forEach(x => localStorage.removeItem(x)); });
  await page.evaluate(() => openCard("sv01-002"));
  await page.locator("#dlgOwn").check();
  const m2 = (await ls(page, "pk.ownedMeta"))["sv01-002"];
  assert.ok(!m2 || m2.name !== "sv01-002", `pas de nom inventé : ${JSON.stringify(m2)}`);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("fiche prise hors extension : une image manquante est complétée par l'extension, et décocher/recocher garde la fiche", async () => {
  const B = require("../../js/binder.js");
  const cl = B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "À compléter", content: ["sv01-003", "sv01-004"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.binders": { b1: cl } },
    // La carte française n'a pas d'image (l'anglaise en a une) : TCGdex répond sans erreur
    prepare: ctx => ctx.route(/\/v2\/fr\/cards\/sv01-003$/, r => {
      const j = { ...require("./fixtures").tcgdex(r.request().url()) }; delete j.image; return r.fulfill({ json: j }); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-name").waitFor();
  await page.evaluate(() => openCard("sv01-003"));
  await page.locator("#dlgOwn").check();
  assert.equal((await ls(page, "pk.ownedMeta"))["sv01-003"].img, null, "pas d'image française");
  await page.locator("#dlg .close").click();
  // Ouvrir l'extension complète la fiche (avant ce correctif : jamais, la fiche ayant déjà son extension)
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-003"]').waitFor();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem("pk.ownedMeta"))["sv01-003"]?.img);
  // Une carte avec des détails, décochée puis recochée depuis la fiche d'un classeur : sa fiche d'avant revient
  await page.evaluate(() => { setItem("sv01-003", { q: 2, c: "NM" }); location.hash = "classeur-b1"; });
  await page.locator(".bd-name").waitFor();
  const avant = (await ls(page, "pk.ownedMeta"))["sv01-003"];
  await page.evaluate(() => openCard("sv01-003"));
  await page.locator("#dlgOwn").uncheck();
  await page.locator("#dlgOwn").check();
  assert.deepEqual((await ls(page, "pk.ownedMeta"))["sv01-003"], avant, "la fiche gardée gagne (l'image n'est pas perdue)");
  assert.equal((await ls(page, "pk.items"))["sv01-003"].q, 2, "détails rétablis");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("quitter un classeur pendant le chargement de ses prix : il ne se redessine pas par-dessus la page suivante", async () => {
  const B = require("../../js/binder.js");
  const cl = B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Lent", content: ["sv01-001", "sv01-002", "sv01-003"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: cl } },
    // Les prix (fiches de cartes) arrivent lentement
    prepare: ctx => ctx.route(/\/v2\/\w+\/cards\/sv01-00\d$/, async r => { await new Promise(f => setTimeout(f, 1000)); return r.fallback(); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-name").waitFor();
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.waitForTimeout(2500);   // les prix sont arrivés entre-temps
  assert.equal(await page.locator(".bd-name").count(), 0, "avant : le classeur revenait par-dessus l'extension");
  assert.equal(await page.locator('.card[data-id="sv01-004"]').count(), 1, "l'extension reste affichée");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("« Annuler » après un renommage : la carte revient, le nouveau nom et le montant investi restent", async () => {
  const B = require("../../js/binder.js");
  const cl = B.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Ancien", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.binders": { b1: cl } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-pocket").first().waitFor();
  // Déplacer : la carte 001 part dans le bac (une étape d'annulation)
  await page.locator('[data-act="edit"]').first().click();
  await page.locator('.bd-pocket[data-id="sv01-001"]').click();
  await page.locator('.bd-selbar [data-act="sel-tray"]').click();
  await page.waitForFunction(() => !binders.b1.slots.includes("sv01-001"));
  // Puis renommer, et saisir le montant investi (réglages sans étape d'annulation)
  await page.evaluate(() => document.querySelector('[data-act="rename"]').click());
  await page.locator("#bdNameIn").fill("Nouveau"); await page.locator("#bdNameIn").press("Enter");
  await page.waitForFunction(() => binders.b1.name === "Nouveau");
  await page.evaluate(() => { const x = { ...binders.b1, invested: 30, updated: Date.now() }; binders = { ...binders, b1: x }; LS.set("pk.binders", binders); });
  // Annuler : la carte revient dans sa pochette, le nom et le montant restent
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => binders.b1.slots.includes("sv01-001"));
  const b = (await first(page));
  assert.equal(b.name, "Nouveau", "le nouveau nom n'est pas défait");
  assert.equal(b.invested, 30, "le montant investi n'est pas défait");
  assert.match(await page.locator(".bd-name").innerText(), /Nouveau/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Annuler » après avoir ajouté une extension depuis sa page : les cartes ajoutées restent", async () => {
  const b = { id: "b2", name: "Petit", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, slots: ["sv01-001", "sv01-002", null, null] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b2", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true, "sv02-002": true }, "pk.binders": { b2: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-pocket").first().waitFor();
  // Un déplacement dans le classeur (une étape d'annulation)
  await page.locator('[data-act="edit"]').first().click();
  await page.locator('.bd-pocket[data-id="sv01-001"]').click();
  await page.locator('.bd-selbar [data-act="sel-tray"]').click();
  await page.waitForFunction(() => !binders.b2.slots.includes("sv01-001"));
  // Ailleurs : ajouter une extension à ce classeur, puis revenir
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator(".acts summary").click();
  await page.locator("#addToBinder").click();
  await page.locator("#asGo").click();
  await page.waitForFunction(() => location.hash === "#classeur-b2" && binders.b2.slots.includes("sv02-002"));
  // Annuler : défait l'ajout (dernière étape), pas en même temps le déplacement d'avant
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => !binders.b2.slots.includes("sv02-002"));
  assert.ok(!(await first(page)).slots.includes("sv01-001"), "le déplacement d'avant n'est pas défait d'un coup");
  // Encore : défait le déplacement
  await page.locator('[data-act="undo"]:not([disabled])').first().click();
  await page.waitForFunction(() => binders.b2.slots.includes("sv01-001"));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« N à ranger » : ranger en deux touches les cartes qui ne sont dans aucun classeur", async () => {
  const b = { id: "b1", name: "Mon classeur", cols: 2, rows: 2, sheets: 1, duplex: true, created: 1, updated: 1,
    slots: ["sv01-001", null, null, null, null, null, null, null] };
  const owned = { "sv01-001": true, "sv01-002": true, "sv01-003": true, "sv01-004": true };
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": owned, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const raccourci = page.locator("#gShelf");
  await raccourci.waitFor();
  assert.match(await raccourci.innerText(), /3 à ranger/);
  // 1re touche : la liste de ces cartes, toutes cochées, le classeur existant choisi d'office
  await raccourci.click();
  const d = page.locator(".bd-shelve");
  await d.waitFor();
  assert.match(await d.locator("h2").innerText(), /Ranger 3 cartes dans un classeur/);
  assert.equal(await d.locator(".bs-loose input:checked").count(), 3);
  assert.equal(await d.locator('[data-target="b1"]').getAttribute("aria-pressed"), "true");
  // On en décoche une (elle restera à ranger)
  await d.locator('.bs-loose input[data-id="sv01-004"]').uncheck();
  // 2e touche : ajouter
  await d.locator("#shGo").click();
  await page.waitForFunction(() => location.hash === "#classeur-b1");
  const slots = (await first(page)).slots;
  assert.deepEqual(slots.filter(Boolean).sort(), ["sv01-001", "sv01-002", "sv01-003"]);
  assert.deepEqual(await ls(page, "pk.owned"), owned, "la collection n'est pas touchée");
  // Il en reste une à ranger
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#gShelf").waitFor();
  assert.match(await page.locator("#gShelf").innerText(), /1 à ranger/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("déplacer au doigt, sans glisser : toucher la carte, « Déplacer », toucher la pochette d'arrivée", async () => {
  const b = { id: "b1", name: "Test", cols: 2, rows: 2, sheets: 2, duplex: true, created: 1, updated: 1,
    slots: ["sv01-001", "sv01-002", "sv01-003", "sv01-004", null, null, null, null] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-act=edit]").click();
  // Toucher deux pochettes sélectionne les deux (la sélection multiple reste intacte)…
  await page.locator('.bd-pocket[data-slot="0"]').click();
  await page.locator("[data-act=sel-place]").click();
  assert.match(await page.locator(".bd-selbar.placing").innerText(), /1 carte à déplacer[\s\S]*Touche la pochette d'arrivée/);
  // … mais en mode « Déplacer », le toucher suivant échange avec la carte de la pochette visée
  await page.locator('.bd-pocket[data-slot="3"]').click();
  assert.deepEqual((await first(page)).slots.slice(0, 4), ["sv01-004", "sv01-002", "sv01-003", "sv01-001"]);
  assert.equal(await page.locator(".bd-selbar").count(), 0, "sélection terminée");
  // Vers une pochette vide d'une autre page
  await page.locator('.bd-pocket[data-slot="1"]').click();
  await page.locator("[data-act=sel-place]").click();
  await page.locator('[data-nav="1"]').click();
  await page.locator('.bd-pocket[data-slot="5"]').click();
  let slots = (await first(page)).slots;
  assert.equal(slots[1], null); assert.equal(slots[5], "sv01-002");
  // Plusieurs cartes : à la suite à partir de la pochette visée ; « Annuler le déplacement » ne bouge rien
  await page.locator('[data-nav="-1"]').click();
  await page.locator('.bd-pocket[data-slot="2"]').click();
  await page.locator('.bd-pocket[data-slot="3"]').click();
  await page.locator("[data-act=sel-place]").click();
  await page.locator("[data-act=sel-place-cancel]").click();
  assert.match(await page.locator(".bd-selbar").innerText(), /2 cartes sélectionnées/, "la sélection reste");
  assert.deepEqual((await first(page)).slots, slots);
  await page.locator("[data-act=sel-place]").click();
  await page.locator('[data-nav="1"]').click();
  await page.locator('.bd-pocket[data-slot="6"]').click();
  slots = (await first(page)).slots;
  assert.deepEqual(slots.slice(4, 8), [null, "sv01-002", "sv01-003", "sv01-001"]);
  assert.equal(slots.filter(Boolean).length, 4, "aucune carte perdue");
  // Annuler revient en arrière, comme pour le glisser-déposer
  await page.locator("[data-act=undo]").click();
  assert.deepEqual((await first(page)).slots.slice(2, 4), ["sv01-003", "sv01-001"]);
  // Le mode « Déplacer » s'arrête avec la sélection, même vidée autrement (ici : choisir une carte du bac)
  await page.locator('[data-nav="-1"]').click();
  await page.locator('.bd-pocket[data-slot="2"]').click();
  await page.locator("[data-act=sel-tray]").click();
  await page.locator('.bd-pocket[data-slot="0"]').click();
  await page.locator("[data-act=sel-place]").click();
  await page.locator(".bd-tcard").first().click();   // vide la sélection (choix d'une carte du bac)
  await page.locator(".bd-tcard").first().click();   // … puis on se ravise
  await page.locator('.bd-pocket[data-slot="3"]').click();
  assert.equal(await page.locator(".bd-selbar.placing").count(), 0, "pas de déplacement fantôme");
  assert.match(await page.locator(".bd-selbar").innerText(), /1 carte sélectionnée/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("glisser-déposer : échanger deux cartes, en déplacer plusieurs, annuler — sans toucher à la collection", async () => {
  const b = { id: "b1", name: "Test", cols: 2, rows: 2, sheets: 2, duplex: true, created: 1, updated: 1,
    slots: ["sv01-001", "sv01-002", "sv01-003", "sv01-004", null, null, null, null] };
  const storage = { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("[data-act=edit]").click();
  await dragTo(page, '.bd-pocket[data-slot="0"]', '.bd-pocket[data-slot="3"]');
  assert.deepEqual((await first(page)).slots.slice(0, 4), ["sv01-004", "sv01-002", "sv01-003", "sv01-001"]);
  // Sélection multiple (toucher) puis glisser le groupe sur une autre page
  await page.locator('.bd-pocket[data-slot="1"]').click();
  await page.locator('.bd-pocket[data-slot="2"]').click();
  assert.match(await page.locator(".bd-selbar").innerText(), /2 cartes sélectionnées/);
  await dragTo(page, '.bd-pocket[data-slot="1"]', '.bd-pocket[data-slot="5"]');
  let slots = (await first(page)).slots;
  assert.deepEqual(slots.slice(4, 7), [null, "sv01-002", "sv01-003"]);
  assert.equal(slots.filter(Boolean).length, 4, "aucune carte perdue");
  // Annuler revient en arrière, deux fois
  await page.locator("[data-act=undo]").click();
  await page.locator("[data-act=undo]").click();
  assert.deepEqual((await first(page)).slots.slice(0, 4), b.slots.slice(0, 4));
  // Retirer une carte du classeur ne la retire pas de la collection
  await page.locator('.bd-pocket[data-slot="0"]').click();
  await page.locator("[data-act=sel-remove]").click();
  assert.equal((await first(page)).slots[0], null);
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("ajouter une extension depuis sa page : aperçu, feuilles ajoutées automatiquement", async () => {
  const b = { id: "b2", name: "Petit", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, slots: ["sv01-001", null, null, null] };
  const page = await openApp(env.browser, env.url, { hash: "set-sv02", storage: { "pk.owned": { "sv02-002": true }, "pk.binders": { b2: b } } });
  await page.locator(".acts summary").click();
  await page.locator("#addToBinder").click();
  await page.locator("#asGo").waitFor();
  assert.match(await page.locator('.bd-choice[data-target="b2"]').innerText(), /Ces cartes nécessitent 1 face\. Ton classeur en possède 1 : 1 feuille sera ajoutée automatiquement\./);
  assert.match(await page.locator(".bw-split").innerText(), /1 possédée · valeur actuelle 12,00\s€.*1 emplacement réservé pour les manquantes · budget restant 1,00\s€/s);
  await page.locator('.bw-mode[data-mode="owned"]').click();
  await page.locator('.bw-mode[data-mode="complete"]').click();
  await page.locator("#asGo").click();
  await page.waitForFunction(() => location.hash === "#classeur-b2");
  const nb = await first(page);
  assert.equal(nb.sheets, 2);
  assert.deepEqual(nb.slots, ["sv01-001", null, null, null, "sv02-001", "sv02-002", null, null]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("poignée de la grille : changer le format sans perdre de carte, pages créées si besoin", async () => {
  const b = { id: "b3", name: "Grand", cols: 3, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1,
    slots: ["sv01-001", null, "sv01-002", "sv01-003", "sv01-004", "sv02-001"] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b3", storage: { "pk.binders": { b3: b } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("[data-act=edit]").click();
  const h = await boite(page, ".h-r"), p = await boite(page, ".bd-pocket[data-slot=\"0\"]");
  await page.mouse.move(h.x + 3, h.y + 10);
  await page.mouse.down();
  await page.mouse.move(h.x + 3 - p.width - 6, h.y + 10, { steps: 6 });
  assert.match(await page.locator(".bd-sizelabel").innerText(), /2 × 2 · 4 cartes par face/);
  await page.mouse.up();
  await page.locator('.bd-choice[data-m="keep"]').waitFor();
  assert.match(await page.locator("#bdDlg").innerText(), /Aucune carte ne sera perdue/);
  await page.locator('.bd-choice[data-m="reorg"]').click();
  const nb = await first(page);
  assert.deepEqual([nb.cols, nb.rows, nb.sheets], [2, 2, 2]);
  assert.deepEqual(nb.slots.filter(Boolean), ["sv01-001", "sv01-002", "sv01-003", "sv01-004", "sv02-001"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("valorisation : prix inconnu jamais compté zéro, un exemplaire compté une seule fois", async () => {
  const b = { id: "b4", name: "Valeur", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1,
    slots: ["sv01-004", "sv01-004", "sv01-001", null] };
  const storage = { "pk.owned": { "sv01-004": true, "sv01-001": true }, "pk.binders": { b4: b } };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b4", storage });
  await page.setViewportSize({ width: 1280, height: 900 });
  // Les prix se chargent seuls ; Dracaufeu (30 €) une fois possédé, une fois manquant
  await page.waitForFunction(() => /35,00/.test(document.querySelector(".bd-value b").textContent));
  assert.match(await page.locator(".bd-prog").innerText(), /2\s*\/ 3 cartes/);
  await page.locator(".bd-value").click();
  const txt = await page.locator("#bdDlg").innerText();
  assert.match(txt, /Valeur actuelle\s+35,00\s€\s+2 cartes estimées sur 2/);
  assert.match(txt, /Budget pour terminer\s+30,00\s€/);
  assert.match(txt, /Valeur estimée une fois complet\s+65,00\s€/);
  assert.match(txt, /Carte la plus chère\s+Dracaufeu ex · 30,00\s€/);
  // Montant investi → plus-value théorique
  await page.locator("#bfInv").fill("20");
  await page.locator("#bfInv").dispatchEvent("change");
  assert.match(await page.locator("#bdDlg").innerText(), /Plus-value théorique : \+15,00\s€ \(\+75\s%\)/);
  assert.equal((await first(page)).invested, 20);
  // Une saisie illisible n'efface plus le montant (avant : champ numérique vide → montant effacé, sans un mot)
  await page.locator("#bfInv").fill("20,,5");
  await page.locator("#bfInv").dispatchEvent("change");
  assert.match(await page.locator("#toast").innerText(), /Montant non compris/);
  assert.equal((await first(page)).invested, 20, "montant gardé");
  // Virgule et espace des milliers, quelle que soit la langue du navigateur
  await page.locator("#bfInv").fill("1 200,50");
  await page.locator("#bfInv").dispatchEvent("change");
  assert.equal((await first(page)).invested, 1200.5);
  assert.equal(await page.locator("#bfInv").inputValue(), "1200,5", "réaffiché avec une virgule");
  // Vider le champ efface, comme avant
  await page.locator("#bfInv").fill("");
  await page.locator("#bfInv").dispatchEvent("change");
  assert.equal((await first(page)).invested, null);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("synchro : un classeur créé sur un appareil arrive sur l'autre", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const b = { id: "bs", name: "Partout", cols: 3, rows: 3, sheets: 1, duplex: true, created: 1, updated: 1, slots: ["sv01-001"] };
  const phone = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs" });
  const laptop = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs" });
  await phone.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await laptop.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await phone.evaluate(x => { binders = { ...binders, [x.id]: x }; LS.set("pk.binders", binders); }, b);
  await phone.waitForFunction(() => Cloud.syncStatus() === "ok" && Cloud.lastSyncAt > 0);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(fake.collections.get(ALICE).prefs["binder:bs"].name, "Partout");
  await laptop.evaluate(() => Cloud.checkRemote());
  await laptop.waitForFunction(() => binders.bs && binders.bs.name === "Partout");
  await laptop.locator('.bl-item[data-binder="bs"]').waitFor();
  assert.deepEqual(phone.errors, []);
  assert.deepEqual(laptop.errors, []);
  await phone.context().close(); await laptop.context().close();
});

test("glisser une carte sur la flèche tourne la page : on la range sur une autre page", async () => {
  const slots = ["sv01-001", "sv01-002", null, null, null, null, null, null, null, null, null, null, null, null, null, null];
  const page = await openApp(env.browser, env.url, { hash: "classeur-b5",
    storage: { "pk.binders": { b5: { id: "b5", name: "Pages", cols: 2, rows: 2, sheets: 2, duplex: true, created: 1, updated: 1, slots } } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator("[data-act=edit]").click();
  const a = await boite(page, '.bd-pocket[data-slot="0"]'), n = await boite(page, ".bd-nav.next");
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(n.x + 20, n.y + 20, { steps: 8 });
  await page.waitForFunction(() => /Pages 3–4/.test(document.querySelector(".bd-where").textContent));
  const t = await boite(page, '.bd-pocket[data-slot="13"]');
  await page.mouse.move(t.x + 20, t.y + 20, { steps: 8 });
  await page.mouse.up();
  const b = await first(page);
  assert.equal(b.slots[13], "sv01-001");
  assert.equal(b.slots[0], null);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("mettre une carte de côté le temps de tourner les pages, puis la ranger (glisser et toucher)", async () => {
  const slots = ["sv01-001", "sv01-002", "sv01-003", null, null, null, null, null, null, null, null, null, null, null, null, null];
  const page = await openApp(env.browser, env.url, { hash: "classeur-b6",
    storage: { "pk.binders": { b6: { id: "b6", name: "Bac", cols: 2, rows: 2, sheets: 2, duplex: true, created: 1, updated: 1, slots } } } });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator("[data-act=edit]").click();
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {}))));
  // Glisser vers le bas de l'écran : la page défile seule jusqu'au bac, même s'il était hors de vue
  const a = await boite(page, '.bd-pocket[data-slot="0"]');
  await page.mouse.move(a.x + 20, a.y + 20);
  await page.mouse.down();
  await page.mouse.move(640, 795, { steps: 8 });
  await page.waitForFunction(() => scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 1);
  const tr = await boite(page, ".bd-tray");
  await page.mouse.move(tr.x + 40, tr.y + tr.height / 2, { steps: 4 });
  await page.mouse.up();
  let b = await first(page);
  assert.deepEqual(b.tray, ["sv01-001"]);
  assert.equal(b.slots[0], null);
  // La carte mise de côté compte toujours dans le classeur
  assert.match(await page.textContent(".bd-prog"), /\/ 3 cartes/);
  // Tourner la page, puis glisser la carte du bac vers une pochette de la page 3
  await page.locator(".bd-nav.next").click();
  await page.waitForFunction(() => /Pages 3–4/.test(document.querySelector(".bd-where").textContent));
  await dragTo(page, '.bd-tcard[data-t="0"]', '.bd-pocket[data-slot="11"]');
  b = await first(page);
  assert.deepEqual(b.tray, []);
  assert.equal(b.slots[11], "sv01-001");
  // Au toucher : sélectionner, « Mettre de côté », puis toucher le bac et une pochette
  await page.locator(".bd-nav.prev").click();
  await page.locator('.bd-pocket[data-slot="1"]').click();
  await page.locator("[data-act=sel-tray]").click();
  await page.locator('.bd-tcard[data-t="0"]').click();
  await page.locator('.bd-pocket[data-slot="0"]').click();
  b = await first(page);
  assert.deepEqual(b.tray, []);
  assert.equal(b.slots[0], "sv01-002");
  assert.equal(b.slots[1], null);
  // Annuler ramène la carte au bac
  await page.locator("[data-act=undo]").click();
  b = await first(page);
  assert.deepEqual(b.tray, ["sv01-002"]);
  // « Terminé » avec un bac non vide : on propose de ranger les cartes dans les pochettes libres
  await page.locator("[data-act=done]").click();
  await page.locator("[data-td=place]").click();
  b = await first(page);
  assert.deepEqual(b.tray, []);
  assert.equal(b.slots.filter(Boolean).length, 3);
  assert.equal(await page.locator("[data-act=edit]").count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("en tête des classeurs : combien de cartes à ranger, et « Les ranger »", async () => {
  // sv01-001 est dans une pochette ; sv02-002 est au bac (rangée aussi) ; sv01-004 n'est nulle part
  const b = { id: "b1", name: "Test", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1,
    slots: ["sv01-001", "sv01-003", null, null], tray: ["sv02-002"] };
  const page = await openApp(env.browser, env.url, { hash: "classeurs",
    storage: { "pk.owned": { "sv01-001": true, "sv01-004": true, "sv02-002": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  const bs = page.locator(".bs");
  await bs.waitFor();
  assert.match(await bs.innerText(), /^1 carte à ranger\s+Les ranger$/, "seulement ce qu'il reste à faire");
  // Un seul bouton « Nouveau classeur » quand on a déjà des classeurs ; le bandeau global n'est plus répété
  assert.equal(await page.locator("[data-act=new]").count(), 1);
  assert.equal(await page.locator(".overview").isVisible(), false);
  assert.equal(await page.locator("aside.side").isVisible(), false, "pas de liste d'extensions à côté des classeurs");
  // « Les ranger » ouvre le rangement des cartes pas encore rangées ; « Un nouveau classeur » ouvre
  // la création d'un classeur avec ces cartes déjà choisies
  await bs.locator("[data-act=shelve]").click();
  const d = page.locator(".bd-shelve");
  await d.waitFor();
  assert.deepEqual(await d.locator(".bs-loose input").evaluateAll(l => l.map(i => i.dataset.id)), ["sv01-004"]);
  await d.locator('[data-target=""]').click();
  await d.locator("#shGo").click();
  await page.locator('#bwFoot [data-go="2"]').click();
  assert.equal(await page.locator('.bw-kind[data-kind="pick"]').getAttribute("aria-pressed"), "true");
  assert.deepEqual((await page.locator('.bw-pick[aria-pressed="true"]').evaluateAll(l => l.map(e => e.dataset.pick))).sort(), ["sv01-004"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur sur téléphone : toucher une carte montre ses actions à l'écran, sans défiler", async () => {
  const b = { id: "b1", name: "Test", cols: 3, rows: 3, sheets: 1, duplex: false, created: 1, updated: 1,
    slots: ["sv01-001", "sv01-004", null, null, null, null, null, null, null] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true, "sv01-004": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.bd-bar [data-act="edit"]').click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('.bd-pocket[data-slot="0"]').click();
  await page.locator(".bd-selbar").waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))));
  // Chaque action est entière dans l'écran et réellement touchable (pas sous la navigation du bas)
  // Mesure après stabilisation (deux images + animations finies) ; en cas d'échec, le message dit
  // où était le bouton et ce qui le recouvrait.
  const posee = () => page.evaluate(() => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() =>
    Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))).then(ok)))));
  const visibles = async () => {
    await posee();
    // Recherche ET mesure dans un même evaluate : un redessin d'arrière-plan (prix) remplace les boutons
    // entre la résolution d'un locator et sa mesure (boutons détachés, 0 × 0 — vu sous charge)
    const mes = await page.evaluate(() => [...document.querySelectorAll(".bd-selbar button")].map(el => {
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, haut = document.elementFromPoint(x, y);
      return { act: el.dataset.act, ok: r.top >= 0 && r.bottom <= innerHeight && el.contains(haut),
        info: `top ${Math.round(r.top)} bottom ${Math.round(r.bottom)} / ${innerHeight}, scrollY ${Math.round(scrollY)}, dessus : ${haut ? haut.outerHTML.slice(0, 80) : "rien"}` };
    }));
    const ko = mes.filter(m => !m.ok).map(m => `${m.act} — ${m.info}`).join(" | ");
    return { etat: mes.map(m => [m.act, m.ok]), ko };
  };
  let v = await visibles();
  assert.deepEqual(v.etat, [["sel-place", true], ["sel-tray", true], ["sel-move", true], ["sel-remove", true], ["sel-clear", true]], v.ko);
  // Pareil en mode « Déplacer » : l'annulation reste à portée
  await page.locator("[data-act=sel-place]").click();
  await page.locator(".bd-selbar.placing").waitFor();
  v = await visibles();
  assert.deepEqual(v.etat, [["sel-place-cancel", true]], v.ko);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("partage par lien : aperçu sur un autre appareil, copie ajoutée, lien abîmé refusé", async () => {
  const b = { id: "b1", name: "Mon Kanto", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, invested: 99,
    slots: ["sv01-001", "sv01-004", null, null] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.bd-tools [data-act="share"]').waitFor();
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: d => { window.__partage = d; return Promise.resolve(); } }));
  await page.locator('.bd-tools [data-act="share"]').click();
  const partage = await page.waitForFunction(() => window.__partage).then(h => h.jsonValue());
  assert.match(partage.text, /^Mon Kanto — 1\/2 cartes/);
  assert.match(await page.locator("#toast").innerText(), /montre les cartes du classeur et celles que tu possèdes/, "ce que révèle le lien est annoncé");
  const lien = new URL(partage.url);
  assert.match(lien.hash, /^#voir-z[A-Za-z0-9_-]+$/, "lien compressé, en base64url");
  assert.ok(!lien.hash.includes("99"), "le montant investi ne voyage pas");
  await page.context().close();

  // Un autre appareil, sans rien : aperçu puis copie
  const autre = await openApp(env.browser, env.url, { hash: lien.hash.slice(1), storage: { "pk.owned": { "sv01-004": true } } });
  await autre.setViewportSize({ width: 390, height: 844 });
  await autre.locator("#bdSharedTitle").waitFor();
  assert.equal(await autre.locator("#bdSharedTitle").innerText(), "Classeur partagé : Mon Kanto");
  assert.match(await autre.locator(".bd-shared").innerText(), /1 \/ 2 cartes dans la collection de la personne qui le partage/);
  assert.deepEqual(await ls(autre, "pk.binders") || {}, {}, "rien n'est ajouté sans le demander");
  await autre.locator("[data-act=add-shared]").click();
  await autre.locator(".bd-pocket[data-id]").first().waitFor();
  const recus = Object.values(await ls(autre, "pk.binders"));
  assert.equal(recus.length, 1);
  assert.notEqual(recus[0].id, "b1", "identifiant neuf");
  assert.deepEqual([recus[0].name, recus[0].cols, recus[0].rows, recus[0].slots], ["Mon Kanto", 2, 2, ["sv01-001", "sv01-004", null, null]]);
  assert.equal(recus[0].invested, null);
  assert.equal(await autre.evaluate(() => location.hash), "#classeur-" + recus[0].id);
  assert.deepEqual(autre.errors, []);

  // Lien abîmé : un message clair, rien d'ajouté
  await autre.evaluate(() => { location.hash = "voir-zAAAA"; });
  await autre.locator(".error[role=alert]").waitFor();
  assert.match(await autre.locator(".error[role=alert]").innerText(), /incomplet ou abîmé/);
  assert.equal(Object.keys(await ls(autre, "pk.binders")).length, 1);
  assert.deepEqual(autre.errors, []);
  await autre.context().close();
});

test("classeur reçu par lien : on le feuillette sans le copier, du point de vue du donneur", async () => {
  const B = require("../../js/binder.js");
  const b = B.normalize({ id: "b1", name: "Recto verso", cols: 2, rows: 2, sheets: 2, duplex: true,
    slots: ["sv01-001", "sv01-004", null, null, "sv01-002", null, null, null, null, null, null, null, "sv01-003"] });
  const code = "j" + B.toB64u(new TextEncoder().encode(JSON.stringify(B.shareData(b, id => id === "sv01-001"))));
  // Le lecteur possède sv01-004 : peu importe, on voit ce que le DONNEUR a
  const page = await openApp(env.browser, env.url, { hash: "voir-" + code, storage: { "pk.owned": { "sv01-004": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#bdSharedView .bd-page").waitFor();
  const poches = () => page.locator("#bdSharedView .bd-pocket[data-id]").evaluateAll(l => l.map(p => [p.dataset.id, p.classList.contains("own"), p.getAttribute("role")]));
  assert.deepEqual(await poches(), [["sv01-001", true, "img"], ["sv01-004", false, "img"]], "page 1 : état du donneur, en lecture seule");
  assert.equal(await page.locator("#bdSharedView [role=status]").innerText(), "Page 1 sur 4");
  assert.equal(await page.locator('button[data-face="-1"]').isDisabled(), true);
  // Page suivante, au clavier : le focus reste sur la flèche utilisable
  await page.locator('button[data-face="1"]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.locator("#bdSharedView [role=status]").innerText(), "Page 2 sur 4");
  assert.deepEqual(await poches(), [["sv01-002", false, "img"]]);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.face), "1", "le clavier reste sur « Page suivante »");
  // Toucher la page ne la tourne pas : seules les flèches le font (la page porte aussi un data-face)
  await page.locator("#bdSharedView .bd-page").click();
  assert.equal(await page.locator("#bdSharedView [role=status]").innerText(), "Page 2 sur 4");
  // En bout de classeur, le clavier passe sur la flèche encore utilisable
  await page.locator('button[data-face="1"]').focus();
  await page.keyboard.press("Enter"); await page.keyboard.press("Enter");
  assert.equal(await page.locator("#bdSharedView [role=status]").innerText(), "Page 4 sur 4");
  assert.deepEqual(await poches(), [["sv01-003", false, "img"]]);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.face), "-1", "focus reporté sur « Page précédente »");
  // Rien n'est écrit tant qu'on ne demande pas de copie
  assert.deepEqual(await ls(page, "pk.binders") || {}, {});
  assert.equal(await page.locator(".bd-pocket[tabindex]").count(), 0, "pas de pochette actionnable");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("assistant de classeur : chercher une extension ou une carte sans accents", async () => {
  const meta = (id, name) => ({ name, set: "Écarlate et Violet", setId: "sv01", n: id.split("-")[1], img: null });
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator(".bl-empty [data-act=new]").click();
  await page.locator('#bwFoot [data-go="2"]').click();
  // Une extension : « evolutions » trouve « Évolutions à Paldea »
  await page.locator('.bw-kind[data-kind="set"]').click();
  await page.locator("#bwSetQ").fill("evolutions");
  await page.waitForFunction(() => document.querySelectorAll(".bw-set").length === 1);
  assert.deepEqual(await page.locator(".bw-set").evaluateAll(l => l.map(b => b.dataset.set)), ["sv02"]);
  // Des cartes choisies : « salameche » trouve Salamèche
  await page.locator('.bw-kind[data-kind="pick"]').click();
  await page.locator("#bwPickQ").fill("salameche");
  await page.waitForFunction(() => document.querySelectorAll(".bw-pick").length === 1);
  assert.deepEqual(await page.locator(".bw-pick").evaluateAll(l => l.map(b => b.dataset.pick)), ["sv01-002"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("dupliquer un classeur copie ses photos ; supprimer la copie retire toutes les siennes, l'original reste intact", async () => {
  const b = { id: "b1", name: "Photos", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1,
    slots: ["sv01-001", null, null, null], tray: [] };
  const page = await openApp(env.browser, env.url, { hash: "classeur-b1", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.evaluate(() => { for(const s of ["cover", "bg", "p0"]) localStorage.setItem("pk.binderImg.b1." + s, JSON.stringify("data:image/png;base64,AAA" + s)); });
  const photos = id => page.evaluate(i => Object.keys(localStorage).filter(k => k.startsWith("pk.binderImg." + i + ".")).sort(), id);
  await page.locator('[data-act="more"]').click();
  await page.locator('[data-act="dup"]').click();
  await page.locator("#toast", { hasText: "Classeur dupliqué" }).waitFor();
  const copie = await page.evaluate(() => location.hash.replace("#classeur-", ""));
  assert.notEqual(copie, "b1");
  assert.deepEqual((await photos(copie)).map(k => k.split(".").pop()), ["bg", "cover", "p0"], "les trois photos suivent la copie");
  assert.equal(await page.evaluate(i => localStorage.getItem("pk.binderImg." + i + ".p0"), copie), JSON.stringify("data:image/png;base64,AAAp0"));
  // Supprimer la copie : toutes ses photos partent (pages comprises), celles de l'original restent
  page.on("dialog", d => d.accept());
  await page.locator('[data-act="more"]').click();
  await page.locator('[data-act="delete"]').click();
  await page.waitForFunction(() => location.hash === "#classeurs");
  assert.deepEqual(await photos(copie), []);
  assert.deepEqual((await photos("b1")).map(k => k.split(".").pop()), ["bg", "cover", "p0"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("couverture et fond en photo : ils s'affichent vraiment (liste des classeurs et classeur ouvert)", async () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const b = { id: "b1", name: "Photos", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, bg: "img",
    slots: ["sv01-001", null, null, null], tray: [] };
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } },
    prepare: async ctx => { await ctx.addInitScript(u => { localStorage.setItem("pk.binderImg.b1.cover", u); localStorage.setItem("pk.binderImg.b1.bg", u); }, png); } });
  await page.setViewportSize({ width: 1280, height: 900 });
  // La liste peut se redessiner après son premier affichage : on attend une couverture qui porte la photo
  const photo = sel => page.waitForFunction(s => [...document.querySelectorAll(s)]
    .some(e => /^url\("data:image\/png;base64,/.test(getComputedStyle(e).backgroundImage)), sel, { timeout: 5000 });
  await page.locator(".bl-cover").first().waitFor();
  await photo(".bl-cover");
  await page.evaluate(() => { location.hash = "classeur-b1"; });
  await page.locator(".bd-stage").waitFor();
  await photo(".bd-stage");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("photo de classeur : une valeur de stockage piégée n'injecte aucun style", async () => {
  const piege = "data:image/png;base64,AAAA&#39;);background:red;a:url(&#39;";
  const b = { id: "b1", name: "Piège", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, bg: "img", color: "#243549",
    slots: [null, null, null, null], tray: [] };
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: { "pk.binders": { b1: b } },
    prepare: async ctx => { await ctx.addInitScript(u => { for(const k of ["cover", "bg"]) localStorage.setItem("pk.binderImg.b1." + k, u); }, piege); } });
  await page.locator(".bl-cover").first().waitFor();
  await new Promise(r => setTimeout(r, 300));
  const rouge = sel => page.evaluate(s => [...document.querySelectorAll(s)].some(e => getComputedStyle(e).backgroundColor === "rgb(255, 0, 0)"), sel);
  assert.equal(await rouge(".bl-cover"), false, "couverture : pas de fond rouge injecté");
  await page.evaluate(() => { location.hash = "classeur-b1"; });
  await page.locator(".bd-stage").waitFor();
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await rouge(".bd-stage"), false, "scène : pas de fond rouge injecté");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("lien de partage ajouté deux fois : une seule copie ; un homonyme différent devient « (2) » ; le message ne compte pas le bac", async () => {
  const B = require("../../js/binder.js");
  const b = B.normalize({ id: "b1", name: "Mon Kanto", cols: 2, rows: 2, sheets: 1, duplex: false, slots: ["sv01-001", "sv01-004", null, null] });
  const code = "j" + B.toB64u(new TextEncoder().encode(JSON.stringify(B.shareData(b, id => id === "sv01-001"))));
  // Un homonyme différent existe déjà sur l'appareil
  const homonyme = { id: "h1", name: "Mon Kanto", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, slots: ["sv01-002", null, null, null] };
  const page = await openApp(env.browser, env.url, { hash: "voir-" + code, storage: { "pk.binders": { h1: homonyme } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("[data-act=add-shared]").click();
  await page.locator("#toast", { hasText: "Copie ajoutée : « Mon Kanto (2) »" }).waitFor();
  assert.equal(Object.keys(await ls(page, "pk.binders")).length, 2);
  const copie = await page.evaluate(() => location.hash.replace("#classeur-", ""));
  // Le même lien rouvert puis « Ajouter » : pas de deuxième copie, on ouvre celle qu'on a
  await page.evaluate(c => { location.hash = "voir-" + c; }, code);
  await page.locator("[data-act=add-shared]").click();
  await page.locator("#toast", { hasText: "Tu as déjà ce classeur : « Mon Kanto (2) »" }).waitFor();
  assert.equal(await page.evaluate(() => location.hash), "#classeur-" + copie);
  assert.equal(Object.keys(await ls(page, "pk.binders")).length, 2, "toujours deux classeurs");
  // Le message de partage compte comme le lien : sans le bac
  await page.evaluate(() => {
    const bs = JSON.parse(localStorage.getItem("pk.binders"));
    for(const x of Object.values(bs)) if(x.name === "Mon Kanto (2)") x.tray = ["sv01-003"];
    localStorage.setItem("pk.binders", JSON.stringify(bs));
  });
  await page.reload();
  await page.locator('.bd-tools [data-act="share"]').waitFor();
  await page.evaluate(() => Object.defineProperty(navigator, "share", { configurable: true, value: d => { window.__partage = d; return Promise.resolve(); } }));
  await page.locator('.bd-tools [data-act="share"]').click();
  const partage = await page.waitForFunction(() => window.__partage).then(h => h.jsonValue());
  assert.match(partage.text, /^Mon Kanto \(2\) — 0\/2 cartes/, "2 cartes rangées, le bac n'est pas compté");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
