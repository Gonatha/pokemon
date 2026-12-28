// Tests de bout en bout (navigateur Chromium via Playwright) — lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");
const { FakeServer } = require("./fake-server");

const ALICE = "aaaaaaaa-0000-0000-0000-000000000001";
const BOB = "bbbbbbbb-0000-0000-0000-000000000002";
const meta = (id, name) => ({ name, set: "Écarlate et Violet", setId: id.split("-")[0], n: id.split("-")[1], img: null });

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("prix corrigé dans la fiche : gardé en fermant la fiche ou par Entrée, sans bouton ; champ vide : rien d'effacé", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  const ouvrir = async () => {
    await page.locator('[data-open="sv01-001"]').first().click();
    await page.locator("#dlg .price-main").waitFor();
    if(!await page.locator("#myPrice").isVisible()) await page.locator('#dlg details[data-k="own"] > summary').click();
  };
  const custom = async () => (await ls(page, "pk.custom") || {})["sv01-001"];
  // Taper puis fermer par « × » (un seul toucher) : avant, le prix était perdu sans un mot
  await ouvrir();
  await page.locator("#myPrice").fill("4.5");
  await page.locator("#dlg .close").click();
  assert.equal(await page.locator("#dlg").isVisible(), false, "le toucher sur « × » ferme bien la fiche");
  assert.equal(await custom(), 4.5);
  // Entrée : enregistré, et la fiche le montre
  await ouvrir();
  await page.locator("#myPrice").fill("3");
  await page.locator("#myPrice").press("Enter");
  await page.locator("#myPriceClear").waitFor();
  assert.equal(await custom(), 3);
  assert.match(await page.locator("#dlg .price-main").innerText(), /3,00\s*€[\s\S]*mon prix/);
  // Champ vidé puis fermé (Échap) : le prix gardé n'est pas effacé
  await page.locator("#myPrice").fill("");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await custom(), 3, "rien d'effacé");
  // Fermer SANS rien taper ne réécrit pas le prix : changé ailleurs entre-temps (autre onglet), il n'est pas écrasé
  await ouvrir();
  await page.evaluate(() => { const c = JSON.parse(localStorage.getItem("pk.custom")); c["sv01-001"] = 5; localStorage.setItem("pk.custom", JSON.stringify(c)); custom["sv01-001"] = 5; });
  await page.locator("#myPrice").focus();
  await page.locator("#dlg .close").click();
  await page.waitForTimeout(300);   // l'événement « close » d'un dialogue arrive après coup
  assert.equal(await custom(), 5, "avant ce garde-fou : l'ancienne valeur affichée (3) revenait");
  // Quitter le champ enregistre et montre aussitôt « Revenir au prix du marché »
  await ouvrir();
  await page.locator("#myPrice").fill("2");
  await page.locator("#myPrice").blur();
  assert.equal(await custom(), 2);
  await page.locator("#myPriceClear").click();
  assert.equal(await custom(), undefined, "revenu au prix du marché");
  await page.locator("#dlg .close").click();
  // Virgule lue comme une virgule quelle que soit la langue ; saisie illisible : message, rien de changé
  await ouvrir();
  await page.locator("#myPrice").fill("4,50");
  await page.locator("#myPrice").press("Enter");
  await page.locator("#myPriceClear").waitFor();
  assert.equal(await custom(), 4.5);
  assert.equal(await page.locator("#myPrice").inputValue(), "4,5", "réaffiché avec une virgule");
  await page.locator("#myPrice").fill("4,,5");
  await page.locator("#myPrice").blur();
  assert.match(await page.locator("#toast").innerText(), /Montant non compris/);
  assert.equal(await custom(), 4.5, "rien de changé");
  await page.locator("#dlg .close").click();
  await page.waitForTimeout(300);
  // Le bouton marche toujours, un seul message
  await ouvrir();
  await page.locator("#myPrice").fill("6");
  await page.locator("#myPriceSave").click();
  await page.locator("#myPriceClear").waitFor();
  assert.equal(await custom(), 6);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("extension : fiche → toutes les cartes du Pokémon → Précédent rend la recherche et la position", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  // Une page haute (extension de 200 cartes) : une cale sous la grille
  await page.evaluate(() => { const d = document.createElement("div"); d.style.height = "3000px"; document.body.append(d); });
  await page.locator('.card[data-id="sv01-004"]').evaluate(e => { e.scrollIntoView({ block: "start" }); scrollBy(0, -120); });
  await page.waitForTimeout(400);
  const avant = await page.locator('.card[data-id="sv01-004"]').evaluate(e => e.getBoundingClientRect().top);
  await page.locator('[data-open="sv01-004"]').first().click();
  await page.locator('#dlg a[data-explore]').first().click();
  await page.waitForFunction(() => /^#(pokemon|illustr)/.test(location.hash));
  await page.locator("#grid .card").first().waitFor();
  await page.goBack();
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.waitForTimeout(400);
  const apres = await page.locator('.card[data-id="sv01-004"]').evaluate(e => e.getBoundingClientRect().top);
  assert.ok(Math.abs(apres - avant) < 4, `même carte au même endroit : ${apres} au lieu de ${avant} (avant : en haut)`);
  // La recherche revient aussi
  await page.locator("#q").fill("dracau");
  await page.locator('[data-open="sv01-004"]').first().click();
  await page.locator('#dlg a[data-explore]').first().click();
  await page.waitForFunction(() => /^#(pokemon|illustr)/.test(location.hash));
  await page.goBack();
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.locator("#q").inputValue(), "dracau", "avant : recherche effacée");
  assert.notEqual(await page.evaluate(() => document.activeElement?.id), "q", "pas de clavier");
  // Recherche vidée ensuite, puis aller-retour : elle ne revient pas (testeur)
  await page.locator("#q").fill("");
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.goBack();
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.locator("#q").inputValue(), "", "la recherche effacée ne revient pas");
  // Un lien neuf vers l'extension (pas Précédent) : en haut, recherche vide
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.locator("#q").inputValue(), "");
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("état de chaque exemplaire : les doubles prennent l'état du 1er par défaut", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator('input[data-own="sv01-001"]').check();
  await page.locator('[data-open="sv01-001"]').first().click();
  assert.equal(await page.locator("#mCopies").isHidden(), true, "pas de liste avec un seul exemplaire");
  // L'état se choisit avec des pastilles colorées ; les explications restent repliées
  await page.locator('#mC [data-c="NM"]').waitFor();
  assert.equal(await page.locator("#mC .cpill").count(), 8, "Non précisé + 7 états");
  await page.locator('#mC [data-c="NM"]').click();
  assert.equal(await page.locator("#mCDesc").isVisible(), false, "explications cachées par défaut");
  assert.equal(await page.locator(".cond-guide").isVisible(), false, "guide caché aussi");
  // … et s'affichent seulement si l'utilisateur le demande
  await page.locator(".cond-help summary").click();
  assert.match(await page.locator("#mCDesc").innerText(), /Near Mint · Quasi neuve[\s\S]*100 % du prix/);
  assert.equal(await page.locator(".cond-guide dt").count(), 7, "guide des 7 états");
  await page.locator('#mine [data-step="q"][data-d="1"]').click();
  await page.locator('#mine [data-step="q"][data-d="1"]').click();
  // Deux doubles, « comme le 1er » par défaut : la liste est repliée en un résumé
  assert.equal(await page.locator("#mCopies .cond-pick").count(), 0, "pas de choix tant que tous suivent le 1er");
  assert.match(await page.locator("#mCopies").innerText(), /2 doubles[\s\S]*comme le 1er \(NM\)/);
  assert.deepEqual(await ls(page, "pk.items"), { "sv01-001": { q: 3, c: "NM", t: 0 } });
  await page.locator("#mCopies [data-detail]").click();
  const picked = () => page.locator("#mCopies .cond-pick input:checked").evaluateAll(l => l.map(s => s.value));
  assert.deepEqual(await picked(), ["=", "="]);
  assert.equal(await page.evaluate(() => document.activeElement.closest(".cond-pick")?.dataset.i), "1", "le focus va au 1er double");
  // Le 3e est abîmé ; puis le 1er change : le 2e suit, le 3e garde son état
  await page.locator('#mCopies .cond-pick[data-i="2"] [data-c="PL"]').click();
  await page.locator('#mC [data-c="EX"]').click();
  assert.match(await page.locator("#mCDesc").innerText(), /85 % du prix/);
  assert.deepEqual(await ls(page, "pk.items"), { "sv01-001": { q: 3, c: "EX", t: 0, x: [null, "PL"] } });
  // Fiche rouverte avec un double différent : elle s'ouvre dépliée, et remettre ce double
  // « comme le 1er » ne replie pas la liste sous le curseur
  await page.locator("#dlg .close").click();
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator('#mCopies .cond-pick[data-i="2"]').waitFor({ timeout: 5000 });
  assert.equal(await page.locator("#mCopies .cond-pick").count(), 2, "dépliée à l'ouverture");
  assert.deepEqual(await picked(), ["=", "PL"]);
  await page.locator('#mCopies .cond-pick[data-i="2"] [data-c="="]').click();
  assert.equal(await page.locator("#mCopies .cond-pick").count(), 2, "toujours dépliée");
  assert.equal(await page.evaluate(() => document.activeElement.closest(".cond-pick")?.dataset.i), "2", "le focus reste sur le choix");
  await page.locator('#mCopies .cond-pick[data-i="2"] [data-c="PL"]').click();
  await page.locator('#mine [data-step="t"][data-d="1"]').click();
  assert.equal(await page.locator('#mCopies .copy').nth(1).locator(".tag.trade").count(), 1, "le dernier est à l'échange");
  // Tout remettre comme le 1er
  await page.locator("#mCopies [data-same]").click();
  assert.deepEqual(await ls(page, "pk.items"), { "sv01-001": { q: 3, c: "EX", t: 1 } });
  assert.equal(await page.locator("#mCopies .cond-pick").count(), 0, "replié à nouveau");
  assert.match(await page.locator("#mCopies").innerText(), /1 à l'échange/);
  // Un exemplaire ajouté pendant que la liste est dépliée est mis en évidence
  await page.locator("#mCopies [data-detail]").click();
  await page.locator('#mine [data-step="q"][data-d="1"]').click();
  assert.deepEqual(await page.locator("#mCopies .copy.new .cond-pick").evaluateAll(l => l.map(s => s.dataset.i)), ["3"]);
  await page.close();
});

test("proposer tous mes doubles : confirmation avec les chiffres, 1 exemplaire gardé", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Évoli"), "sv01-003": meta("sv01-003", "Mew") },
    "pk.items": { "sv01-001": { q: 3, c: "NM", t: 0, x: [null, "PL"] }, "sv01-002": { q: 2, c: "", t: 1 }, "sv01-003": { q: 2, c: "", t: 0 } } } });
  await page.locator("#offerAll").waitFor();
  assert.match(await page.locator(".spare-box").innerText(), /2 cartes en double ne sont pas encore proposées[\s\S]*3 exemplaires/);
  const messages = [];
  // Refus : rien ne change
  page.once("dialog", d => { messages.push(d.message()); d.dismiss(); });
  await page.locator("#offerAll").click();
  assert.deepEqual((await ls(page, "pk.items"))["sv01-003"], { q: 2, c: "", t: 0 });
  assert.match(messages[0], /3 exemplaires en double, sur 2 cartes/);
  assert.match(messages[0], /1 exemplaire de chaque carte/);
  assert.match(messages[0], /sur cet appareil/, "dit qui verra la liste");
  // Acceptation : t = q-1, états conservés, encart disparu, cartes listées
  page.once("dialog", d => d.accept());
  await page.locator("#offerAll").click();
  await page.locator('.tradecard[data-id="sv01-003"]').waitFor();
  assert.deepEqual(await ls(page, "pk.items"), {
    "sv01-001": { q: 3, c: "NM", t: 2, x: [null, "PL"] }, "sv01-002": { q: 2, c: "", t: 1 }, "sv01-003": { q: 2, c: "", t: 1 } });
  assert.equal(await page.locator("#offerAll").count(), 0);
  assert.equal(await page.locator(".tradecard").count(), 3);
  await page.close();
});

test("fiche carte : prix compté en tête, détails repliés et mémorisés", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  assert.match(await page.locator("#dlg .price-main").innerText(), /^[\d,]+\s*€\s+moyenne 30 jours/);
  assert.match(await page.locator("#dlg .price-line").innerText(), /Cardmarket · tendance [\d,]+\s*€/);
  // Replié par défaut : tableaux et saisie cachés
  for(const k of ["own", "cm", "tp"]) assert.equal(await page.locator(`#dlg details[data-k="${k}"]`).getAttribute("open"), null, k);
  assert.equal(await page.locator("#dlg .ptable").first().isVisible(), false);
  // Corriger le prix : le bloc reste ouvert après l'enregistrement, et le prix compté suit
  await page.locator('#dlg details[data-k="own"] > summary').click();
  await page.locator("#myPrice").fill("7.5");
  await page.locator("#myPriceSave").click();
  await page.locator("#myPriceClear").waitFor();
  assert.notEqual(await page.locator('#dlg details[data-k="own"]').getAttribute("open"), null);
  assert.match(await page.locator("#dlg .price-main").innerText(), /7,50\s*€[\s\S]*mon prix/);
  // Un détail déplié le reste d'une carte à l'autre
  await page.locator('#dlg details[data-k="cm"] > summary').click();
  assert.equal(await page.locator("#dlg .ptable").first().isVisible(), true);
  await page.locator("#dlg .close").click();
  await page.locator('[data-open="sv01-002"]').first().click();
  await page.locator('#dlg details[data-k="cm"][open]').waitFor();
  assert.equal(await page.locator('#dlg details[data-k="own"]').getAttribute("open"), null, "pas de prix perso ici");
  await page.close();
});

test("recherche manuelle : hors ligne, on le dit au lieu de « aucune carte trouvée »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  // Caméra qui échoue tard (comme sur un téléphone qui demande l'autorisation, ou une CI lente) :
  // son message ne doit pas effacer le résultat de la recherche
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () =>
    new Promise((_, ko) => setTimeout(() => ko(Object.assign(new Error("lent"), { name: "NotFoundError" })), 1500)); });
  // Plus de réseau vers l'API des cartes (comme le service worker hors ligne : Response.error())
  await page.route("https://api.tcgdex.net/**/cards?**", route => route.abort());
  await page.locator("#scanBtn").click();
  const out = page.locator("#scanDlg .scan-out");
  for(const q of ["Dracaufeu", "025/165"]){
    await page.locator("#scanQ").fill(q);
    await page.locator("#scanQ").press("Enter");
    await out.getByText("Pas de connexion").waitFor({ timeout: 5000 });
    assert.doesNotMatch(await out.innerText(), /Aucune carte trouvée/, q);
  }
  await page.waitForTimeout(1800);   // la caméra a échoué entre-temps
  assert.match(await out.innerText(), /Pas de connexion/, "le message de la caméra n'a pas effacé la recherche");
  // Réseau revenu : une recherche sans résultat le dit, avec des exemples
  await page.unroute("https://api.tcgdex.net/**/cards?**");
  await page.locator("#scanQ").fill("Zzzxqw");
  await page.locator("#scanQ").press("Enter");
  await out.getByText("Aucune carte trouvée").waitFor({ timeout: 5000 });
  assert.match(await out.innerText(), /025\/165[\s\S]*Dracaufeu/);
  assert.equal(await out.getAttribute("aria-live"), "polite", "message annoncé aux lecteurs d'écran");
  await page.close();
});

test("premier lancement : l'accueil dit quoi faire, puis s'efface dès la première carte", async () => {
  const page = await openApp(env.browser, env.url, {});
  const start = page.locator(".start");
  await start.waitFor();
  assert.match(await start.innerText(), /Commence ta collection[\s\S]*« Je l'ai »[\s\S]*restent sur cet appareil/);
  // « Scanner une carte » ouvre le scanner
  await page.locator("#startScan").click();
  await page.locator("#scanQ").waitFor();
  await page.keyboard.press("Escape");
  // « Ouvrir <extension> » mène à l'extension, où l'on coche une carte
  await page.locator(".start a.btn").click();
  await page.locator('input[data-own]').first().waitFor();
  await page.locator('input[data-own]').first().check();
  // Retour à l'accueil : plus d'encart de démarrage
  await page.evaluate(() => { location.hash = ""; });
  await page.locator(".shelf").first().waitFor();
  assert.equal(await page.locator(".start").count(), 0);
  assert.deepEqual(page.errors || [], []);
  await page.close();
});

test("échanges vides : on dit quoi faire et on mène à la collection", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges" });
  const vide = page.locator("#main .empty");
  await vide.waitFor();
  assert.match(await vide.innerText(), /aucune carte à l'échange[\s\S]*plusieurs exemplaires[\s\S]*«\s?Prêt à échanger\s?»/);
  await vide.locator("a.btn", { hasText: "Ouvrir ma collection" }).click();
  await page.locator(".all-sets").waitFor();
  // « Ce qu'il me manque », même principe
  await page.evaluate(() => { location.hash = "echanges/manque"; });
  await page.locator("#main .empty", { hasText: "aucune carte" }).waitFor();
  assert.match(await page.locator("#main .empty").innerText(), /Coche celles que tu possèdes/);
  await page.locator("#main .empty a.btn").click();
  await page.locator(".all-sets").waitFor();
  assert.deepEqual(page.errors || [], []);
  await page.close();
});

test("sans compte : cocher des cartes, doubles et cartes manquantes", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  assert.equal(await page.locator("#accountBtn").isHidden(), true, "pas de bouton compte sans configuration");
  await page.locator('input[data-own="sv01-001"]').check();
  await page.locator('input[data-own="sv01-002"]').check();
  // Fiche : 2 exemplaires, 1 à échanger
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator('#mine [data-step="q"][data-d="1"]').click();
  await page.locator('#mine [data-step="t"][data-d="1"]').click();
  assert.deepEqual(await ls(page, "pk.items"), { "sv01-001": { q: 2, c: "", t: 1 } });
  await page.locator("#dlg .close").click();

  await page.locator("#tradeBtn").click();
  await page.locator("h1", { hasText: "Mes cartes à échanger" }).waitFor();
  assert.equal(await page.locator(".tabs a").count(), 2, "sans cloud : onglets Doubles et Manquantes seulement");
  await page.locator(".tabs a", { hasText: "Ce qu'il me manque" }).click();
  await page.locator("h1", { hasText: "Ce qu'il me manque" }).waitFor();
  const missing = await page.locator(".setgroup .card").evaluateAll(els => els.map(e => e.dataset.id));
  assert.deepEqual(missing, ["sv01-003", "sv01-004"], "seulement l'extension commencée");
  // Carte prioritaire puis exclusion de l'extension
  await page.locator('[data-prio="sv01-004"]').click();
  assert.deepEqual(await ls(page, "pk.wantPrefs"), { priority: { "sv01-004": true } });
  await page.locator('[data-exclude="sv01"]').click();
  await page.locator("[data-include=\"sv01\"]").waitFor();
  assert.equal(await page.locator(".setgroup .card").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("synchro : la collection en ligne et celle de l'appareil sont fusionnées carte par carte", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const t = Date.now() - 60_000;
  // En ligne (autre appareil) : sv02-001 cochée et sv01-002 décochée récemment
  fake.collections.set(ALICE, { v: 2, owned: { "sv02-001": true }, items: {}, custom: {}, ownedMeta: { "sv02-001": meta("sv02-001", "Évoli") },
    prefs: {}, stamps: { "sv02-001": t, "sv01-002": t }, updatedAt: t });
  // Sur cet appareil : sv01-001 cochée après, sv01-002 cochée avant sa suppression ailleurs
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") },
    "pk.stamps": { "sv01-001": t + 1000, "sv01-002": t - 1000 },
    "pk.cloudMeta": { updatedAt: t + 1000 },
  } });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready);
  assert.deepEqual(Object.keys(await ls(page, "pk.owned")).sort(), ["sv01-001", "sv02-001"]);
  assert.deepEqual(Object.keys(fake.collections.get(ALICE).owned).sort(), ["sv01-001", "sv02-001"], "le résultat est renvoyé en ligne");
  // Une modification locale est datée puis envoyée
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator('input[data-own="sv02-002"]').check();
  await page.waitForFunction(() => true);
  await new Promise(r => setTimeout(r, 2200));
  assert.equal(fake.collections.get(ALICE).owned["sv02-002"], true);
  assert.equal(typeof fake.collections.get(ALICE).stamps["sv02-002"], "number");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("inscription par e-mail et mot de passe : informations privées et pseudo demandés, puis connexion", async () => {
  const fake = new FakeServer();
  fake.setProfile("cccccccc-0000-0000-0000-000000000003", { pseudo: "Pris" });
  const page = await openApp(env.browser, env.url, { fake, storage: { "pk.owned": { "sv01-001": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu") } } });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready);
  await page.locator("#accountBtn").click();
  await page.locator('#authForm [name="password"]').waitFor();
  await page.locator('[data-mode="signup"]').click();
  const f = page.locator("#authForm");
  await f.locator('[name="first_name"]').fill("Léa");
  await f.locator('[name="last_name"]').fill("Durand");
  await f.locator('[name="birth_date"]').fill("2011-06-02");
  await f.locator('[name="pseudo"]').fill("Lea_D");
  await f.locator('[name="email"]').fill("lea@example.test");
  await f.locator('[name="password"]').fill("motdepasse1");
  await f.locator('[name="password2"]').fill("motdepasse2");
  await f.locator('button[type="submit"]').click();
  await page.locator("#acMsg", { hasText: "pas identiques" }).waitFor();
  assert.equal(fake.users.size, 0, "rien n'est créé tant que le formulaire est invalide");
  await f.locator('[name="password2"]').fill("motdepasse1");
  await f.locator('button[type="submit"]').click();
  await page.waitForFunction(() => Cloud.user && Cloud.profile && !document.querySelector("#dlg").open);
  const id = await page.evaluate(() => Cloud.user.id);
  assert.deepEqual(fake.details.get(id), { first_name: "Léa", last_name: "Durand", birth_date: "2011-06-02" });
  assert.equal(fake.profiles.get(id).pseudo, "Lea_D");
  assert.equal(fake.collections.get(id).owned["sv01-001"], true, "la collection de l'appareil est sauvegardée dès l'inscription");
  assert.match(await page.locator("#accountBtn").innerText(), /Lea_D/);

  // Déconnexion, puis connexion : mauvais mot de passe refusé, bon mot de passe accepté
  await page.locator("#accountBtn").click();
  await page.locator("#acOut").click();
  await page.waitForFunction(() => !Cloud.user);
  await page.locator("#accountBtn").click();
  await page.locator('#authForm [name="email"]').fill("lea@example.test");
  await page.locator('#authForm [name="password"]').fill("faux");
  await page.locator('#authForm button[type="submit"]').click();
  await page.locator("#acMsg", { hasText: "E-mail ou mot de passe incorrect" }).waitFor();
  await page.locator('#authForm [name="password"]').fill("motdepasse1");
  await page.locator('#authForm button[type="submit"]').click();
  await page.waitForFunction(() => Cloud.user && Cloud.profile && Cloud.profile.pseudo === "Lea_D");
  assert.equal(await page.locator("#dlg").evaluate(d => d.open), false, "profil complet : rien à compléter");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("priorités : une étoile posée avant de se connecter s'ajoute à celles du compte ; une étoile retirée ne revient pas", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const avant = Date.now() - 86400000;
  fake.collections.set(ALICE, { v: 2, owned: {}, items: {}, custom: {}, ownedMeta: {},
    prefs: { wantPrefs: { priority: { "sv01-001": true, "sv01-002": true }, excluded: ["sv02"] } },
    stamps: { "#wantPrefs": avant }, updatedAt: avant });
  // Appareil neuf, pas encore connecté : une étoile sur Carapuce
  const page = await openApp(env.browser, env.url, { fake, hash: "set-sv01" });
  await page.locator('[data-open="sv01-003"]').first().click();
  await page.locator("#dlgPrio").click();
  await page.locator('#dlgPrio[aria-pressed="true"]').waitFor();
  await page.locator("#dlg .close").click();
  // Connexion
  await page.locator("#accountBtn").click();
  await page.locator('#authForm [name="email"]').fill("alice@example.test");
  await page.locator('#authForm [name="password"]').fill("secret-pass");
  await page.locator('#authForm button[type="submit"]').click();
  await page.waitForFunction(() => Cloud.user && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  const attendu = { priority: { "sv01-001": true, "sv01-002": true, "sv01-003": true }, excluded: ["sv02"] };
  assert.deepEqual(await ls(page, "pk.wantPrefs"), attendu, "les trois étoiles et l'extension exclue, sur l'appareil");
  assert.deepEqual(fake.collections.get(ALICE).prefs.wantPrefs, attendu, "… et dans le cloud");
  // Retrait d'une étoile : un second appareil, déjà ouvert avec l'ancien état, ne la fait pas revenir
  const autre = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01", storage: {
    "pk.wantPrefs": { priority: { "sv01-001": true, "sv01-002": true }, excluded: ["sv02"] } } });
  await autre.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlgPrio").click();
  await page.locator('#dlgPrio[aria-pressed="false"]').waitFor();
  await page.evaluate(() => Cloud.sync());
  await autre.evaluate(() => Cloud.sync());
  await page.evaluate(() => Cloud.sync());
  const apres = { priority: { "sv01-002": true, "sv01-003": true }, excluded: ["sv02"] };
  assert.deepEqual(fake.collections.get(ALICE).prefs.wantPrefs, apres);
  assert.deepEqual(await ls(autre, "pk.wantPrefs"), apres, "l'autre appareil reçoit le retrait");
  assert.deepEqual(await ls(page, "pk.wantPrefs"), apres);
  assert.deepEqual(page.errors, []);
  assert.deepEqual(autre.errors, []);
  await page.context().close(); await autre.context().close();
});

test("appareil neuf : ce qui est coché avant de se connecter n'écrase pas le détail des cartes du compte", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const avant = Date.now() - 86400000;
  fake.collections.set(ALICE, { v: 2, owned: { "sv01-001": true }, items: { "sv01-001": { q: 5, c: "NM", t: 2 } }, custom: { "sv01-001": 40 },
    ownedMeta: {}, prefs: {}, stamps: { "sv01-001": avant, "$sv01-001": avant }, updatedAt: avant });
  // Téléphone neuf, pas encore connecté : Pikachu (déjà au compte) et Carapuce cochés
  const page = await openApp(env.browser, env.url, { fake, hash: "set-sv01" });
  await page.locator('input[data-own="sv01-001"]').check();
  await page.locator('input[data-own="sv01-003"]').check();
  await page.locator("#accountBtn").click();
  await page.locator('#authForm [name="email"]').fill("alice@example.test");
  await page.locator('#authForm [name="password"]').fill("secret-pass");
  await page.locator('#authForm button[type="submit"]').click();
  await page.waitForFunction(() => Cloud.user && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  const items = await ls(page, "pk.items");
  assert.deepEqual(items["sv01-001"], { q: 5, c: "NM", t: 2 }, "les 5 exemplaires NM, 2 à échanger, du compte");
  assert.equal((await ls(page, "pk.custom"))["sv01-001"], 40);
  assert.equal((await ls(page, "pk.owned"))["sv01-003"], true, "Carapuce, ajoutée ici, reste");
  const nuage = fake.collections.get(ALICE);
  assert.deepEqual(nuage.items["sv01-001"], { q: 5, c: "NM", t: 2 }, "rien d'écrasé dans le cloud");
  assert.equal(nuage.custom["sv01-001"], 40);
  assert.equal(nuage.owned["sv01-003"], true);
  assert.equal((await ls(page, "pk.cloudMeta")).syncedWith, ALICE, "les synchros suivantes sont normales");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("première synchro après connexion : interrompue puis reprise à la réouverture, elle cède encore ; une saisie après la fusion n'est pas annulée par un envoi raté", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const avant = Date.now() - 86400000;
  fake.collections.set(ALICE, { v: 2, owned: { "sv01-001": true }, items: { "sv01-001": { q: 5, c: "NM", t: 2 } }, custom: {},
    ownedMeta: {}, prefs: {}, stamps: { "sv01-001": avant }, updatedAt: avant });
  const orig = fake.handle.bind(fake);
  let lecture = false, envoi = false;
  fake.handle = (me, m, a) => {
    if(m === "loadCollection" && !lecture) throw new Error("network down");
    if(m === "saveCollection" && !envoi) throw new Error("network down");
    return orig(me, m, a);
  };
  const page = await openApp(env.browser, env.url, { fake, hash: "set-sv01" });
  await page.locator('input[data-own="sv01-001"]').check();
  await page.locator("#accountBtn").click();
  await page.locator('#authForm [name="email"]').fill("alice@example.test");
  await page.locator('#authForm [name="password"]').fill("secret-pass");
  await page.locator('#authForm button[type="submit"]').click();
  await page.waitForFunction(() => Cloud.user && Cloud.syncStatus() === "error");
  // L'app est fermée avant que la 1re synchro ait pu lire le compte ; rouverte, la session est retrouvée
  await page.reload();
  lecture = true;
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.user);
  await page.evaluate(() => Cloud.sync());
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], { q: 5, c: "NM", t: 2 }, "le compte l'emporte toujours");
  // La fusion est appliquée mais l'envoi a échoué ; une saisie faite maintenant (6 exemplaires) reste la sienne
  assert.equal((await ls(page, "pk.cloudMeta")).syncedWith, ALICE, "fusion appliquée : l'appareil connaît le compte");
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator('#mQ').waitFor();
  assert.equal(await page.locator("#mQ").innerText(), "5");
  await page.locator('[data-step="q"][data-d="1"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.items"))["sv01-001"].q === 6);
  envoi = true;
  await page.evaluate(() => Cloud.sync());
  fake.handle = orig;
  assert.equal(fake.collections.get(ALICE).items["sv01-001"].q, 6, "la saisie part au compte, elle n'est pas annulée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("appareil déjà synchronisé avant la mise à jour : ses modifications en attente ne cèdent pas au compte", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const avant = Date.now() - 86400000, recent = Date.now() - 60000;
  fake.collections.set(ALICE, { v: 2, owned: { "sv01-001": true }, items: { "sv01-001": { q: 1, c: "NM", t: 0 } }, custom: {},
    ownedMeta: {}, prefs: {}, stamps: { "sv01-001": avant }, updatedAt: avant });
  // Session retrouvée à l'ouverture, pas de marqueur (version précédente), une saisie récente pas encore envoyée
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 3, c: "NM", t: 1 } },
    "pk.stamps": { "sv01-001": recent }, "pk.cloudMeta": { updatedAt: recent } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  assert.deepEqual(fake.collections.get(ALICE).items["sv01-001"], { q: 3, c: "NM", t: 1 }, "la saisie récente de l'appareil part au compte");
  assert.equal((await ls(page, "pk.cloudMeta")).syncedWith, ALICE);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

for(const mode of ["connecté", "hors ligne"]) test(`import d'une vieille sauvegarde (${mode}) : n'écrase pas ce qu'un autre appareil a saisi depuis ; une carte retirée ici revient`, { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: { "pk.owned": { "sv01-004": true } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.syncStatus() === "ok");
  // Retirée ici : Dracaufeu (pierre tombale envoyée au compte)
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('input[data-own="sv01-004"]').uncheck();
  await page.evaluate(() => Cloud.sync());
  if(mode === "hors ligne") await page.context().setOffline(true);
  // Le téléphone a saisi depuis 5 Pikachu NM, prix 40 ; cet appareil ne les a pas encore reçus
  const t = Date.now() - 60000, doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE)));
  Object.assign(doc, { owned: { ...doc.owned, "sv01-001": true }, items: { ...doc.items, "sv01-001": { q: 5, c: "NM", t: 2 } }, custom: { "sv01-001": 40 },
    stamps: { ...doc.stamps, "sv01-001": t, "$sv01-001": t }, updatedAt: t });
  fake.collections.set(ALICE, doc);
  // Import d'une sauvegarde d'il y a un an : 1 Pikachu, prix 5, et Dracaufeu
  const vieux = new Date(t - 365 * 86400000).toISOString();
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ date: vieux, owned: ["sv01-001", "sv01-004"], items: { "sv01-001": { q: 1, c: "", t: 0 } }, customPrices: { "sv01-001": 5 } })) });
  await page.locator("#toast").waitFor();
  if(mode === "hors ligne") await page.context().setOffline(false);
  await page.evaluate(() => Cloud.sync());
  const nuage = fake.collections.get(ALICE);
  assert.deepEqual(nuage.items["sv01-001"], { q: 5, c: "NM", t: 2 }, "les 5 Pikachu du téléphone restent");
  assert.equal(nuage.custom["sv01-001"], 40);
  assert.equal(nuage.owned["sv01-004"], true, "Dracaufeu, retirée ici, revient par l'import");
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], { q: 5, c: "NM", t: 2 });
  // La saisie suivante est datée de maintenant (la date du fichier ne déborde pas)
  await page.locator('input[data-own="sv01-002"]').check();
  await page.evaluate(() => Cloud.sync());
  assert.ok((await ls(page, "pk.stamps"))["sv01-002"] > Date.now() - 60000);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("synchro : un texte abîmé (demi-emoji, caractère nul) est réparé avant l'envoi, ici et dans le cloud", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  // Un classeur au nom abîmé (lien forgé, ancienne donnée) : PostgreSQL refuserait tout le document
  const b = { id: "b1", name: "Kanto \uD83D fin\u0000", cols: 2, rows: 2, sheets: 1, duplex: false, created: 1, updated: 1, slots: ["sv01-001", null, null, null] };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: { "pk.owned": { "sv01-001": true }, "pk.binders": { b1: b } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  const envoye = JSON.stringify(fake.collections.get(ALICE));
  assert.doesNotMatch(envoye, /\\ud83d(?!\\ude)|\\u0000/i, "rien de mal formé dans le document envoyé");
  assert.equal(fake.collections.get(ALICE).prefs["binder:b1"].name, "Kanto \uFFFD fin");
  assert.equal((await ls(page, "pk.binders")).b1.name, "Kanto \uFFFD fin", "réparé aussi sur l'appareil");
  assert.equal(fake.collections.get(ALICE).owned["sv01-001"], true, "le reste part normalement");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("synchro continue : chaque modification part seule, l'autre appareil la reçoit, hors connexion elle attend", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const phone = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  const laptop = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await phone.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await laptop.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  assert.match(await phone.locator("#accountBtn .syncstate").innerText(), /✓/);

  // Le téléphone coche une carte : envoyée sans rien cliquer d'autre
  await phone.locator('input[data-own="sv01-003"]').check();
  await phone.waitForFunction(() => Cloud.syncStatus() === "ok" && Cloud.lastSyncAt > 0);
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(fake.collections.get(ALICE).owned["sv01-003"], true);
  // L'ordinateur la récupère à la vérification périodique
  await laptop.evaluate(() => Cloud.checkRemote());
  await laptop.waitForFunction(() => owned["sv01-003"] === true);
  assert.equal(await laptop.locator('input[data-own="sv01-003"]').isChecked(), true, "affichage mis à jour");

  // Plus de bouton « Synchroniser maintenant » : l'état est affiché
  await laptop.locator("#accountBtn").click();
  assert.equal(await laptop.locator("#acSync").count(), 0);
  assert.match(await laptop.locator("#acSyncState").innerText(), /sauvegardée en ligne/);
  await laptop.locator("#dlg .close").click();

  // Hors connexion : la modification reste sur l'appareil, puis part au retour du réseau
  await phone.context().setOffline(true);
  await phone.locator('input[data-own="sv01-004"]').check();
  await phone.waitForFunction(() => Cloud.syncStatus() === "offline");
  await new Promise(r => setTimeout(r, 1500));
  assert.equal(fake.collections.get(ALICE).owned["sv01-004"], undefined);
  assert.match(await phone.locator("#accountBtn .syncstate").innerText(), /⏸/);
  await phone.context().setOffline(false);
  await phone.waitForFunction(() => Cloud.syncStatus() === "ok");
  assert.equal(fake.collections.get(ALICE).owned["sv01-004"], true);

  assert.deepEqual(phone.errors, []);
  assert.deepEqual(laptop.errors, []);
  await phone.context().close();
  await laptop.context().close();
});

// Un petit classeur (les échanges ne doivent jamais toucher aux classeurs)
const classeur = (id, name) => ({ ...require("../../js/binder.js").create({ id, cols: 2, rows: 2, sheets: 1, name, content: ["sv01-002"], source: { kind: "pick" } }), updated: Date.now() - 60000 });

test("restaurer une sauvegarde en ligne antérieure aux classeurs : les cartes reviennent, les classeurs restent", { timeout: 90000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.backups.push({ id: "s1", user_id: ALICE, created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    data: { v: 2, owned: { "sv01-001": true }, items: {}, custom: {}, ownedMeta: {}, prefs: {}, stamps: {}, updatedAt: 1 } });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.binders": { b1: classeur("b1", "Mes rares"), b2: classeur("b2", "Échanges") } } });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  let message = "";
  page.on("dialog", d => { message = d.message(); d.accept(); });
  await page.locator("#accountBtn").click();
  await page.locator("#acBackups").click();
  await page.locator('[data-restore="s1"]').click();
  await page.locator("#toast", { hasText: "Sauvegarde restaurée" }).waitFor({ timeout: 10000 });
  assert.match(message, /reviennent à cette date/);
  assert.doesNotMatch(message, /sera elle-même sauvegardée/, "plus de fausse promesse");
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true }, "cartes à la date de la sauvegarde");
  assert.deepEqual(Object.keys(await ls(page, "pk.binders")).sort(), ["b1", "b2"], "les classeurs restent");
  const doc = fake.collections.get(ALICE);
  assert.ok(doc.prefs["binder:b1"] && doc.prefs["binder:b2"], "et dans le cloud");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("restaurer une sauvegarde : jamais sur une copie en retard ; le message dit ce qui s'est vraiment passé", { timeout: 90000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.backups.push({ id: "s1", user_id: ALICE, created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    data: { v: 2, owned: { "sv01-001": true, "sv01-002": true }, items: {}, custom: {}, ownedMeta: {}, prefs: {}, stamps: {}, updatedAt: 1 } });
  const orig = fake.handle.bind(fake);
  let lectures = 0, envoi = true, lent = 0;   // lectures : nombre de lectures du compte à faire échouer
  fake.handle = (me, m, a) => {
    if(m === "loadCollection" && lectures > 0){ lectures--; throw new Error("network down"); }
    if(m === "loadCollection" && lent) return new Promise(ok => setTimeout(() => ok(orig(me, m, a)), lent));
    if(m === "saveCollection" && !envoi) throw new Error("network down");
    return orig(me, m, a);
  };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: { "pk.owned": { "sv01-001": true, "sv01-002": true } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.syncStatus() === "ok");
  page.on("dialog", d => d.accept());
  await page.locator("#accountBtn").click();
  await page.locator("#acBackups").click();
  await page.locator('[data-restore="s1"]').waitFor();
  // Un autre appareil retire Salamèche (par erreur) et ajoute Carapuce ; pas encore reçu ici
  const d = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t = Date.now();
  delete d.owned["sv01-002"]; d.owned["sv01-003"] = true; d.stamps["sv01-002"] = d.stamps["sv01-003"] = t; d.updatedAt = t;
  fake.collections.set(ALICE, d);
  // 1. Le compte ne se lit pas : rien n'est changé, et on le dit
  lectures = 99;
  await page.locator('[data-restore="s1"]').click();
  await page.locator("#acMsg", { hasText: "rien n'a été changé" }).waitFor({ timeout: 15000 });
  assert.equal(await page.locator("#toast", { hasText: "Sauvegarde restaurée" }).count(), 0);
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true, "sv01-002": true }, "appareil inchangé");
  // 2. Une lecture échoue puis la suivante passe : la restauration part de la version à jour du compte
  lectures = 1;
  await page.locator('[data-restore="s1"]').click();
  await page.locator("#toast", { hasText: "Sauvegarde restaurée ✓" }).waitFor({ timeout: 15000 });
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true, "sv01-002": true }, "les cartes de la sauvegarde, Carapuce retirée");
  assert.deepEqual(fake.collections.get(ALICE).owned, { "sv01-001": true, "sv01-002": true }, "pareil dans le cloud");
  // 3. L'autre appareil ajoute Dracaufeu ; on restaure, mais l'envoi échoue : restaurée ici, partira plus
  //    tard — le message le dit
  const d2 = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t2 = Date.now();
  d2.owned["sv01-004"] = true; d2.stamps["sv01-004"] = t2; d2.updatedAt = t2;
  fake.collections.set(ALICE, d2);
  envoi = false;
  await page.locator('[data-restore="s1"]').click();
  await page.locator("#toast", { hasText: "partira sur tes autres appareils" }).waitFor({ timeout: 15000 });
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true, "sv01-002": true }, "restaurée sur l'appareil");
  fake.handle = orig;
  await page.evaluate(() => Cloud.sync());
  assert.deepEqual(fake.collections.get(ALICE).owned, { "sv01-001": true, "sv01-002": true }, "puis envoyée au retour du réseau");
  // 4. Réseau lent mais qui marche, une synchro déjà en cours au clic : « restaurée ✓ », pas « au retour du réseau »
  fake.handle = (me, m, a) => m === "loadCollection" && lent ? new Promise(ok => setTimeout(() => ok(orig(me, m, a)), lent)) : orig(me, m, a);
  const d3 = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t3 = Date.now();
  d3.owned["sv01-004"] = true; d3.stamps["sv01-004"] = t3; d3.updatedAt = t3;
  fake.collections.set(ALICE, d3);
  lent = 600;
  await page.evaluate(() => { Cloud.sync(); Cloud.sync(); });
  await page.locator('[data-restore="s1"]').click();
  await page.locator("#toast", { hasText: "Sauvegarde restaurée ✓" }).waitFor({ timeout: 15000 });
  assert.deepEqual(fake.collections.get(ALICE).owned, { "sv01-001": true, "sv01-002": true });
  lent = 0;
  fake.handle = orig;
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("données en ligne effacées puis profil recréé : les listes d'échange sont republiées", { timeout: 60000 }, async () => {
  const attendre = async (cond, ms = 15000) => { const fin = Date.now() + ms; while(!cond() && Date.now() < fin) await new Promise(r => setTimeout(r, 100)); return cond(); };
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE,
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  assert.ok(await attendre(() => (fake.offers.get(ALICE) || []).length > 0), "doubles publiés");
  // « Effacer mes données en ligne » puis un nouveau profil, sur le même appareil (listes inchangées)
  await page.evaluate(async () => { await Cloud.api.deleteMyData(); Cloud.profile = await Cloud.api.createProfile("Alice2"); });
  assert.equal(fake.offers.get(ALICE), undefined, "plus rien en ligne");
  await page.evaluate(() => Trade.publishNow());
  assert.ok(await attendre(() => (fake.offers.get(ALICE) || []).length > 0, 5000), "avant : jamais republiées (empreinte inchangée)");
  assert.deepEqual(fake.offers.get(ALICE).map(o => o.card_id), ["sv01-001"]);
  // Rien de changé ensuite : pas de republication inutile
  const n = fake.calls.filter(c => c.method === "publishLists").length;
  await page.evaluate(() => Trade.publishNow());
  assert.equal(fake.calls.filter(c => c.method === "publishLists").length, n, "même empreinte : rien de renvoyé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Effacer mes données en ligne » : un autre appareil encore connecté ne renvoie pas la collection, il se déconnecte et le dit", { timeout: 90000 }, async () => {
  const attendre = async (cond, ms = 15000) => { const fin = Date.now() + ms; while(!(await cond()) && Date.now() < fin) await new Promise(r => setTimeout(r, 100)); return cond(); };
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const storage = { "pk.owned": { "sv01-001": true, "sv01-002": true } };
  // Le téléphone et la tablette, connectés au même compte
  const tel = await openApp(env.browser, env.url, { fake, user: ALICE, storage });
  const tab = await openApp(env.browser, env.url, { fake, user: ALICE, storage });
  for(const p of [tel, tab]) await p.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.lastSyncFrom > 0);
  assert.ok(fake.collections.get(ALICE), "collection en ligne");
  // Écouté dès maintenant : son envoi automatique (1 s) peut découvrir l'effacement avant checkRemote()
  let message = null;
  tab.on("dialog", d => { message = d.message(); d.accept(); });
  // La tablette a une modification en attente
  await tab.evaluate(() => { owned["sv01-003"] = true; LS.set("pk.owned", owned); });
  // Effacement depuis le téléphone, par l'interface
  tel.on("dialog", d => d.accept());
  await tel.locator("#accountBtn").click();
  await tel.locator("#acDelete").click();
  await attendre(() => !fake.collections.get(ALICE) && !fake.profiles.get(ALICE));
  await tel.waitForTimeout(500);
  assert.equal(fake.collections.get(ALICE), undefined, "le téléphone n'a rien renvoyé en se déconnectant");
  // La tablette vérifie le cloud : avant, elle renvoyait toute la collection
  await tab.evaluate(() => Cloud.checkRemote());
  assert.ok(await attendre(async () => !!message), "message affiché");
  assert.match(message, /effacées [\s\S]*reconnecte-toi/);
  assert.equal(fake.collections.get(ALICE), undefined, "rien de renvoyé");
  assert.equal(await tab.evaluate(() => !!Cloud.user), false, "tablette déconnectée");
  // Le repère survit à la déconnexion : une session restée ouverte ailleurs (autre onglet, page rechargée) refuse
  // toujours d'envoyer ; seule une connexion au formulaire l'oublie
  assert.equal((await ls(tab, "pk.cloudMeta")).enLigne, ALICE);
  assert.deepEqual(Object.keys(await ls(tab, "pk.owned")).sort(), ["sv01-001", "sv01-002", "sv01-003"], "collection gardée sur l'appareil");
  await tab.waitForTimeout(800);
  assert.equal(fake.collections.get(ALICE), undefined, "toujours rien en ligne");
  // Le lien « mot de passe oublié » (geste volontaire) : pas de déconnexion en boucle, la fenêtre reste ouverte
  message = null;
  await tab.evaluate(async id => { await Cloud.api.signIn("alice@example.test", "secret-pass"); window.__authCb("PASSWORD_RECOVERY", { id, email: "alice@example.test" }); }, ALICE);
  await tab.waitForTimeout(1500);
  assert.equal(message, null, "pas de message « effacées » sur le lien de récupération");
  assert.equal(await tab.evaluate(() => !!Cloud.user), true, "reste connecté pour changer son mot de passe");
  assert.equal((await ls(tab, "pk.cloudMeta")).enLigne, ALICE, "repère reposé : la collection est de nouveau en ligne");
  // Un appareil déconnecté qui porte le repère, données de nouveau effacées : la reconnexion par le
  // formulaire (geste volontaire) remet sa collection en ligne
  fake.collections.delete(ALICE);
  const autre = await openApp(env.browser, env.url, { fake, storage: { ...storage, "pk.cloudMeta": { enLigne: ALICE, syncedWith: ALICE } } });
  await autre.waitForFunction(() => window.Cloud && Cloud.ready);
  await autre.locator("#accountBtn").click();
  await autre.locator('#authForm [name="email"]').fill("alice@example.test");
  await autre.locator('#authForm [name="password"]').fill("secret-pass");
  await autre.locator('#authForm button[type="submit"]').click();
  assert.ok(await attendre(() => !!fake.collections.get(ALICE)), "collection remise en ligne");
  assert.deepEqual(Object.keys(fake.collections.get(ALICE).owned).sort(), ["sv01-001", "sv01-002"]);
  assert.deepEqual(autre.errors, []);
  await autre.context().close();
  assert.deepEqual(tab.errors, []);
  assert.deepEqual(tel.errors, []);
  await tel.context().close(); await tab.context().close();
});

test("« Effacer mes données en ligne » pendant un envoi lent : aucune synchro ne recrée la collection", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: { "pk.owned": { "sv01-001": true } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.lastSyncFrom > 0);
  // Serveur lent : effacement 2 s, envoi 5 s
  const orig = fake.handle.bind(fake), pause = ms => new Promise(r => setTimeout(r, ms));
  fake.handle = async (me, m, a) => {
    if(m === "deleteMyData") await pause(2000);
    if(m === "saveCollection") await pause(5000);
    return orig(me, m, a);
  };
  // Une modification part, et l'utilisateur efface aussitôt
  await page.evaluate(() => { owned["sv01-002"] = true; LS.set("pk.owned", owned); });
  page.on("dialog", d => d.accept());
  await page.locator("#accountBtn").click();
  await page.locator("#acDelete").click();
  await page.waitForTimeout(10000);
  assert.equal(fake.collections.get(ALICE), undefined, "la collection n'est pas recréée après l'effacement");
  assert.equal(await page.evaluate(() => !!Cloud.user), false, "déconnecté");
  fake.handle = orig;
  await page.context().close();
});

test("lecture vide SANS session valide : ce n'est pas un effacement (ni message, ni envoi, ni déconnexion)", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: { "pk.owned": { "sv01-001": true } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.lastSyncFrom > 0);
  // La collection disparaît ET la session aussi (jeton expiré) : la lecture rend « rien » sans erreur
  fake.collections.delete(ALICE);
  const orig = fake.handle.bind(fake);
  fake.handle = (me, m, a) => (m === "session" ? null : orig(me, m, a));
  let message = null;
  page.on("dialog", d => { message = d.message(); d.accept(); });
  await page.evaluate(() => Cloud.sync());
  await page.waitForTimeout(500);
  assert.equal(message, null, "pas de faux message");
  assert.equal(await page.evaluate(() => !!Cloud.user), true, "pas de déconnexion");
  assert.equal(fake.collections.get(ALICE), undefined, "rien d'envoyé sans session");
  fake.handle = orig;
  await page.context().close();
});

test("échanges : une réponse lente n'écrase plus la page ouverte entre-temps (partenaires, lien partagé en erreur)", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" });
  const orig = fake.handle.bind(fake);
  let lacher; const retenue = () => new Promise(r => { lacher = r; });
  let retenir = null;
  fake.handle = async (me, m, a) => {
    if(m === retenir){ await retenue(); if(m === "getShared") throw new Error("erreur serveur"); }
    return orig(me, m, a);
  };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.profile);
  // Partenaires : la recherche traîne, on part vers les classeurs, puis la réponse arrive
  retenir = "findMatches";
  await page.evaluate(() => { location.hash = "echanges/partenaires"; });
  await page.locator("#main .loader").waitFor();
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  lacher(); await page.waitForTimeout(600);
  assert.equal(await page.locator(".bl-head").isVisible(), true, "les classeurs restent affichés");
  assert.equal(await page.locator("h1", { hasText: "Partenaires d'échange" }).count(), 0, "avant : la page Partenaires revenait par-dessus");
  // Lien partagé en erreur pendant qu'on est revenu à l'accueil
  retenir = "getShared";
  await page.evaluate(() => { location.hash = "u/abcdefabcdefabcdefabcdef"; });
  await page.locator("#main .loader").waitFor();
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").waitFor();
  lacher(); await page.waitForTimeout(600);
  assert.equal(await page.locator("#main .error").count(), 0, "avant : l'erreur remplaçait l'accueil");
  assert.equal(await page.locator("#homeQ").isVisible(), true);
  // Témoin : en restant sur la page, elle s'affiche bien
  retenir = null;
  await page.evaluate(() => { location.hash = "echanges/partenaires"; });
  await page.locator("h1", { hasText: "Partenaires d'échange" }).waitFor();
  assert.deepEqual(page.errors, []);
  fake.handle = orig;
  await page.context().close();
});

test("proposition envoyée en attente : « Annuler » demande confirmation avant de la retirer", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: ALICE, recipient: BOB,
    give: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM" }], receive: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX" }],
    status: "pending", proposer_done: false, recipient_done: false, proposer_applied: false, recipient_applied: false, created_at: now, updated_at: now });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions" });
  const annuler = page.locator('.trade [data-act="cancel"]');
  await annuler.waitFor();
  // Refus de la question : rien ne change (avant : retirée d'un seul toucher)
  let question = null;
  page.once("dialog", d => { question = d.message(); d.dismiss(); });
  await annuler.click();
  await page.waitForTimeout(300);
  assert.match(question || "", /Retirer ta proposition envoyée à Bob \? Elle ne pourra pas être rétablie/);
  assert.equal(fake.trades[0].status, "pending", "toujours en attente");
  // Acceptation : retirée, et c'est dit
  page.once("dialog", d => d.accept());
  await annuler.click();
  await page.locator("#toast", { hasText: "Proposition retirée" }).waitFor();
  assert.equal(fake.trades[0].status, "cancelled");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("partenaires : accepter un ami redessine sur place, sans remonter en haut ni écran « Recherche… »", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE); fake.addUser(BOB);
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "friends" });
  fake.setProfile(BOB, { pseudo: "Bob", visibility: "friends" });
  fake.friendships.push({ requester: ALICE, addressee: BOB, status: "pending" });
  const bob = await openApp(env.browser, env.url, { fake, user: BOB, hash: "echanges/partenaires" });
  await bob.setViewportSize({ width: 390, height: 844 });
  const ok = bob.locator("[data-friend-ok]");
  await ok.waitFor();
  // Une page haute (beaucoup de partenaires) : une cale, et la demande amenée au milieu de l'écran
  await bob.evaluate(() => { for(const ou of ["prepend", "append"]){ const d = document.createElement("div"); d.style.height = "3000px"; document.body[ou](d); } });
  await ok.evaluate(e => e.scrollIntoView({ block: "center" }));
  const y = await bob.evaluate(() => scrollY);
  assert.ok(y > 1000, `page descendue (${y})`);
  // Rechargement lent après l'action : l'utilisateur continue de défiler pendant ce temps
  const orig = fake.handle.bind(fake);
  fake.handle = async (me, m, a) => { if(m === "findMatches") await new Promise(r => setTimeout(r, 1200)); return orig(me, m, a); };
  let chargement = false;
  await bob.evaluate(() => { new MutationObserver(() => { if(/Recherche de partenaires/.test(document.querySelector("#main").textContent)) window.__charge = true; }).observe(document.querySelector("#main"), { childList: true, subtree: true }); });
  await ok.click();
  await bob.waitForTimeout(300);
  await bob.evaluate(() => scrollBy(0, 600));   // pendant l'appel
  const y2 = await bob.evaluate(() => scrollY);
  await bob.locator(".people li", { hasText: "Voir ses cartes" }).waitFor();
  fake.handle = orig;
  chargement = await bob.evaluate(() => !!window.__charge);
  assert.equal(chargement, false, "avant : écran « Recherche de partenaires… »");
  const fin = await bob.evaluate(() => scrollY);
  assert.ok(fin > y - 4, `pas de retour en haut (${fin})`);
  assert.ok(Math.abs(fin - y2) < 4, `la position prise pendant l'appel est gardée : ${fin} au lieu de ${y2}`);
  assert.deepEqual(bob.errors, []);
  await bob.context().close();
});

test("listes d'échange publiées : une extension en panne garde ses recherches ; un appareil qui n'a pas lu le compte ne publie rien", { timeout: 60000 }, async () => {
  const attendre = async (cond, ms = 15000) => { const fin = Date.now() + ms; while(!cond() && Date.now() < fin) await new Promise(r => setTimeout(r, 100)); return cond(); };
  // 1. TCGdex en panne pour Écarlate et Violet : les recherches déjà publiées de l'extension restent
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003", name: "Carapuce", set_id: "sv01", set_name: "Écarlate et Violet", num: "003" },
    { card_id: "sv01-004", name: "Dracaufeu ex", set_id: "sv01", set_name: "Écarlate et Violet", num: "004" }]);
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, prepare: async p => {
    await p.route(/api\.tcgdex\.net\/v2\/\w+\/sets\/sv01$/, route => route.fulfill({ status: 503, body: "" }));
  }, storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  assert.ok(await attendre(() => fake.calls.some(c => c.method === "publishLists")), "la publication a eu lieu");
  assert.deepEqual(fake.wants.get(ALICE).map(w => w.card_id).sort(), ["sv01-003", "sv01-004"], "recherches gardées malgré la panne");
  assert.deepEqual(fake.offers.get(ALICE).map(o => o.card_id), ["sv01-001"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
  // 2. Appareil neuf dont la lecture du compte échoue : ses listes vides ne remplacent pas celles du compte
  const fake2 = new FakeServer();
  fake2.addUser(ALICE, "alice@example.test");
  fake2.setProfile(ALICE, { pseudo: "Alice" });
  fake2.collections.set(ALICE, { v: 2, owned: { "sv01-001": true }, items: { "sv01-001": { q: 2, c: "NM", t: 1 } }, custom: {}, ownedMeta: {}, prefs: {}, stamps: { "sv01-001": 1 }, updatedAt: 1 });
  fake2.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }]);
  fake2.wants.set(ALICE, [{ card_id: "sv01-003", set_id: "sv01" }]);
  const orig = fake2.handle.bind(fake2);
  fake2.handle = (me, m, a) => { if(m === "loadCollection") throw new Error("network down"); return orig(me, m, a); };
  const neuf = await openApp(env.browser, env.url, { fake: fake2, user: ALICE });
  await neuf.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.profile);
  await new Promise(r => setTimeout(r, 6000));
  assert.equal(fake2.calls.filter(c => c.method === "publishLists").length, 0, "rien publié");
  assert.deepEqual(fake2.offers.get(ALICE).map(o => o.card_id), ["sv01-001"]);
  // Le réseau revient : la collection est lue, puis publiée
  fake2.handle = orig;
  await neuf.evaluate(() => Cloud.sync());
  assert.ok(await attendre(() => fake2.calls.some(c => c.method === "publishLists"), 25000), "publiée après la lecture");
  assert.deepEqual(fake2.offers.get(ALICE).map(o => o.card_id), ["sv01-001"]);
  await neuf.context().close();
});

test("fenêtre de compte : une erreur s'efface dès l'essai suivant, et un réglage refusé revient à l'état enregistré", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const orig = fake.handle.bind(fake);
  let panne = "updateProfile";
  fake.handle = (me, m, a) => { if(m === panne) throw new Error("network down"); return orig(me, m, a); };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.profile);
  await page.locator("#accountBtn").click();
  const msg = page.locator("#acMsg");
  // Mon compte : le pseudo refusé, puis accepté
  await page.fill("#pfPseudo", "Sacha_2");
  await page.locator("#pfRename button").click();
  await page.locator("#acMsg.err:not(:empty)").waitFor();
  panne = "";
  await page.locator("#pfRename button").click();
  await page.waitForFunction(() => Cloud.profile.pseudo === "Sacha_2");
  assert.equal(await msg.textContent(), "", "l'ancienne erreur ne reste pas à côté de « Pseudo modifié »");
  assert.equal(await page.locator("#acMsg.err").count(), 0);
  // Mes informations : même règle (formulaires, autre chemin du code)
  panne = "saveDetails";
  await page.locator("#acDetails button[type=submit]").click();
  await page.locator("#acMsg.err:not(:empty)").waitFor();
  panne = "";
  await page.fill("#acDetails [name=first_name]", "Alice");
  await page.locator("#acDetails button[type=submit]").click();
  await page.waitForFunction(() => Cloud.details.first_name === "Alice");
  assert.equal(await msg.textContent(), "", "l'ancienne erreur ne reste pas à côté de « Informations enregistrées »");
  // Réglages : l'envoi échoue, la case ne doit pas affirmer le contraire de ce qui est enregistré
  const etat = () => page.evaluate(() => [document.querySelector('[name="pfVis"]:checked')?.value, document.querySelector("#pfTrades").checked, document.querySelector("#pfShare").checked]);
  const avant = await etat();
  const autre = avant[0] === "private" ? "public" : "private";
  for(const sel of [`[name="pfVis"][value="${autre}"]`, "#pfTrades", "#pfShare"]){
    panne = "";
    await page.locator("#acDetails button[type=submit]").click();
    await page.locator("#acMsg.err").waitFor({ state: "detached" });
    panne = "updateProfile";
    await page.locator(sel).click();
    await page.locator("#acMsg.err:not(:empty)").waitFor();
    assert.deepEqual(await etat(), avant, `${sel} : revient à l'état enregistré`);
  }
  // Deux réglages coup sur coup, réseau lent : le partage échoue (ou réussit), les échanges réussissent
  for(const echec of [true, false]){
    panne = "";
    await page.evaluate(echec => {
      const vrai = window.__vraiUpdate ||= Cloud.api.updateProfile;
      Cloud.api.updateProfile = async patch => {
        await new Promise(r => setTimeout(r, 150));
        if(echec && "share_enabled" in patch) throw new Error("network down");
        return vrai.call(Cloud.api, patch);
      };
      window.__cible = !Cloud.profile.accepts_trades;
      document.querySelector("#pfShare").click(); document.querySelector("#pfTrades").click();
    }, echec);
    await page.waitForFunction(() => Cloud.profile.accepts_trades === window.__cible);
    await page.waitForFunction(() => document.querySelector("#pfTrades").checked === Cloud.profile.accepts_trades
      && document.querySelector("#pfShare").checked === Cloud.profile.share_enabled, null, { timeout: 3000 });
    assert.equal(await page.evaluate(() => Cloud.profile.share_enabled), echec ? avant[2] : !avant[2]);
    assert.equal(await page.locator("#acMsg.err").count(), echec ? 1 : 0, "l'échec du premier reste annoncé");
  }
  await page.context().close();
  // Mot de passe oublié : l'erreur puis la confirmation, sans changer d'écran
  const page2 = await openApp(env.browser, env.url, { fake });
  await page2.locator("#accountBtn").click();
  await page2.locator("[data-mode=forgot]").click();
  panne = "resetPassword";
  await page2.fill("[name=email]", "alice@example.test");
  await page2.locator("#authForm button[type=submit]").click();
  await page2.locator("#acMsg.err:not(:empty)").waitFor();
  panne = "";
  await page2.locator("#authForm button[type=submit]").click();
  await page2.locator("#acMsg", { hasText: "Lien envoyé" }).waitFor();
  assert.equal(await page2.locator("#acMsg.err").count(), 0, "la confirmation n'a pas la barre rouge");
  await page2.context().close();
});

test("profil injoignable au démarrage : on ne réclame pas un pseudo à qui en a un ; il revient tout seul avec le réseau", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const orig = fake.handle.bind(fake);
  let panne = true;
  fake.handle = (me, m, a) => { if(panne && m === "getProfile") throw new Error("network down"); return orig(me, m, a); };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires" });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  const vide = page.locator("#main .empty");
  await vide.waitFor();
  assert.match(await vide.innerText(), /Ton profil ne se charge pas pour le moment\. Il n'est pas perdu/);
  assert.doesNotMatch(await page.locator("#main").innerText(), /Choisis un pseudo|Créer mon profil/);
  // Mon compte : pas de formulaire de création (le pseudo serait « déjà pris »)
  await page.locator("#accountBtn").click();
  await page.locator("#acProfile [data-injoignable]").waitFor();
  assert.equal(await page.locator("#pfCreate").count(), 0);
  assert.equal(await page.locator("dialog[open][data-locked]").count(), 0, "pas de fenêtre « complète ton profil »");
  // Le réseau revient : le profil est relu, la fenêtre et l'onglet se mettent à jour, les listes partent
  panne = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.locator("#acProfile #pfRename").waitFor({ timeout: 10000 });
  assert.equal(await page.locator("#pfPseudo").inputValue(), "Sacha");
  await page.locator("#dlg .close, dialog[open] .close").first().click();
  await page.waitForFunction(() => !document.querySelector("#main .empty") || !/ne se charge pas/.test(document.querySelector("#main").innerText));
  assert.doesNotMatch(await page.locator("#main").innerText(), /ne se charge pas|Choisis un pseudo/);
  const fin = Date.now() + 15000;
  while(!fake.calls.some(c => c.method === "publishLists") && Date.now() < fin) await new Promise(r => setTimeout(r, 100));
  assert.ok(fake.calls.some(c => c.method === "publishLists"), "listes publiées une fois le profil revenu");
  fake.handle = orig;
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("profil injoignable sur la page d'un partenaire : elle se redessine quand il revient", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Sacha" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const orig = fake.handle.bind(fake);
  let panne = true;
  fake.handle = (me, m, a) => { if(panne && m === "getProfile") throw new Error("network down"); return orig(me, m, a); };
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB });
  await page.locator("#main .empty", { hasText: "ne se charge pas" }).waitFor();
  panne = false;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.waitForFunction(() => !/ne se charge pas/.test(document.querySelector("#main").innerText), null, { timeout: 10000 });
  assert.match(await page.locator("#main").innerText(), /Bob/);
  fake.handle = orig;
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange complet entre deux utilisateurs : profil, partenaires, proposition équilibrée, acceptation, collections mises à jour", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.addUser(BOB, "bob@example.test");
  fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });

  // Alice : Pikachu en double (1 à échanger) + Salamèche. Il lui manque Carapuce et Dracaufeu.
  const alice = await openApp(env.browser, env.url, { fake, user: ALICE, storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") },
    "pk.binders": { ba: classeur("ba", "Classeur d'Alice") },
  } });
  // Bob : Carapuce en double (1 à échanger) + Salamèche. Il lui manque Pikachu et Dracaufeu.
  const bob = await openApp(env.browser, env.url, { fake, user: BOB, storage: {
    "pk.owned": { "sv01-003": true, "sv01-002": true }, "pk.items": { "sv01-003": { q: 2, c: "EX", t: 1 } },
    "pk.binders": { bb: classeur("bb", "Classeur de Bob") },
    "pk.ownedMeta": { "sv01-003": meta("sv01-003", "Carapuce"), "sv01-002": meta("sv01-002", "Salamèche") },
  } });
  await bob.waitForFunction(() => window.Cloud && window.Cloud.ready);
  await bob.evaluate(() => Trade.publishNow());
  assert.deepEqual(fake.offers.get(BOB).map(o => o.card_id), ["sv01-003"]);
  assert.deepEqual(fake.wants.get(BOB).map(w => w.card_id), ["sv01-001", "sv01-004"]);

  // Compte d'Alice incomplet (créé avant les profils) : l'app demande ses informations et un pseudo dès la connexion
  await alice.waitForFunction(() => window.Cloud && window.Cloud.ready);
  await alice.locator("#cpForm").waitFor();
  assert.equal(await alice.locator("#dlg .close").count(), 0, "fenêtre impossible à fermer tant que le profil est incomplet");
  await alice.locator('#cpForm [name="first_name"]').fill("Alice");
  await alice.locator('#cpForm [name="last_name"]').fill("Martin");
  await alice.locator('#cpForm [name="birth_date"]').fill("2009-03-14");
  await alice.locator('#cpForm [name="pseudo"]').fill("Alice");
  await alice.locator('#cpForm button[type="submit"]').click();
  await alice.waitForFunction(() => Cloud.profile && !document.querySelector("#dlg").open);
  assert.deepEqual(fake.details.get(ALICE), { first_name: "Alice", last_name: "Martin", birth_date: "2009-03-14" });
  // Puis passe en public depuis « Mon compte »
  await alice.locator("#accountBtn").click();
  await alice.locator('input[name="pfVis"][value="public"]').check();
  await alice.waitForFunction(() => Cloud.profile && Cloud.profile.visibility === "public");
  assert.equal(fake.profiles.get(ALICE).pseudo, "Alice");
  await alice.locator("#dlg .close").click();

  // Partenaires : Bob est proposé, échange possible dans les deux sens
  await alice.evaluate(() => { location.hash = "echanges/partenaires"; });
  const row = alice.locator(".people li", { hasText: "Bob" });
  await row.waitFor();
  assert.match(await row.innerText(), /1 carte qu'il te manque · 1 de tes doubles/);
  await row.locator("a", { hasText: "Voir" }).click();
  await alice.locator("#propose").waitFor();
  assert.deepEqual(await alice.locator(".card").evaluateAll(els => els.slice(0, 2).map(e => e.dataset.id)), ["sv01-003", "sv01-001"]);

  // Proposition automatique : Pikachu (5 €) contre Carapuce (4,80 € −15 % état EX = 4,08 €) → écart 0,92 € ≤ 1 €
  await alice.locator("#propose").click();
  await alice.locator("#bal .pill.ok").waitFor();
  assert.equal(await alice.locator('#composer input[value="sv01-001"]').isChecked(), true);
  assert.equal(await alice.locator('#composer input[value="sv01-003"]').isChecked(), true);
  assert.match(await alice.locator("#bal").innerText(), /5,00\s€[\s\S]*4,08\s€/);
  await alice.locator("#sendBtn").click();
  await alice.locator(".trade", { hasText: "En attente de réponse" }).waitFor();
  assert.equal(fake.trades.length, 1);
  assert.deepEqual(fake.trades[0].give.map(c => [c.card_id, c.value]), [["sv01-001", 5]]);
  assert.deepEqual(fake.trades[0].receive.map(c => [c.card_id, c.cond, c.value]), [["sv01-003", "EX", 4.08]]);

  // Bob reçoit la proposition (badge), l'accepte et confirme l'échange
  await bob.reload();
  await bob.locator("#gInbox:not([hidden])").waitFor();
  assert.equal(await bob.locator("#gInbox").innerText(), "1");
  assert.equal(await bob.locator("#tradeBtn").getAttribute("aria-label"), "Échanges, 1 proposition en attente", "nom lu sans « Échanges1 »");
  await bob.evaluate(() => { location.hash = "echanges/propositions"; });
  const card = bob.locator(".trade", { hasText: "Nouvelle proposition" });
  await card.waitFor();
  await card.locator('[data-act="accept"]').click();
  await bob.locator('.trade [data-act="done"]').click();
  await bob.locator(".trade", { hasText: "Tu as confirmé" }).waitFor();

  // Alice confirme à son tour → échange terminé, sa collection est mise à jour automatiquement
  await alice.evaluate(() => { location.hash = "echanges/partenaires"; location.hash = "echanges/propositions"; });
  await alice.locator('.trade [data-act="done"]').click();
  await alice.waitForFunction(() => owned["sv01-003"] === true);
  assert.equal(fake.trades[0].status, "completed");
  assert.deepEqual(await ls(alice, "pk.items"), { "sv01-001": { q: 1, c: "NM", t: 0 }, "sv01-003": { q: 1, c: "EX", t: 0 } });
  assert.equal((await ls(alice, "pk.binders")).ba?.name, "Classeur d'Alice", "l'échange ne supprime pas les classeurs");
  await alice.evaluate(() => Cloud.sync());
  await alice.waitForFunction(() => Cloud.syncStatus() === "ok");
  assert.ok(fake.collections.get(ALICE).prefs["binder:ba"], "ni dans le cloud");

  // Bob : mise à jour au prochain chargement des propositions, une seule fois
  await bob.reload();
  await bob.waitForFunction(() => owned["sv01-001"] === true);
  assert.deepEqual((await ls(bob, "pk.items"))["sv01-003"], { q: 1, c: "EX", t: 0 });
  assert.equal(fake.trades[0].recipient_applied, true);
  assert.equal((await ls(bob, "pk.binders")).bb?.name, "Classeur de Bob", "chez Bob non plus");
  await bob.reload();
  await bob.waitForFunction(() => window.Cloud && window.Cloud.ready);
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual((await ls(bob, "pk.items"))["sv01-001"], { q: 1, c: "NM", t: 0 }, "pas appliqué deux fois");

  assert.deepEqual(alice.errors, []);
  assert.deepEqual(bob.errors, []);
  await alice.context().close();
  await bob.context().close();
});

test("contre-proposition et refus", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE); fake.addUser(BOB);
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" });
  fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003" }, { card_id: "sv01-004" }]);
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-004", name: "Dracaufeu ex" }]);
  fake.wants.set(BOB, [{ card_id: "sv01-001" }]);
  fake.handle(ALICE, "proposeTrade", [BOB, [{ card_id: "sv01-001", name: "Pikachu", value: 5 }], [{ card_id: "sv01-004", name: "Dracaufeu ex", value: 30 }]]);

  const bob = await openApp(env.browser, env.url, { fake, user: BOB, hash: "echanges/propositions", storage: {
    "pk.owned": { "sv01-003": true, "sv01-004": true, "sv01-002": true },
    "pk.items": { "sv01-003": { q: 2, c: "", t: 1 }, "sv01-004": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-003": meta("sv01-003", "Carapuce"), "sv01-004": meta("sv01-004", "Dracaufeu ex"), "sv01-002": meta("sv01-002", "Salamèche") },
  } });
  const card = bob.locator(".trade", { hasText: "Nouvelle proposition" });
  await card.waitFor();
  assert.match(await card.innerText(), /en ta faveur|en sa faveur/);
  await card.locator('[data-act="counter"]').click();
  await bob.locator("#composer #sendBtn").waitFor();
  // Bob remplace Dracaufeu (30 €) par Carapuce (4,80 €) grâce au bouton d'équilibrage
  await bob.locator("#autoBtn").click();
  assert.equal(await bob.locator('#composer input[value="sv01-003"]').isChecked(), true);
  assert.equal(await bob.locator('#composer input[value="sv01-004"]').isChecked(), false);
  await bob.locator("#sendBtn").click();
  await bob.locator(".trade", { hasText: "En attente de réponse" }).waitFor();
  assert.equal(fake.trades[0].status, "countered");
  assert.equal(fake.trades[1].parent_id, fake.trades[0].id);

  const alice = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions",
    storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 } } } });
  const counter = alice.locator(".trade", { hasText: "contre-proposition" }).first();
  await counter.waitFor();
  alice.on("dialog", d => d.accept());
  await counter.locator('[data-act="decline"]').click();
  await alice.waitForFunction(() => document.querySelector("details.panel") !== null);
  assert.equal(fake.trades[1].status, "declined");
  assert.deepEqual(alice.errors, []);
  await alice.context().close();
  await bob.context().close();
});

test("lien de partage lisible sans compte, comparé à la collection du visiteur", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE);
  fake.setProfile(ALICE, { pseudo: "Alice", share_enabled: true });   // profil privé, mais lien activé
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu", num: "001", set_name: "Écarlate et Violet", img: "javascript:alert(1)" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-002", name: "Salamèche", num: "002" }]);
  const token = fake.profiles.get(ALICE).share_token;

  // Visiteur sans compte, qui a Salamèche en double et à qui il manque Pikachu
  const page = await openApp(env.browser, env.url, { fake, hash: "u/" + token, storage: {
    "pk.owned": { "sv01-002": true, "sv01-003": true }, "pk.items": { "sv01-002": { q: 3, c: "", t: 2 } },
    "pk.ownedMeta": { "sv01-002": meta("sv01-002", "Salamèche"), "sv01-003": meta("sv01-003", "Carapuce") },
  } });
  await page.locator("h1", { hasText: "Alice" }).waitFor();
  const kpis = await page.locator(".kpi b").allInnerTexts();
  assert.deepEqual(kpis, ["1", "1"], "1 double d'Alice me manque, 1 de mes doubles l'intéresse");
  assert.equal(await page.locator("button", { hasText: "Se connecter pour proposer un échange" }).count(), 1);
  assert.equal(await page.locator('img[src^="javascript"]').count(), 0, "les images d'origine inconnue sont ignorées");
  await page.goto(env.url + "#u/jeton-inconnu");
  await page.reload();
  await page.locator(".empty", { hasText: "n'existe pas" }).waitFor();
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("amis par code, puis blocage", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE); fake.addUser(BOB);
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "friends" });
  fake.setProfile(BOB, { pseudo: "Bob", visibility: "friends" });
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }]);
  const alice = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires",
    storage: { "pk.owned": { "sv01-001": true } } });
  await alice.locator("#addFriend").waitFor();
  assert.equal(await alice.locator(".people li", { hasText: "Bob" }).count(), 0, "Bob invisible avant d'être ami");
  await alice.locator("#friendCode").fill(fake.profiles.get(BOB).friend_code.toLowerCase());
  await alice.locator("#addFriend button").click();
  await alice.locator(".people li", { hasText: "en attente" }).waitFor();

  const bob = await openApp(env.browser, env.url, { fake, user: BOB, hash: "echanges/partenaires" });
  await bob.locator("[data-friend-ok]").click();
  await bob.locator(".people li", { hasText: "Voir ses cartes" }).waitFor();

  await alice.reload();
  await alice.locator(".people li", { hasText: "Bob" }).locator("a", { hasText: "Voir" }).first().click();
  await alice.locator("h1", { hasText: "Bob" }).waitFor();
  alice.on("dialog", d => d.accept());
  await alice.locator("#block").click();
  await alice.waitForFunction(() => location.hash === "#echanges/partenaires");
  assert.equal(fake.blocks.length, 1);
  assert.equal(fake.friendships.length, 0);
  assert.deepEqual(alice.errors, []);
  assert.deepEqual(bob.errors, []);
  await alice.context().close();
  await bob.context().close();
});

test("journal d'utilisation : événements anonymes envoyés par lots, désactivables", async () => {
  const fake = new FakeServer();
  const page = await openApp(env.browser, env.url, { fake, hash: "set-sv01" });
  await page.locator('input[data-own="sv01-001"]').check();
  await page.evaluate(() => track.flush());
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem("pk.events") || "[]")).length === 0);
  const names = fake.events.map(e => e.name);
  assert.ok(names.includes("app_open") && names.includes("set_open") && names.includes("card_owned"), names.join(","));
  assert.equal(fake.events.find(e => e.name === "set_open").props.set, "sv01");
  assert.match(fake.events[0].device_id, /^[a-z0-9]{24}$/);
  assert.equal(fake.events[0].user_id, null, "visiteur sans compte : aucun utilisateur associé");
  // Désactivation depuis « Mentions »
  await page.locator("#legalBtn").click();
  await page.locator("#statsOpt").uncheck();
  await page.locator("#dlg .close").click();
  const before = fake.events.length;
  await page.locator('input[data-own="sv01-002"]').check();
  await page.evaluate(() => track.flush());
  assert.equal(fake.events.length, before, "plus rien n'est envoyé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("mode admin : bouton et tableau de bord réservés aux admins, modération des signalements", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE); fake.addUser(BOB);
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" });
  fake.setProfile(BOB, { pseudo: "Bob", visibility: "friends", share_enabled: true });
  fake.admins.add(ALICE);
  fake.reports.push({ reporter: BOB, reported: ALICE, reason: "pseudo bizarre" });
  const t = new Date().toISOString();
  ["app_open", "set_open", "set_open", "trade_proposed"].forEach((name, i) => fake.events.push({ id: i + 1, created_at: t, name, device_id: "deviceaaaaaaaaaaaaaaaa" + i, user_id: i ? ALICE : null, props: { set: "sv01" }, app_version: "1.6.0" }));

  // Bob n'est pas admin : pas de bouton, page refusée
  const bob = await openApp(env.browser, env.url, { fake, user: BOB, hash: "admin" });
  await bob.locator(".empty", { hasText: "réservée aux administrateurs" }).waitFor();
  assert.equal(await bob.locator("#adminBtn").isHidden(), true);

  const alice = await openApp(env.browser, env.url, { fake, user: ALICE });
  await alice.locator("#adminBtn:not([hidden])").click();
  await alice.locator("h1", { hasText: "Tableau de bord" }).waitFor();
  const hero = await alice.locator(".stat.hero b").first().innerText();
  assert.equal(hero, String(new Set(fake.events.filter(e => e.name !== "x").map(e => e.device_id)).size));
  assert.equal(await alice.locator("#cDaily svg path.vline").count(), 2, "courbes appareils + utilisateurs");
  assert.ok(await alice.locator("#cFeat .hbar").count() >= 2, "fonctions utilisées");
  assert.match(await alice.locator("#cFeat").innerText(), /Extensions ouvertes/);
  assert.equal(await alice.locator("#cVis .seg").count(), 2, "profils : amis + public");
  // Infobulle au survol de la courbe
  await alice.locator("#cDaily rect").hover();
  assert.match(await alice.locator(".vtip").innerText(), /appareils actifs/);
  // Vue tableau
  await alice.locator('[data-table="tDaily"]').click();
  assert.equal(await alice.locator("#tDaily tbody tr").count(), 30);
  // Période 7 jours
  await alice.locator('[data-days="7"]').click();
  await alice.waitForFunction(() => document.querySelectorAll("#tDaily tbody tr").length === 7);
  // Journal filtré
  await alice.locator("#adEvent").selectOption("trade_proposed");
  await alice.waitForFunction(() => document.querySelectorAll("#adLog .dtable tbody tr").length === 1);
  // Modération
  await alice.locator('[data-report] [data-resolve="resolved"]').click();
  await alice.locator(".note", { hasText: "Aucun signalement en attente" }).waitFor();
  assert.equal(fake.reports[0].status, "resolved");
  assert.deepEqual(alice.errors, []);
  assert.deepEqual(bob.errors, []);
  await alice.context().close();
  await bob.context().close();
});

test("Héros Transcendants : logo de secours, révélation, plein écran et retour à la fiche", async t => {
  const page = await openApp(env.browser, env.url);
  t.after(() => page.context().close());
  await page.setViewportSize({ width:390, height:844 });
  const image = route => route.fulfill({ contentType:"image/svg+xml",
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="500"><rect width="360" height="500" fill="navy"/></svg>' });
  const logo = "https://images.scrydex.com/pokemon/me2pt5-logo/logo";
  await page.route(logo, image);
  const base = "https://assets.tcgdex.net/fr/me/me02.5";
  const set = { id:"me02.5", name:"Héros Transcendants", serie:{id:"me", name:"Méga-Évolution"},
    logo:base+"/logo", cardCount:{total:2,official:2}, cards:["001","002"].map(localId =>
      ({id:"me02.5-"+localId, localId, name:"Carte "+localId, image:base+"/"+localId})) };
  await page.route("**/sets/me02.5", route => route.fulfill({json:set}));
  await page.route("**/cards/me02.5-*", route => {
    const special = route.request().url().endsWith("001");
    return route.fulfill({json:{...set.cards[special ? 0 : 1], rarity:special ? "Illustration spéciale rare" : "Commune"}});
  });
  // Le premier visuel échoue, seule la version anglaise fonctionne.
  await page.route("https://assets.tcgdex.net/en/me/me02.5/*/high.webp", image);
  await page.evaluate(() => { location.hash = "set-me02.5"; });
  await page.waitForFunction(url => {
    const img = document.querySelector(".expansion img.logo");
    return img?.naturalWidth > 0 && img.src === url;
  },logo);
  await page.click('[data-open="me02.5-001"]');
  await page.waitForSelector(".art-stage.rare");
  await page.click(".replay");
  assert.ok(await page.evaluate(() => document.querySelector(".holo-card").getAnimations()
    .some(a => a.animationName === "turn-card")));
  await page.click(".holo-open");
  const viewer = page.locator("#viewer[open]");
  await viewer.waitFor();
  assert.equal((await viewer.boundingBox()).width,390);
  await viewer.locator(".zoom-in").click();
  assert.equal(await viewer.locator(".zoom-reset").innerText(),"150 %");
  await page.keyboard.press("Escape");
  await viewer.waitFor({state:"hidden"});
  assert.ok(await page.locator("#dlg[open] #dlgOwn").isVisible());
  await page.click("#dlg .close");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.click('[data-open="me02.5-002"]');
  await page.click(".art-tools [data-enlarge]");
  assert.equal(await viewer.evaluate(el => el.getAnimations({subtree:true}).length),0);
  await viewer.locator(".viewer-close").click();
  assert.deepEqual(page.errors,[]);
});

test("navigation : Collection, Classeurs, Scanner, Échanges, Plus ; l'accueil liste toutes les extensions", async t => {
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true } } });
  t.after(() => page.context().close());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#allSets .hserie").first().waitFor();
  // Mobile : cinq entrées dans la barre du bas, dans cet ordre (plus de tiroir « Extensions »)
  const barre = await page.locator(".sections > .btn, #moreBtn").evaluateAll(l => l.filter(e => e.checkVisibility())
    .sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).map(e => e.textContent.replace(/\s+/g, " ").trim()));
  assert.deepEqual(barre.map(x => x.replace(/\d+$/, "").trim()), ["Collection", "Classeurs", "Scanner", "Échanges", "Plus"]);
  assert.equal(await page.locator("aside.side").isVisible(), false);
  // Accueil : l'extension commencée, puis toutes les extensions par série (repliées) avec une recherche
  assert.match(await page.locator("#mineShelf").innerText(), /Mes extensions[\s\S]*Écarlate et Violet[\s\S]*1 \/ 4 cartes/);
  assert.match(await page.locator("#allSets summary").innerText(), /Écarlate et Violet\s+2 extensions · 1 carte/);
  await page.locator("#homeQ").fill("paldea");
  assert.deepEqual(await page.locator("#allSets .setlink").evaluateAll(l => l.map(a => a.getAttribute("href"))), ["#set-sv02"]);
  await page.locator("#homeQ").fill("zzz");
  await page.locator("#allSets .empty").waitFor();
  await page.locator("#homeQ").fill("");
  await page.locator("#allSets summary").click();
  await page.locator('#allSets .setlink[href="#set-sv01"]').click();
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  assert.equal(await page.locator(".overview").isVisible(), false, "le bandeau « Ma collection » reste sur l'accueil");
  // Ordinateur : la liste des extensions accompagne la page d'une extension, et elle seule
  await page.setViewportSize({ width: 1280, height: 900 });
  assert.equal(await page.locator("aside.side").isVisible(), true);
  await page.locator(".sections .home-link").click();
  await page.locator("#allSets .hserie").first().waitFor();
  assert.equal(await page.locator("aside.side").isVisible(), false);
  assert.equal(await page.locator(".overview").isVisible(), true);
  assert.deepEqual(page.errors, []);
});

test("mobile : le panneau des réglages passe au-dessus de la page", async t => {
  const page = await openApp(env.browser, env.url);
  t.after(() => page.context().close());
  await page.setViewportSize({ width:390, height:844 });
  await page.locator("#allSets .hserie").first().waitFor();
  await page.click("#moreBtn");
  for(const sel of ["#lang", "#priceMode", "#exportBtn", "#menuLegal"]){
    const top = await page.locator(sel).evaluate(el => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return hit === el || el.contains(hit);
    });
    assert.ok(top, sel + " est recouvert par le contenu de la page");
  }
  assert.deepEqual(page.errors,[]);
});

test("accueil : Explorer et Calendrier côte à côte, entiers à l'écran, avec ou sans carte ; plus dans le menu « Plus »", async () => {
  for(const storage of [{}, { "pk.owned": { "sv01-001": true } }]){
    const page = await openApp(env.browser, env.url, { storage });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#allSets .hserie").first().waitFor();
    for(const sel of ["#exploreBtn", "#calBtn"]) assert.equal(await entierVisible(page, sel), true, `${sel} entier à l'écran sans défiler`);
    const [a, b] = await page.locator(".home-tiles a").evaluateAll(l => l.map(e => e.getBoundingClientRect().top));
    assert.equal(a, b, "sur la même rangée");
    assert.equal(await page.locator('#settings a[href="#explorer"], #settings a[href="#calendrier"]').count(), 0);
    await page.locator("#exploreBtn").click();
    await page.locator("#exPokeQ").waitFor();
    await page.goBack();
    await page.locator("#calBtn").click();
    await page.locator("h1", { hasText: "Calendrier des sorties" }).waitFor();
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});

test("calendrier des sorties : France et Japon, filtres et liens vers les extensions", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator('input[data-own="sv01-001"]').check();
  await page.click(".sections .home-link"); await page.locator("#calBtn").click();
  await page.locator("h1", { hasText: "Calendrier des sorties" }).waitFor();
  assert.equal(await page.locator(".cal-next-card").count(), 2, "un compte à rebours par pays");
  assert.ok(await page.locator(".cal-set.jp").count() > 10);
  assert.ok(await page.locator(".cal-set.fr").count() > 10);
  assert.equal(await page.locator(".cal-today").count(), 1);
  // Les extensions françaises rappellent leur origine japonaise et la carte possédée
  const ev = page.locator("#cal-sv01");
  assert.match(await ev.innerText(), /Adaptée de Écarlate ex, Violet ex, ≈ 2 mois plus tard/);
  assert.doesNotMatch(await page.locator(".cal").innerText(), /[\u3040-\u30ff\u4e00-\u9fff]/, "aucun texte en japonais");
  assert.match((await ev.locator(".cal-open").textContent()).replace(/\s+/g, " "), /· 1 carte à moi/);
  // Lien vers l'extension japonaise d'origine
  await ev.locator('[data-cal-goto="SV1S"]').click();
  await page.locator("#cal-SV1S.flash").waitFor();
  // Filtre « Japon » : plus aucune extension française, choix mémorisé
  await page.locator('[data-cal-show="jp"]').click();
  assert.equal(await page.locator(".cal-set.fr").count(), 0);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pk.calShow"))), "jp");
  await page.locator('[data-cal-show="both"]').click();
  // Ouvrir l'extension depuis le calendrier
  await page.locator('#cal-sv01 .cal-open').click();
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  assert.equal(await page.locator(".cal").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("calendrier : Précédent après « Ouvrir l'extension » rend la position dans la frise (logos introuvables compris)", async () => {
  // Les logos ne se chargent pas ici (comme hors ligne) : leurs blocs disparaissent après coup
  const page = await openApp(env.browser, env.url, { hash: "calendrier" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#cal-sv01 .cal-open").waitFor();
  // Défiler progressivement jusqu'aux deux tiers de la frise (les logos tombent en chemin)
  const max = await page.evaluate(() => document.documentElement.scrollHeight);
  for(let y = 0; y < max * 0.6; y += 500){ await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(30); }
  await page.waitForTimeout(600);
  const repere = await page.evaluate(() => { const e = [...document.querySelectorAll(".cal-set[id]")].find(x => x.getBoundingClientRect().top > 150); return { id: e.id, top: e.getBoundingClientRect().top }; });
  assert.ok(await page.evaluate(() => scrollY) > 1000, "frise descendue");
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.goBack();
  await page.locator("#" + repere.id).waitFor();
  await page.waitForTimeout(800);   // le temps que les logos introuvables tombent
  const top = await page.evaluate(id => document.getElementById(id).getBoundingClientRect().top, repere.id);
  assert.ok(Math.abs(top - repere.top) < 4, `même carte au même endroit : ${top} au lieu de ${repere.top} (avant : retour tout en haut)`);
  // Changer de pays affiché repart en haut (la liste change), comme avant
  await page.locator('[data-cal-show="jp"]').click();
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.locator('[data-cal-show="both"]').click();
  // Revenir puis repartir aussitôt (pendant le recalage) : la page suivante n'est pas défilée à sa place
  for(let y = 0; y < max * 0.6; y += 500){ await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(30); }
  await page.waitForTimeout(300);
  await page.evaluate(() => { const d = document.createElement("div"); d.id = "cale"; d.style.height = "20000px"; document.body.append(d); location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.evaluate(() => { location.hash = "calendrier"; });
  await page.locator("#main > .cal").waitFor();
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.waitForTimeout(1000);
  assert.ok(await page.evaluate(() => scrollY) < 50, "la page Classeurs reste en haut (avant : défilée à la position du calendrier)");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("imprimer les cartes manquantes : filigrane choisi, PDF à taille réelle et impression directe", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  // Images des cartes : une vraie image (servie en CORS) sauf pour Dracaufeu, introuvable → fiche de remplacement
  const png = require("node:fs").readFileSync(require("node:path").join(__dirname, "../../icons/icon-512.png"));
  await page.context().route("https://assets.tcgdex.net/**", route => route.request().url().includes("/004/")
    ? route.fulfill({ status: 404, body: "" })
    : route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png }));
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator('input[data-own="sv01-001"]').check();

  await page.locator(".acts summary").click();
  await page.locator("#printMissing").click();
  await page.locator("#dlg h2", { hasText: "Imprimer les cartes manquantes" }).waitFor();
  assert.match(await page.locator("#prSum").textContent(), /3 cartes manquantes · 1 feuille A4 · 9 cartes par feuille/);
  assert.equal(await page.locator("#prMark").inputValue(), "MANQUANTE", "filigrane par défaut");
  await page.locator("#prMark").fill("  À  TROUVER ");
  assert.equal((await ls(page, "pk.print")).mark, "À TROUVER", "choix mémorisé");

  // PDF : une feuille, trois cartes à 63 × 88 mm, titre de l'extension
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#prPdf").click()]);
  assert.equal(dl.suggestedFilename(), "cartes-manquantes-sv01.pdf");
  const pdf = require("node:fs").readFileSync(await dl.path()).toString("latin1");
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF\n"));
  assert.match(pdf, /\/Count 1 >>/);
  assert.equal((pdf.match(/\/Filter \/DCTDecode/g) || []).length, 3);
  assert.equal((pdf.match(/q 178\.58 0 0 249\.45 [\d.]+ [\d.]+ cm \/I\d Do Q/g) || []).length, 3);
  await page.locator("#prNote", { hasText: "PDF prêt : 1 feuille. 1 carte sans image" }).waitFor();

  // Impression directe : page d'impression à taille réelle dans un cadre invisible
  await page.locator("#prPrint").click();
  await page.locator("#prNote", { hasText: "Fenêtre d'impression ouverte" }).waitFor();
  const sheet = await page.evaluate(() => {
    const d = document.querySelector("iframe[aria-hidden]")?.contentDocument;
    return d && { pages: d.querySelectorAll(".pg").length, imgs: [...d.images].map(i => [i.style.width, i.style.height]),
      css: d.querySelector("style").textContent.includes("@page{size:210mm 297mm;margin:0}") };
  });
  assert.deepEqual(sheet, { pages: 1, imgs: [["63mm", "88mm"], ["63mm", "88mm"], ["63mm", "88mm"]], css: true });

  // Extension complète : plus de bouton
  await page.locator("#dlg .close").click();
  for(const id of ["sv01-002", "sv01-003", "sv01-004"]) await page.locator(`input[data-own="${id}"]`).check();
  assert.equal(await page.locator("#printMissing").isHidden(), true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Le lien est entier dans l'écran et rien ne le recouvre (barre du bas comprise), mesuré en une fois
const entierVisible = (page, sel) => page.evaluate(sel => {
  const el = document.querySelector(sel), r = el.getBoundingClientRect();
  const dedans = r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth;
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;   // milieux des bords (pastille arrondie)
  const pts = [[cx, r.top + 2], [cx, r.bottom - 2], [r.left + r.height / 2, cy], [r.right - r.height / 2, cy]];
  return dedans && pts.every(([x, y]) => el.contains(document.elementFromPoint(x, y)));
}, sel);

test("accueil : taper un Pokémon dans « Chercher une extension » propose ses cartes, juste sous le champ", async () => {
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#allSets .hserie").first().waitFor();
  await page.waitForFunction(() => pokeNamesList.length > 0);
  await page.locator("#homeQ").click();   // comme un doigt : le champ vient à l'écran
  // Le clavier du téléphone (non simulé ici) couvrira le bas de l'écran : le champ monte en haut, sauf si
  // la page est déjà défilée au maximum (rien en dessous ne pourrait alors être caché par lui).
  assert.equal(await page.evaluate(() => {
    const top = document.querySelector(".home-find").getBoundingClientRect().top;
    return top <= 40 || Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight;
  }), true, "le champ monte en haut de l'écran au toucher");
  await page.locator("#homeQ").pressSequentially("Dracaufeu ex");
  const lien = page.locator("#homePoke a");
  await lien.first().waitFor();
  assert.deepEqual(await lien.allInnerTexts(), ["Dracaufeu"], "le suffixe « ex » est ignoré");
  assert.equal(await lien.getAttribute("aria-label"), "Voir les cartes de Dracaufeu");
  assert.equal(await page.locator(".home-explore").isVisible(), false, "le lien générique cède la place");
  assert.equal(await entierVisible(page, "#homePoke a"), true, "proposition entière à l'écran, sans défiler, non couverte");
  assert.match(await page.locator("#allSets").innerText(), /Aucune extension trouvée/);
  await lien.click();
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.evaluate(() => location.hash), "#pokemon-6", "un toucher ouvre ses cartes, sans retaper");
  // Retour à l'accueil : début de nom → 3 propositions au plus
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#homeQ").fill("drac");
  await page.locator("#homePoke a").first().waitFor();
  const noms = await page.locator("#homePoke a").allInnerTexts();
  assert.ok(noms.length >= 1 && noms.length <= 3, `au plus 3 propositions (${noms.length})`);
  assert.equal(noms[0], "Dracaufeu");
  for(let i = 0; i < noms.length; i++) assert.equal(await entierVisible(page, `#homePoke li:nth-child(${i + 1}) a`), true, `proposition ${i + 1} entière à l'écran`);
  // Une extension se cherche comme avant ; un nombre ou une seule lettre ne propose aucun Pokémon
  for(const t of ["Écarlate", "151", "p"]){
    await page.locator("#homeQ").fill(t);
    assert.equal(await page.locator("#homePoke").isVisible(), false, `aucune proposition pour « ${t} »`);
    assert.equal(await page.locator(".home-explore").isVisible(), true, `le lien Explorer reste pour « ${t} »`);
  }
  await page.locator("#homeQ").fill("Écarlate");
  assert.ok(await page.locator("#allSets .setlink").count() > 0, "« Écarlate » filtre les extensions comme avant");
  assert.equal(await page.locator("#homePokeSr").textContent(), "", "plus rien d'annoncé");
  // Lecteur d'écran : les propositions sont annoncées ; changer de langue renomme les pastilles
  await page.locator("#homeQ").fill("dracau");
  await page.locator("#homePoke a").first().waitFor();
  assert.equal(await page.locator("#homePokeSr").textContent(), "Pokémon : Dracaufeu");
  await page.locator("#moreBtn").click();
  await page.locator("#lang").selectOption("en");
  await page.locator("#homePoke a", { hasText: "Charizard" }).waitFor();
  assert.equal(await page.locator("#homeQ").inputValue(), "dracau", "la saisie est gardée");
  assert.equal(await page.locator("#homePoke a").getAttribute("aria-label"), "Voir les cartes de Charizard");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("accueil : la proposition arrive aussi si la liste des Pokémon se charge après la saisie", async () => {
  let lacher;
  const retenue = new Promise(r => { lacher = r; });
  const page = await openApp(env.browser, env.url, { prepare: ctx => ctx.route(/pokemon-names\.json$/, async route => { await retenue; await route.continue(); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#homeQ").fill("Évoli");
  assert.equal(await page.locator("#homePoke").isVisible(), false, "liste pas encore là");
  lacher();
  await page.locator("#homePoke a").first().waitFor();
  assert.deepEqual(await page.locator("#homePoke a").allInnerTexts(), ["Évoli"]);
  assert.equal(await page.locator("#homePoke a").getAttribute("aria-label"), "Voir les cartes d’Évoli");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("accueil : liste des Pokémon injoignable au démarrage → nouvel essai à la saisie", async () => {
  let essais = 0;
  const page = await openApp(env.browser, env.url, { prepare: ctx => ctx.route(/pokemon-names\.json$/, route => (++essais === 1 ? route.abort() : route.continue())) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#allSets .hserie").first().waitFor();
  await page.waitForFunction(() => pokeNames === null);   // 1er chargement échoué
  await page.locator("#homeQ").fill("Mew");
  await page.locator("#homePoke a").first().waitFor();
  assert.deepEqual(await page.locator("#homePoke a").allInnerTexts(), ["Mew", "Mewtwo"]);
  assert.equal(essais, 2);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("explorer : toutes les cartes d'un illustrateur et d'un Pokémon, toutes extensions confondues", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  // Depuis la fiche d'une carte : lien vers l'illustrateur
  await page.locator('[data-open="sv01-001"]').first().click();
  // Petites icônes avec infobulle à côté du nom du Pokémon et de l'illustrateur (pas de gros boutons)
  await page.locator('#dlg h2 .ex-ico').waitFor();
  assert.equal(await page.locator('#dlg h2 .ex-ico').getAttribute("href"), "#pokemon-25");
  assert.equal(await page.locator('#dlg h2 .ex-ico').locator(".tip").textContent(), "Toutes les cartes de Pikachu");
  const link = page.locator('#dlg .sub .ex-ico');
  assert.equal(await link.getAttribute("aria-label"), "Toutes les cartes illustrées par Atsuko Nishida");
  await link.click();
  assert.equal(await page.locator("#dlg").evaluate(d => d.open), false, "la fiche se ferme");
  await page.locator('.card[data-id="sv02-001"]').waitFor();
  assert.equal(decodeURIComponent(await page.evaluate(() => location.hash)), "#illustrateur-Atsuko Nishida");
  assert.match(await page.locator(".sethead h1").innerText(), /Atsuko Nishida/);
  assert.deepEqual(await page.locator("#grid .card").evaluateAll(l => l.map(e => e.dataset.id)), ["sv02-001", "sv01-001"],
    "deux extensions, la plus récente d'abord");
  assert.match(await page.locator('.card[data-id="sv02-001"] .cset').innerText(), /Évolutions à Paldea/);
  // Cocher une carte ici l'enregistre avec sa vraie extension
  await page.locator('input[data-own="sv02-001"]').check();
  assert.equal((await ls(page, "pk.ownedMeta"))["sv02-001"].setId, "sv02");
  assert.equal(await page.locator("#kOwned").innerText(), "1/2");
  // Tri inverse
  await page.locator("#sort").selectOption("num");
  assert.deepEqual(await page.locator("#grid .card").evaluateAll(l => l.map(e => e.dataset.id)), ["sv01-001", "sv02-001"]);
  // Page Explorer : recherche d'un Pokémon par son nom (sans accent ni majuscule)
  await page.click(".sections .home-link"); await page.locator("#exploreBtn").click();
  await page.locator("#exPokeQ").fill("mew");
  await page.locator("#exPoke button").click();
  await page.locator('.card[data-id="sv02-002"]').waitFor();
  assert.equal(await page.evaluate(() => location.hash), "#pokemon-151");
  assert.equal(await page.locator("#grid .card").count(), 1);
  assert.match(await page.locator(".sethead").innerText(), /Pokémon n° 151[\s\S]*Mew/i);
  // Complétion : « drac » propose Dracaufeu (avec son nom anglais), choisi au clavier
  await page.click(".sections .home-link"); await page.locator("#exploreBtn").click();
  await page.locator("#exPokeQ").fill("drac");
  const opt = page.locator("#exPokeQList li").first();
  await opt.waitFor();
  assert.match(await opt.innerText(), /Dracaufeu[\s\S]*Charizard · n° 6/);
  assert.equal(await page.locator("#exPokeQ").getAttribute("aria-expanded"), "true");
  await page.locator("#exPokeQ").press("ArrowDown");
  await page.locator("#exPokeQ").press("Enter");
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.evaluate(() => location.hash), "#pokemon-6");
  assert.match(await page.locator(".sethead h1").innerText(), /Dracaufeu/);
  // Complétion des illustrateurs : on touche une suggestion
  await page.click(".sections .home-link"); await page.locator("#exploreBtn").click();
  await page.locator("#exIllusQ").fill("himeno");
  await page.locator("#exIllusQList li", { hasText: "Kagemaru Himeno" }).click();
  await page.locator('.card[data-id="sv01-002"]').waitFor();
  assert.equal(decodeURIComponent(await page.evaluate(() => location.hash)), "#illustrateur-Kagemaru Himeno");
  // Recherche d'un illustrateur approchant : suggestions
  await page.click(".sections .home-link"); await page.locator("#exploreBtn").click();
  await page.locator("#exIllusQ").fill("planeta");
  await page.locator("#exIllus button").click();
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  // Un nom inconnu : message clair
  await page.click(".sections .home-link"); await page.locator("#exploreBtn").click();
  await page.locator("#exPokeQ").fill("Zzzz");
  await page.locator("#exPoke button").click();
  await page.locator("#exPokeMsg", { hasText: "Aucun Pokémon" }).waitFor();
  // Retour à une extension normale : tri par numéro
  await page.evaluate(() => location.hash = "set-sv01");
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  assert.equal(await page.locator("#sort").inputValue(), "num");
  assert.deepEqual(page.errors, []);
});

test("prix automatiques et évolution de la valeur : ajouts du jour et cartes en baisse retrouvées", async () => {
  const C = require("../../js/core.js");
  const yesterday = C.localDay(new Date(Date.now() - 86400000));
  // Hier : Pikachu valait 6 €, Mew 12 €. Aujourd'hui Pikachu est à 5 € et Salamèche (2 €) a été ajouté.
  const hist = C.recordValue(null, yesterday, { "sv01-001": [6, 1], "sv02-002": [12, 1] }, "avg30");
  const page = await openApp(env.browser, env.url, { storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true, "sv02-002": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche"),
      "sv02-002": { ...meta("sv02-002", "Mew"), set: "Évolutions à Paldea" } },
    "pk.valueHist": hist,
  } });
  // À l'ouverture, la valeur se recalcule toute seule (aucun clic sur « Calculer la valeur »)
  await page.waitForFunction(() => document.querySelector("#gValue").textContent.includes("19,00"));
  const trend = page.locator("#gTrend");
  await trend.waitFor();
  assert.match(await trend.textContent(), /▲ \+1,00\s€ depuis hier/);
  await trend.click();
  const dlg = page.locator("#dlg");
  await dlg.locator("h2", { hasText: "Évolution de ma collection" }).waitFor();
  assert.match(await dlg.locator(".hsum").textContent(), /Cartes ajoutées.*\+2,00/s);
  assert.match(await dlg.locator(".hsum").textContent(), /Baisses de prix.*−1,00/s);
  const down = dlg.locator("details.hlist", { hasText: "Cartes en baisse (1)" });
  assert.equal(await down.getAttribute("open"), "", "la liste des baisses est ouverte d'emblée");
  assert.match(await down.locator(".hrow").textContent(), /Pikachu.*6,00\s€ → 5,00\s€/s);
  // Toucher la carte en baisse ouvre sa fiche
  await down.locator('[data-hopen="sv01-001"]').click();
  await dlg.locator("h2", { hasText: "Pikachu" }).waitFor();
  await dlg.locator(".close").click();
  assert.equal((await ls(page, "pk.valueHist")).ref.d, yesterday, "historique gardé sur l'appareil");

  // En entrant dans une extension, tous les prix se chargent seuls, y compris des cartes non possédées
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.waitForFunction(() => document.querySelector("#pnote")?.textContent === "4/4 prix chargés");
  assert.equal(await page.locator("[data-price]").count(), 0, "plus aucun bouton « voir le prix »");
  assert.match(await page.locator('.card[data-id="sv01-004"] .price').textContent(), /30,00/);
  assert.equal(await page.locator('.card[data-id="sv01-001"] .drop').count(), 1, "Pikachu marqué en baisse dans la grille");
  assert.equal(await page.locator('.card[data-id="sv01-002"] .drop').count(), 0);
  assert.equal(await page.locator("#loadPrices").textContent(), "Actualiser les prix");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("accueil : lien « en classeur · à ranger » vers les classeurs, qui suit chaque rangement", async () => {
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-004": true },
    "pk.binders": { b1: { id: "b1", name: "Rangement", cols: 3, rows: 3, sheets: 1, duplex: false, created: 1, updated: 1,
      slots: ["sv01-001", "sv01-003"], tray: ["sv01-002"] } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#allSets .hserie").first().waitFor();
  assert.equal(await page.locator("h1").innerText(), "Ma collection");
  // Possédées → rangées : sv01-003 (non possédée) ne compte pas, le bac compte comme rangé
  assert.equal(await page.locator("#gShelved").innerText(), "2");
  assert.equal(await page.locator("#gShelvedTxt").innerText(), "en classeur · 1 à ranger");
  // « 1 à ranger » ouvre le rangement de cette carte (avec le classeur existant proposé)…
  await page.locator("#gShelf").click();
  await page.locator(".bd-shelve h2", { hasText: "Ranger 1 carte dans un classeur" }).waitFor();
  assert.deepEqual(await page.locator(".bd-shelve .bs-loose input").evaluateAll(l => l.map(i => i.dataset.id)), ["sv01-004"]);
  await page.locator(".bd-shelve .close").click();
  // … et la page des classeurs donne les mêmes chiffres dans son résumé
  await page.locator("#binderBtn").click();
  await page.locator("h1", { hasText: "Mes classeurs" }).waitFor();
  assert.match(await page.locator(".bs").innerText(), /1 carte à ranger/);
  await page.evaluate(() => { binders = {}; updateShelved(); });
  assert.equal(await page.locator("#gShelvedTxt").innerText(), "en classeur · 3 à ranger");
  // Calendrier : depuis l'accueil ; le menu « Plus » resté ouvert se referme en changeant de page
  await page.locator("#moreBtn").click();
  assert.equal(await page.locator("#moreBtn").getAttribute("aria-expanded"), "true");
  await page.locator(".sections .home-link").click();
  await page.locator("#calBtn").click();
  await page.locator("h1", { hasText: "Calendrier des sorties" }).waitFor();
  assert.equal(await page.locator("#moreBtn").getAttribute("aria-expanded"), "false");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("message par-dessus une fenêtre : une erreur de saisie dans la fiche carte se voit", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#myPrice").waitFor({ state: "attached" });
  await page.evaluate(() => { document.querySelector("#myPrice").closest("details").open = true; });
  await page.locator("#myPrice").fill("-1");
  await page.locator("#myPriceSave").click();
  await page.locator("#toast").waitFor();
  // Le message est au premier plan : rien (ni la fenêtre modale) ne le recouvre. Il laisse passer les touchers
  // (pointer-events:none) : on le rend « touchable » le temps de la mesure, sinon elementFromPoint l'ignore.
  const auPremierPlan = t => { t.style.pointerEvents = "auto"; const r = t.getBoundingClientRect();
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); t.style.pointerEvents = ""; return t.contains(e); };
  const vu = await page.locator("#toast").evaluate((t, f) => {
    const r = t.getBoundingClientRect(), devant = eval(f)(t);
    return { texte: t.textContent, devant, dansEcran: r.top >= 0 && r.bottom <= innerHeight, fenetre: !!document.querySelector("dialog[open]") };
  }, auPremierPlan.toString());
  assert.deepEqual(vu, { texte: "Montant non compris. Exemple : 4,50 ou 1200,50.", devant: true, dansEcran: true, fenetre: true });
  assert.equal(await page.locator("#toast").getAttribute("role"), "status", "annoncé aux lecteurs d'écran");
  // Il disparaît toujours tout seul
  await page.locator("#toast").waitFor({ state: "hidden" });
  // La fiche se redessine (autre carte) : le message survit et reste devant
  await page.evaluate(() => toast("Pendant la fiche"));
  await page.evaluate(() => openCard("sv01-001"));   // réécrit la fenêtre (innerHTML), attendu jusqu'au bout
  await page.locator("#myPrice").waitFor({ state: "attached" });
  assert.equal(await page.locator("#toast").evaluate(t => t.isConnected && t.matches(":popover-open") && !!t.closest("dialog[open]")), true, "relogé après réécriture");
  // Fenêtre refermée : le message suivant revient sur la page, visible lui aussi
  await page.locator("#dlg .close").click();
  await page.locator("dialog[open]").waitFor({ state: "detached" });
  await page.evaluate(() => toast("Hors fenêtre"));
  assert.deepEqual(await page.locator("#toast").evaluate((t, f) => [t.parentNode === document.body, eval(f)(t)], auPremierPlan.toString()), [true, true]);
  // … et il laisse passer les touchers vers ce qu'il recouvre (barre du classeur, boutons)
  assert.equal(await page.locator("#toast").evaluate(t => getComputedStyle(t).pointerEvents), "none");
  // Rouvrir la fiche puis se tromper encore : le message s'affiche toujours, sans erreur
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#myPrice").waitFor({ state: "attached" });
  await page.evaluate(() => { document.querySelector("#myPrice").closest("details").open = true; });
  await page.locator("#myPrice").fill("-3");
  await page.locator("#myPriceSave").click();
  assert.equal(await page.locator("#toast").evaluate(t => t.checkVisibility() && !!t.closest("dialog[open]") && t.textContent), "Montant non compris. Exemple : 4,50 ou 1200,50.");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche carte sur téléphone : ajouter un exemplaire montre le résumé des doubles à l'écran", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  const plus = page.locator('#mine [data-step="q"][data-d="1"]');
  await plus.waitFor();
  await page.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))));
  // Entier dans la partie visible de la fiche (et de l'écran), sans que l'utilisateur ait défilé
  const vu = sel => page.locator(sel).evaluate(el => {
    const r = el.getBoundingClientRect(), d = el.closest("dialog").getBoundingClientRect();
    return r.top >= Math.max(0, d.top) && r.bottom <= Math.min(innerHeight, d.bottom);
  });
  for(const n of [2, 3]){
    await plus.click();
    await page.locator("#mCopies .copies-head").waitFor();
    assert.match(await page.locator("#mCopies .copies-head").innerText(), new RegExp(`${n - 1} double`));
    assert.equal(await vu("#mCopies .copies-head"), true, `résumé visible après ${n} exemplaires`);
    assert.equal(await vu('#mine [data-step="q"][data-d="1"]'), true, "le bouton « + » reste à portée");
  }
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Message d'état écrit sous le bouton touché, dans une fenêtre : sur téléphone il doit apparaître à l'écran.
// Le bouton est d'abord amené tout en bas de l'écran (l'utilisateur a défilé juste assez pour le toucher).
async function toucherEnBas(page, sel){
  await page.locator(sel).evaluate(el => el.scrollIntoView({ block: "end" }));
  await page.locator(sel).click();
}
const aLEcran = (page, sel) => page.locator(sel).evaluate(el => {
  const r = el.getBoundingClientRect(), d = el.closest("dialog")?.getBoundingClientRect();
  // 1 px de marge : arrondis sous-pixel au bord de la fenêtre
  return r.height > 0 && r.top >= Math.max(0, d ? d.top : 0) - 1 && r.bottom <= Math.min(innerHeight, d ? d.bottom : innerHeight) + 1;
});

test("messages sous le bouton touché, sur téléphone : inscription, échange, impression", async () => {
  const BOB2 = "bbbbbbbb-0000-0000-0000-000000000002";
  // 1. Inscription : mots de passe différents
  let fake = new FakeServer();
  let page = await openApp(env.browser, env.url, { fake });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#accountBtn").click();
  await page.locator("[data-mode=signup]").click();
  await page.fill("[name=first_name]", "A"); await page.fill("[name=last_name]", "B"); await page.fill("[name=birth_date]", "2000-01-01");
  await page.fill("[name=pseudo]", "Zed_1"); await page.fill("[name=email]", "z@x.test");
  await page.fill("[name=password]", "abcdefgh"); await page.fill("[name=password2]", "autrechose");
  await toucherEnBas(page, "#authForm button[type=submit]");
  await page.waitForFunction(() => /pas identiques/.test(document.querySelector("#acMsg")?.textContent));
  assert.equal(await aLEcran(page, "#acMsg"), true, "erreur d'inscription visible");
  // Une erreur a la barre rouge, une confirmation non
  const barre = () => page.locator("#acMsg").evaluate(e => {
    const i = document.createElement("i"); i.style.color = "var(--bad)"; document.body.append(i);
    const rouge = getComputedStyle(i).color; i.remove(); return getComputedStyle(e).borderLeftColor === rouge; });
  assert.equal(await barre(), true, "erreur : barre rouge");
  assert.equal(await aLEcran(page, "#authForm button[type=submit]"), true, "le bouton reste visible");
  await page.locator(".authtabs [data-mode=login]").click();
  await page.locator("[data-mode=forgot]").click();
  await page.fill("[name=email]", "z@x.test");
  await page.locator("#authForm button[type=submit]").click();
  await page.locator("#acMsg", { hasText: "Lien envoyé" }).waitFor();
  assert.equal(await barre(), false, "confirmation : pas de barre rouge");
  assert.deepEqual(page.errors, []);
  await page.context().close();

  // 2. Échange : l'envoi échoue
  fake = new FakeServer();
  fake.addUser(ALICE, "a@x.test"); fake.addUser(BOB2, "b@x.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" }); fake.setProfile(BOB2, { pseudo: "Bob", visibility: "public" });
  // Deux cartes de chaque côté : la fenêtre dépasse l'écran et défile (cas mesuré)
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }, { card_id: "sv01-002", name: "Salamèche" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003" }, { card_id: "sv01-004" }]);
  fake.offers.set(BOB2, [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-004", name: "Dracaufeu ex" }]);
  fake.wants.set(BOB2, [{ card_id: "sv01-001" }, { card_id: "sv01-002" }]);
  const meta = (id, name) => ({ setId: "sv01", name, n: id.slice(5), img: null, setName: "Écarlate et Violet" });
  page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 }, "sv01-002": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".people li", { hasText: "Bob" }).locator("a", { hasText: "Voir" }).click();
  await page.locator("#propose").click();
  await page.locator("#bal .pill").waitFor();
  const orig = fake.handle.bind(fake);
  fake.handle = (me, m, a) => { if(m === "proposeTrade") throw new Error("network down"); return orig(me, m, a); };
  await toucherEnBas(page, "#sendBtn");
  await page.waitForFunction(() => { const m = document.querySelector("#sendMsg"); return m && m.textContent && m.textContent !== "Envoi…"; });
  assert.equal(await aLEcran(page, "#sendMsg"), true, "erreur d'envoi visible");
  assert.equal(await aLEcran(page, "#sendBtn"), true, "le bouton reste visible");
  assert.deepEqual(page.errors, []);
  await page.context().close();

  // 3. Impression des manquantes : « PDF prêt »
  page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".acts summary").click();
  await page.locator("#printMissing").click();
  await page.locator("#prPdf").waitFor();
  await toucherEnBas(page, "#prPdf");
  await page.waitForFunction(() => /PDF prêt|échoué/.test(document.querySelector("#prNote")?.textContent));
  assert.equal(await aLEcran(page, "#prNote"), true, "message d'impression visible");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("carte prioritaire depuis la fiche : étoile sur la vignette, reprise dans « Ce qu'il me manque »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  // Carte possédée : rien à prioriser
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg .price-main").waitFor();
  assert.equal(await page.locator("#dlgPrio").isHidden(), true, "pas de bouton pour une carte possédée");
  await page.locator("#dlg .close").click();
  // Carte manquante : un appui la marque
  await page.locator('[data-open="sv01-002"]').first().click();
  const b = page.locator("#dlgPrio");
  await b.waitFor();
  assert.equal(await b.getAttribute("aria-pressed"), "false");
  await b.click();
  assert.equal(await b.getAttribute("aria-pressed"), "true");
  assert.match(await page.locator("#toast").innerText(), /Carte prioritaire/);
  assert.deepEqual((await ls(page, "pk.wantPrefs")).priority, { "sv01-002": true }, "préférence enregistrée (et donc synchronisée)");
  await page.locator("#dlg .close").click();
  assert.equal(await page.locator('.card[data-id="sv01-002"] .tag.prio').count(), 1, "étoile sur la vignette");
  assert.equal(await page.locator('.card[data-id="sv01-003"] .tag.prio').count(), 0);
  // Même préférence que l'étoile de « Ce qu'il me manque »
  await page.evaluate(() => { location.hash = "echanges/manque"; });
  await page.locator('[data-prio="sv01-002"]').waitFor();
  assert.equal(await page.locator('[data-prio="sv01-002"]').getAttribute("aria-pressed"), "true");
  await page.locator('[data-prio="sv01-002"]').click();   // retirée ici…
  assert.deepEqual((await ls(page, "pk.wantPrefs")).priority, {});
  // … donc plus d'étoile dans l'extension, et le bouton de la fiche est relâché
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-002"]').waitFor();
  assert.equal(await page.locator('.card[data-id="sv01-002"] .tag.prio').count(), 0);
  await page.locator('[data-open="sv01-002"]').first().click();
  assert.equal(await page.locator("#dlgPrio").getAttribute("aria-pressed"), "false");
  // L'avoir enfin : le bouton disparaît
  await page.locator("#dlgPrio").click();
  await page.locator("#dlgOwn").check();
  assert.equal(await page.locator("#dlgPrio").isHidden(), true, "carte obtenue : plus de bouton");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("import d'une sauvegarde : un classeur déjà là n'est jamais écrasé, un classeur absent apparaît aussitôt", async () => {
  const Bdr = require("../../js/binder.js");
  const local = Bdr.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Mes préférées", content: ["sv01-001", "sv01-002", "sv01-003"], source: { kind: "pick" } });
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true }, "pk.binders": { b1: local } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#main", { hasText: "Mes préférées" }).waitFor();
  // Vieille sauvegarde : le même classeur, renommé et avec 1 seule carte ; plus un classeur absent d'ici
  const vieux = { ...local, name: "Favoris", slots: ["sv01-001", ...Array(8).fill(null)], updated: 1 };
  const autre = Bdr.create({ id: "b2", cols: 3, rows: 3, sheets: 1, name: "Échanges", content: [], source: { kind: "pick" } });
  await page.click("#moreBtn");
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ app: "cardfolio", version: 1, owned: [], binders: { b1: vieux, b2: autre } })) });
  await page.locator("#toast").waitFor();
  assert.equal(await page.locator("#toast").innerText(), "1 classeur récupéré ; 1 classeur déjà présent, gardé tel quel", "sauvegarde sans carte : pas de « Cartes déjà là »");
  const b = await ls(page, "pk.binders");
  assert.deepEqual(b.b1, JSON.parse(JSON.stringify(local)), "le classeur local reste identique (nom, pochettes, date)");
  assert.equal(b.b2.name, "Échanges");
  await page.locator("#main", { hasText: "Échanges" }).waitFor({ timeout: 5000 });   // visible sans recharger
  assert.equal(await page.locator("#main", { hasText: "Favoris" }).count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("import d'une vieille sauvegarde avec un compte : un classeur plus récent ailleurs, pas encore reçu, n'est pas écrasé", { timeout: 90000 }, async () => {
  const Bdr = require("../../js/binder.js");
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs" });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  // Un autre appareil crée « b9 » (pas encore reçu ici)
  const t = Date.now() - 60000;
  const recent = { ...Bdr.create({ id: "b9", cols: 3, rows: 3, sheets: 1, name: "Récent", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } }), updated: t };
  const doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE)));
  doc.prefs = { ...(doc.prefs || {}), "binder:b9": recent }; doc.stamps = { ...doc.stamps, "#binder:b9": t }; doc.updatedAt = t;
  fake.collections.set(ALICE, doc);
  // Ici, on importe une vieille sauvegarde qui contient « b9 » dans une version d'il y a un an
  const vieux = { ...recent, name: "Vieux", slots: ["sv01-001", ...Array(8).fill(null)], updated: Date.now() - 365 * 86400000 };
  await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ app: "cardfolio", version: 1, owned: [], binders: { b9: vieux } })) });
  await page.locator("#toast").waitFor();
  await page.evaluate(() => Cloud.sync());
  await page.waitForFunction(() => Cloud.syncStatus() === "ok" && binders.b9 && binders.b9.name === "Récent", null, { timeout: 10000 });
  assert.equal(fake.collections.get(ALICE).prefs["binder:b9"].name, "Récent", "le cloud garde la version récente");
  assert.equal((await ls(page, "pk.binders")).b9.name, "Récent", "et l'appareil la reçoit");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur supprimé puis restauré par import, deux appareils : la restauration tient, même après plusieurs synchros", { timeout: 120000 }, async () => {
  const Bdr = require("../../js/binder.js");
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const t = Date.now() - 3600000;
  const b9 = { ...Bdr.create({ id: "b9", cols: 3, rows: 3, sheets: 1, name: "À garder", content: ["sv01-001"], source: { kind: "pick" } }), updated: t };
  const pret = p => p.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  const synchro = async p => { await p.evaluate(() => Cloud.sync()); await p.waitForFunction(() => Cloud.syncStatus() === "ok"); };
  const a = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs" });
  const b = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "classeurs" });
  await pret(a); await pret(b);
  // Rempli après le chargement : la toute première synchro peut précéder js/binder.js (défaut antérieur, au backlog)
  fake.collections.set(ALICE, { v: 2, owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { "binder:b9": b9 }, stamps: { "#binder:b9": t }, updatedAt: t });
  await synchro(a); await synchro(b);
  await a.waitForFunction(() => !!binders.b9);
  // A supprime b9 ; B reçoit la suppression ; A synchronise encore deux fois
  await a.evaluate(() => { const n = { ...binders }; delete n.b9; binders = n; LS.set("pk.binders", binders); });
  await synchro(a); await synchro(b);
  await b.waitForFunction(() => !binders.b9);
  await synchro(a); await synchro(a);
  // A restaure b9 depuis une sauvegarde
  await a.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ app: "cardfolio", version: 1, owned: [], binders: { b9 } })) });
  await a.locator("#toast").waitFor();
  await synchro(a); await synchro(b);
  assert.ok(fake.collections.get(ALICE).prefs["binder:b9"], "restauré dans le cloud");
  await b.waitForFunction(() => !!binders.b9, null, { timeout: 5000 });
  assert.ok((await ls(a, "pk.binders")).b9, "et toujours sur A");
  assert.deepEqual(a.errors, []); assert.deepEqual(b.errors, []);
  await a.context().close(); await b.context().close();
});

test("import d'une sauvegarde : ajoute sans rien écraser, et le dit honnêtement", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 5, c: "NM", t: 1 } }, "pk.custom": { "sv01-001": 10 } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  // Vieille sauvegarde : la carte 001 y était en 1 exemplaire « PL » à 3 €, la 002 en plus
  const vieille = { app: "cardfolio", version: 1, date: "2026-01-01", owned: ["sv01-001", "sv01-002"],
    details: { "sv01-002": meta("sv01-002", "Salamèche") }, customPrices: { "sv01-001": 3 },
    items: { "sv01-001": { q: 1, c: "PL", t: 0 }, "sv01-002": { q: 2, c: "EX", t: 0 } } };
  const importer = async contenu => {
    await page.click("#moreBtn");
    assert.match(await page.locator(".menu-note").innerText(), /sans rien retirer ni modifier/);
    await page.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(contenu)) });
    await page.locator("#toast").waitFor();
    return page.locator("#toast").innerText();
  };
  assert.equal(await importer(vieille), "1 nouvelle carte ajoutée, 1 déjà dans ta collection");
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], { q: 5, c: "NM", t: 1 }, "exemplaires locaux intacts");
  assert.equal((await ls(page, "pk.custom"))["sv01-001"], 10, "prix perso local intact");
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true, "sv01-002": true });
  assert.deepEqual((await ls(page, "pk.items"))["sv01-002"], { q: 2, c: "EX", t: 0 }, "nouvelle carte avec ses exemplaires");
  await page.locator('.card.owned[data-id="sv01-002"]').waitFor();
  // Réimporter : rien de nouveau, et on le dit
  await page.locator("#toast").waitFor({ state: "hidden" });
  assert.equal(await importer(vieille), "Rien de nouveau : tout était déjà dans ta collection");
  // Un fichier qui n'est pas une sauvegarde ne touche à rien
  await page.locator("#toast").waitFor({ state: "hidden" });
  assert.equal(await importer({ hello: 1 }), "Ce fichier n'est pas une sauvegarde du classeur");
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true, "sv01-002": true });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("extension jamais ouverte, réseau coupé : message clair, puis elle s'affiche seule au retour du réseau", async () => {
  const page = await openApp(env.browser, env.url);
  await page.locator('#allSets .setlink[href="#set-sv02"]').first().waitFor({ state: "attached" });
  // Coupure : navigator.onLine passe à faux ; les réponses du faux TCGdex, elles, ignorent setOffline
  const coupe = route => route.abort("internetdisconnected");
  await page.route("https://api.tcgdex.net/**", coupe);
  await page.context().setOffline(true);
  await page.evaluate(() => { location.hash = "set-sv02"; });
  const msg = page.locator("#main .error");
  await msg.waitFor();
  assert.equal(await msg.innerText(), "Impossible de charger cette extension : pas de connexion internet. Nouvel essai automatique au retour du réseau ou sur l'app.");
  // Le réseau revient : la page se recharge seule, sans repasser par l'accueil
  await page.unroute("https://api.tcgdex.net/**", coupe);
  await page.context().setOffline(false);
  await page.locator('.card[data-id="sv02-001"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator("#main .error").count(), 0);
  // Une page déjà affichée n'est jamais rechargée par un retour sur l'app
  await page.evaluate(() => { window.__marque = document.querySelector('.card[data-id="sv02-001"]'); document.dispatchEvent(new Event("visibilitychange")); });
  await new Promise(r => setTimeout(r, 500));
  assert.equal(await page.evaluate(() => window.__marque === document.querySelector('.card[data-id="sv02-001"]')), true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("Explorer : une recherche qui échoue après que l'utilisateur est parti n'écrase pas la page où il est", async () => {
  const page = await openApp(env.browser, env.url);
  await page.locator('#allSets .setlink[href="#set-sv01"]').first().waitFor({ state: "attached" });
  // La recherche des cartes de Pikachu échoue, mais lentement
  await page.route("https://api.tcgdex.net/**/cards?**", route => setTimeout(() => route.abort().catch(() => {}), 1500));
  await page.evaluate(() => { location.hash = "pokemon-25"; });
  await page.locator("#main .loader").waitFor();
  await page.evaluate(() => { location.hash = "explorer"; });
  await new Promise(r => setTimeout(r, 2500));
  assert.equal(await page.locator("#main .error").count(), 0, "pas de message d'échec sur la page Explorer");
  assert.equal(await page.evaluate(() => location.hash), "#explorer");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("recherche sans accents : « evolutions » trouve l'extension, « salameche » la carte", async () => {
  const page = await openApp(env.browser, env.url);
  await page.locator("#homeQ").fill("evolutions a paldea");
  await page.locator('#allSets .setlink[href="#set-sv02"]').waitFor({ state: "attached" });
  assert.deepEqual(await page.locator("#allSets .setlink").evaluateAll(l => l.map(a => a.getAttribute("href"))), ["#set-sv02"]);
  await page.locator("#homeQ").fill("ECARLATE");
  await page.locator('#allSets .setlink[href="#set-sv01"]').waitFor({ state: "attached" });
  assert.deepEqual(await page.locator("#allSets .setlink").evaluateAll(l => l.map(a => a.getAttribute("href"))), ["#set-sv01"]);
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator("#q").fill("salameche");
  await page.waitForFunction(() => document.querySelectorAll("#main .card[data-id]").length === 1);
  assert.deepEqual(await page.locator("#main .card[data-id]").evaluateAll(l => l.map(c => c.dataset.id)), ["sv01-002"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("recherche par numéro imprimé : « 001/004 », « 1/4 », « #004 », « pikachu 001 »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const trouve = async (q, ids) => {
    await page.locator("#q").fill(q);
    await page.waitForFunction(n => document.querySelectorAll("#main .card[data-id]").length === n, ids.length);
    assert.deepEqual(await page.locator("#main .card[data-id]").evaluateAll(l => l.map(c => c.dataset.id)), ids, q);
  };
  await trouve("001/004", ["sv01-001"]);
  await trouve("1/4", ["sv01-001"]);
  await trouve("#004", ["sv01-004"]);
  await trouve("pikachu 001", ["sv01-001"]);
  await trouve("salameche 2", ["sv01-002"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("bouton Précédent : la fiche se ferme sans quitter la page ; une fenêtre de travail et une fiche ouverte juste après une navigation restent", async () => {
  const page = await openApp(env.browser, env.url);
  await page.setViewportSize({ width: 390, height: 844 });
  const ouvertes = () => page.evaluate(() => [...document.querySelectorAll("dialog[open]")].map(d => d.id));
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlg[open]").waitFor();
  await page.goBack();
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.equal(await page.evaluate(() => location.hash), "#set-sv01", "la fiche seule se ferme : la grille reste");
  await page.goBack();
  await page.waitForFunction(() => location.hash === "");
  assert.deepEqual(await ouvertes(), [], "second Précédent : l'accueil, sans fiche par-dessus");
  // Une fenêtre de travail (proposition d'échange, ici le scanner) n'est pas fermée : rien de perdu sans prévenir
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => new Promise(() => {}); });
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator("#scanBtn").click();
  await page.locator("#scanDlg[open]").waitFor();
  await page.evaluate(() => { location.hash = "explorer"; });
  await page.waitForFunction(() => location.hash === "#explorer");
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(await ouvertes(), ["scanDlg"]);
  await page.evaluate(() => closeScanner());
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  // Le code change l'adresse puis ouvre aussitôt une fenêtre : elle reste ouverte
  await page.evaluate(() => { location.hash = "set-sv02"; openCard("sv01-001"); });
  await page.waitForFunction(() => location.hash === "#set-sv02");
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(await ouvertes(), ["dlg"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("bouton Précédent : la fenêtre de connexion obligatoire (profil à compléter) reste ouverte", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await page.locator("#acDlg[open], dialog[open][data-locked]").first().waitFor();
  const avant = await page.evaluate(() => [...document.querySelectorAll("dialog[open][data-locked]")].map(d => d.id));
  assert.equal(avant.length, 1, "une fenêtre verrouillée ouverte");
  await page.evaluate(() => { location.hash = "explorer"; });
  await page.waitForFunction(() => location.hash === "#explorer");
  await new Promise(r => setTimeout(r, 300));
  assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("dialog[open][data-locked]")].map(d => d.id)), avant);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("prix inconnus : le budget ne dit pas 0 € mais « Indisponible » ; une somme partielle est un sous-total, à compléter", async () => {
  const ouvrir = async bloque => {
    const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } }, prepare: async ctx => {
      await ctx.route(/api\.tcgdex\.net\/v2\/\w+\/cards\/sv01-\d+$/, route => bloque(route.request().url()) ? route.abort() : route.fallback());
    } });
    await page.locator('.card[data-id="sv01-001"]').waitFor();
    return page;
  };
  // Aucun prix : « Indisponible », pas « 0,00 € »
  const a = await ouvrir(() => true);
  await a.locator("#kMiss", { hasText: "Indisponible" }).waitFor();
  assert.equal(await a.locator("#retryPrices").innerText(), "Réessayer pour les 3 cartes");
  assert.equal(await a.locator("#kVal").innerText(), "—");
  assert.equal(await a.locator("#kMissTxt").innerText(), "coût des manquantes");
  assert.deepEqual(a.errors, []);
  await a.context().close();
  // Seul Carapuce (4,80 €) a un prix parmi les 3 manquantes : la somme est partielle, le libellé le dit
  const b = await ouvrir(url => !/sv01-003$/.test(url) && !/sv01-001$/.test(url));
  await b.locator("#retryPrices").waitFor();
  await b.waitForFunction(() => /4,80/.test(document.querySelector("#kMiss")?.textContent || ""), null, { timeout: 10000 });
  assert.equal(await b.locator("#kMissTxt").innerText(), "sous-total connu · 1/3");
  assert.match(await b.locator("#kNote").innerText(), /2 prix n'ont pas pu être chargés\. Le sous-total ne couvre pas/);
  assert.match(await b.locator("#kVal").innerText(), /5,00/);
  assert.deepEqual(b.errors, []);
  await b.context().close();
});

test("scanner, saisie à la main : le champ se vide après un ajout, la carte suivante se tape d'emblée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotAllowedError" })); });
  await page.locator("#scanBtn").click();
  const champ = page.locator("#scanQ");
  await champ.fill("Pikachu");
  await champ.press("Enter");
  await page.locator("#scanDlg [data-scan-ok]").click();
  await page.locator("#toast", { hasText: "Pikachu ajoutée" }).waitFor();
  assert.equal(await champ.inputValue(), "", "champ vidé pour la carte suivante");
  await champ.fill("Mew");
  await champ.press("Enter");
  await page.locator("#scanDlg .scan-res h3", { hasText: "Mew" }).waitFor();
  // Après « Non », le texte reste (on peut le corriger)
  await page.locator("#scanDlg [data-scan-no]").click();
  assert.equal(await champ.inputValue(), "Mew");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange terminé : appliqué sur la collection à jour, jamais sur une copie en retard sur mes autres appareils", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@test.fr"); fake.addUser(BOB, "bob@test.fr");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  // Mon téléphone a envoyé 5 Pikachu et 3 Carapuce ; cet appareil ne les a pas encore reçus
  const doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t0 = Date.now();
  doc.items["sv01-001"] = { q: 5, c: "NM", t: 1 };
  doc.owned["sv01-003"] = true; doc.items["sv01-003"] = { q: 3, c: "MT", t: 0 };
  doc.stamps["sv01-001"] = doc.stamps["sv01-003"] = t0; doc.updatedAt = t0;
  fake.collections.set(ALICE, doc);
  // La lecture du cloud échoue d'abord : l'échange attend, sans être marqué appliqué
  const orig = fake.handle.bind(fake);
  fake.handle = (me, m, a) => { if(m === "loadCollection") throw new Error("network down"); return orig(me, m, a); };
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: ALICE, recipient: BOB,
    give: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM" }], receive: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX" }],
    status: "completed", proposer_done: true, recipient_done: true, proposer_applied: false, recipient_applied: false,
    created_at: now, updated_at: now });
  await page.evaluate(() => { location.hash = "echanges/propositions"; });
  await page.waitForFunction(() => Cloud.syncStatus() === "error");
  await new Promise(r => setTimeout(r, 500));
  assert.equal(fake.trades[0].proposer_applied, false, "pas marqué appliqué tant que la collection n'est pas à jour");
  assert.equal((await ls(page, "pk.items"))["sv01-001"].q, 2, "rien d'appliqué");
  // Le bouton manuel le dit, au lieu de rester muet
  await page.locator("details.panel summary", { hasText: "Historique" }).click();
  await page.locator('.trade [data-act="apply"]').click();
  await page.locator("#toast", { hasText: "sera appliqué dès que la connexion reviendra" }).waitFor();
  assert.equal(fake.trades[0].proposer_applied, false);
  // Le réseau revient : l'échange part sur la collection à jour (5 − 1 Pikachu, 3 + 1 Carapuce)
  fake.handle = orig;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.items") || "{}")["sv01-003"]?.q === 4, null, { timeout: 10000 });
  await page.evaluate(() => Cloud.sync());
  const items = await ls(page, "pk.items");
  assert.equal(items["sv01-001"].q, 4, "les 5 Pikachu de l'autre appareil, moins celui donné");
  assert.equal(items["sv01-003"].q, 4, "les 3 Carapuce de l'autre appareil, plus celui reçu");
  assert.equal(fake.collections.get(ALICE).items["sv01-001"].q, 4, "pareil dans le cloud");
  assert.equal(fake.collections.get(ALICE).items["sv01-003"].q, 4);
  assert.equal(fake.trades[0].proposer_applied, true);
  await page.context().close();
});

test("échange terminé : validé par le serveur mais réponse perdue, il s'applique quand même, une seule fois", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@test.fr"); fake.addUser(BOB, "bob@test.fr");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  // Le serveur valide « appliqué », puis la réponse se perd (coupure) : une seule fois
  const orig = fake.handle.bind(fake);
  let coupe = true;
  fake.handle = (me, m, a) => {
    const r = orig(me, m, a);
    if(m === "respondTrade" && a[1] === "applied" && coupe){ coupe = false; throw new Error("Failed to fetch"); }
    return r;
  };
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: ALICE, recipient: BOB, partner_pseudo: "Bob",
    give: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM" }], receive: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX" }],
    status: "completed", proposer_done: true, recipient_done: true, proposer_applied: false, recipient_applied: false,
    created_at: now, updated_at: now });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions", storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  // 1er passage : le serveur l'a marqué appliqué, l'appareil n'a pas eu la réponse → rien d'appliqué, note gardée
  await page.waitForFunction(() => !!Object.keys(JSON.parse(localStorage.getItem("pk.tradePending") || "{}")).length, null, { timeout: 10000 });
  assert.equal(fake.trades[0].proposer_applied, true, "validé côté serveur");
  assert.equal((await ls(page, "pk.items"))["sv01-003"], undefined, "réponse perdue : rien d'appliqué encore");
  // Passage suivant (retour sur l'appli) : appliqué ici, sans rappeler le serveur — avant : jamais
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.items") || "{}")["sv01-003"]?.q === 1, null, { timeout: 10000 });
  await page.locator("#toast", { hasText: "la connexion avait coupé" }).waitFor();
  let items = await ls(page, "pk.items");
  assert.equal(items["sv01-001"].q, 1, "le Pikachu donné est retiré");
  assert.deepEqual(await ls(page, "pk.tradePending"), {}, "note effacée");
  // Encore un passage : rien ne s'applique deux fois
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.evaluate(() => Cloud.sync());
  await new Promise(r => setTimeout(r, 500));
  items = await ls(page, "pk.items");
  assert.equal(items["sv01-003"].q, 1, "une seule Carapuce");
  assert.equal(items["sv01-001"].q, 1, "un seul Pikachu retiré");
  assert.equal(fake.collections.get(ALICE).items["sv01-003"].q, 1, "pareil dans le cloud");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange terminé : réponse perdue puis bouton « Mettre à jour ma collection » sur la liste périmée, appliqué une fois", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@test.fr"); fake.addUser(BOB, "bob@test.fr");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const orig = fake.handle.bind(fake);
  let coupe = true;
  fake.handle = (me, m, a) => {
    const r = orig(me, m, a);
    if(m === "respondTrade" && a[1] === "applied" && coupe){ coupe = false; throw new Error("Failed to fetch"); }
    return r;
  };
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: ALICE, recipient: BOB, partner_pseudo: "Bob",
    give: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM" }], receive: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX" }],
    status: "completed", proposer_done: true, recipient_done: true, proposer_applied: false, recipient_applied: false,
    created_at: now, updated_at: now });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/propositions", storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.waitForFunction(() => !!Object.keys(JSON.parse(localStorage.getItem("pk.tradePending") || "{}")).length, null, { timeout: 10000 });
  assert.equal(fake.trades[0].proposer_applied, true);
  // La liste affichée date d'avant : le bouton est encore là. Avant : le refus du serveur effaçait la note → perdu
  await page.locator("details.panel summary", { hasText: "Historique" }).click();
  await page.locator('.trade [data-act="apply"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.items") || "{}")["sv01-003"]?.q === 1, null, { timeout: 10000 });
  assert.equal((await ls(page, "pk.items"))["sv01-001"].q, 1);
  assert.deepEqual(await ls(page, "pk.tradePending"), {});
  // Passage suivant : rien de plus
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await new Promise(r => setTimeout(r, 800));
  assert.equal((await ls(page, "pk.items"))["sv01-003"].q, 1, "une seule Carapuce");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échange déjà appliqué par mon autre appareil : une liste périmée ici ne l'applique jamais une 2e fois", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@test.fr"); fake.addUser(BOB, "bob@test.fr");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob" });
  fake.setDetails(ALICE, { first_name: "A", last_name: "B", birth_date: "2000-01-01" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, storage: {
    "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "NM", t: 1 } } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready);
  await page.evaluate(() => Cloud.sync());
  // L'échange se termine pendant que le cloud est injoignable ici : la liste locale le montre « à appliquer »
  const orig = fake.handle.bind(fake);
  fake.handle = (me, m, a) => { if(m === "loadCollection") throw new Error("network down"); return orig(me, m, a); };
  const now = new Date().toISOString();
  fake.trades.push({ id: "t1", proposer: ALICE, recipient: BOB, partner_pseudo: "Bob",
    give: [{ card_id: "sv01-001", name: "Pikachu", cond: "NM" }], receive: [{ card_id: "sv01-003", name: "Carapuce", cond: "EX" }],
    status: "completed", proposer_done: true, recipient_done: true, proposer_applied: false, recipient_applied: false,
    created_at: now, updated_at: now });
  await page.evaluate(() => { location.hash = "echanges/propositions"; });
  await page.waitForFunction(() => Cloud.syncStatus() === "error");
  await page.locator("details.panel summary", { hasText: "Historique" }).click();
  await page.locator('.trade [data-act="apply"]').waitFor();
  // Mon téléphone l'applique : il marque le serveur, puis envoie sa collection
  fake.trades[0].proposer_applied = true;
  const doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t0 = Date.now();
  doc.items["sv01-001"] = { q: 1, c: "NM", t: 0 };
  doc.owned["sv01-003"] = true; doc.items["sv01-003"] = { q: 1, c: "EX", t: 0 };
  doc.ownedMeta["sv01-003"] = { name: "Carapuce", set: "sv01", setId: "sv01", n: "003", img: null };
  doc.stamps["sv01-001"] = doc.stamps["sv01-003"] = t0; doc.updatedAt = t0;
  fake.collections.set(ALICE, doc);
  // Ici, le réseau revient mais l'appel « appliqué » se coupe avant le serveur (une fois)
  let coupe = true;
  fake.handle = (me, m, a) => {
    if(m === "respondTrade" && a[1] === "applied" && coupe){ coupe = false; throw new Error("Failed to fetch"); }
    return orig(me, m, a);
  };
  await page.locator('.trade [data-act="apply"]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("pk.items") || "{}")["sv01-003"]?.q >= 1, null, { timeout: 10000 });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await new Promise(r => setTimeout(r, 1000));
  await page.evaluate(() => Cloud.sync());
  const items = await ls(page, "pk.items");
  assert.equal(items["sv01-003"].q, 1, "une seule Carapuce (avant : 2)");
  assert.equal(items["sv01-001"].q, 1, "un seul Pikachu retiré (avant : 0)");
  assert.equal(fake.collections.get(ALICE).items["sv01-003"].q, 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("échanges sur téléphone : « Envoyer la proposition » visible dès l'ouverture, « Échange fait » visible après « Accepter »", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "a@x.test"); fake.addUser(BOB, "b@x.test");
  fake.setProfile(ALICE, { pseudo: "Alice", visibility: "public" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  // Deux cartes de chaque côté : le composeur dépasse l'écran (cas mesuré : bouton à 823–867 px sur 844)
  fake.offers.set(ALICE, [{ card_id: "sv01-001", name: "Pikachu" }, { card_id: "sv01-002", name: "Salamèche" }]);
  fake.wants.set(ALICE, [{ card_id: "sv01-003" }, { card_id: "sv01-004" }]);
  fake.offers.set(BOB, [{ card_id: "sv01-003", name: "Carapuce" }, { card_id: "sv01-004", name: "Dracaufeu ex" }]);
  fake.wants.set(BOB, [{ card_id: "sv01-001" }, { card_id: "sv01-002" }]);
  // Entier à l'écran, dans la partie visible de sa fenêtre, et rien au-dessus (recherche + mesure atomiques)
  const touchable = (page, sel) => page.evaluate(sel => new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => {
    const el = document.querySelector(sel); if(!el) return ok("absent");
    const r = el.getBoundingClientRect(), d = el.closest("dialog")?.getBoundingClientRect();
    const haut = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const dedans = r.top >= Math.max(0, d ? d.top : 0) - 1 && r.bottom <= Math.min(innerHeight, d ? d.bottom : innerHeight) + 1;
    ok(dedans && el.contains(haut) ? true : `top ${Math.round(r.top)} bottom ${Math.round(r.bottom)} / ${innerHeight}, dessus : ${haut ? haut.outerHTML.slice(0, 60) : "rien"}`);
  }))), sel);

  const alice = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "echanges/partenaires", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 1 }, "sv01-002": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await alice.setViewportSize({ width: 390, height: 844 });
  await alice.locator(".people li", { hasText: "Bob" }).locator("a", { hasText: "Voir" }).click();
  await alice.locator("#propose").click();
  await alice.locator("#bal .pill").waitFor();
  await alice.evaluate(() => Promise.all(document.getAnimations().map(x => x.finished.catch(() => {}))));
  assert.equal(await alice.evaluate(() => { const d = document.querySelector("#composer"); return d.scrollHeight > d.clientHeight && d.scrollTop === 0; }), true,
    "la fenêtre dépasse l'écran et n'a pas défilé");
  assert.equal(await touchable(alice, "#sendBtn"), true, "« Envoyer la proposition » visible sans défiler");
  await alice.locator("#sendBtn").click();
  await alice.locator("#composer").waitFor({ state: "hidden" });
  assert.deepEqual(alice.errors, []);
  await alice.context().close();

  const bob = await openApp(env.browser, env.url, { fake, user: BOB, hash: "echanges/propositions", storage: {
    "pk.owned": { "sv01-003": true, "sv01-004": true }, "pk.items": { "sv01-003": { q: 2, c: "", t: 1 }, "sv01-004": { q: 2, c: "", t: 1 } },
    "pk.ownedMeta": { "sv01-003": meta("sv01-003", "Carapuce"), "sv01-004": meta("sv01-004", "Dracaufeu ex") } } });
  await bob.setViewportSize({ width: 390, height: 844 });
  await bob.locator('.trade [data-act="accept"]').click();
  await bob.locator('.trade [data-act="done"]').waitFor();
  assert.equal(await touchable(bob, '.trade [data-act="done"]'), true, "« Échange fait » visible sans défiler");
  assert.deepEqual(bob.errors, []);
  await bob.context().close();
});

test("sauvegarde : les cartes prioritaires et extensions masquées voyagent avec elle", async () => {
  const prefs = { priority: { "sv01-002": true }, excluded: ["sv02"] };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.wantPrefs": prefs } });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.click("#moreBtn");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#exportBtn").click()]);
  const fichier = JSON.parse(require("node:fs").readFileSync(await dl.path(), "utf8"));
  assert.deepEqual(fichier.wantPrefs, prefs, "exportées");
  await page.context().close();

  // Nouveau téléphone : tout revient, et le message le dit
  const neuf = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await neuf.locator('.card[data-id="sv01-001"]').waitFor();
  await neuf.click("#moreBtn");
  await neuf.locator("#importFile").setInputFiles({ name: "sauvegarde.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(fichier)) });
  await neuf.locator("#toast").waitFor();
  assert.equal(await neuf.locator("#toast").innerText(), "1 nouvelle carte ajoutée ; 1 carte prioritaire récupérée, 1 extension masquée récupérée");
  assert.deepEqual(await ls(neuf, "pk.wantPrefs"), prefs);
  await neuf.locator('.card[data-id="sv01-002"] .tag.prio').waitFor();   // l'étoile réapparaît sur la vignette
  assert.deepEqual(neuf.errors, []);
  await neuf.context().close();
});

test("anglais muet, « Ce qu'il me manque » : un filtre ne réattend pas le réseau (extension incomplète gardée un moment)", { timeout: 90000 }, async () => {
  let appels = 0;
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque",
    storage: { "pk.owned": { "sv01-001": true }, "pk.wantPrefs": { priority: { "sv01-004": true } } },
    prepare: ctx => ctx.route("https://api.tcgdex.net/v2/en/sets/sv01", () => { appels++; }) });   // ne répond jamais
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-prio="sv01-004"]').waitFor({ timeout: 20000 });
  const avant = appels;
  const t0 = Date.now();
  await page.locator("#prioOnly").click();
  await page.waitForFunction(() => document.querySelector("#prioOnly")?.getAttribute("aria-pressed") === "true");
  await page.locator('[data-prio="sv01-004"]').waitFor();
  assert.ok(Date.now() - t0 < 2000, `filtre appliqué en ${Date.now() - t0} ms`);
  assert.equal(appels, avant, "l'anglais n'est pas redemandé à chaque geste");
  // Deux minutes plus tard : l'extension incomplète est redemandée (elle n'est pas gardée pour la séance)
  await page.evaluate(() => { const vrai = Date.now; Date.now = () => vrai() + 125000; });
  await page.locator("#prioOnly").click();
  await page.waitForFunction(() => document.querySelector("#prioOnly")?.getAttribute("aria-pressed") === "false");
  for(let i = 0; i < 50 && appels === avant; i++) await page.waitForTimeout(100);
  assert.ok(appels > avant, "redemandée après 2 min");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Mes priorités » : compteur qui suit l'étoile, vue filtrée, coût estimé, liste copiée", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-prio="sv01-004"]').waitFor();
  assert.equal(await page.locator("#kPrio").innerText(), "0");
  assert.equal(await page.locator("#prioOnly").isHidden(), true, "pas de filtre visible sans carte prioritaire");
  await page.locator('[data-prio="sv01-004"]').click();
  assert.equal(await page.locator("#kPrio").innerText(), "1", "le compteur suit le geste");
  await page.locator('[data-prio="sv01-002"]').click();
  assert.equal(await page.locator("#kPrio").innerText(), "2");
  // Vue « Mes priorités »
  await page.locator("#prioOnly").click();
  assert.equal(await page.locator("#prioOnly").getAttribute("aria-pressed"), "true");
  assert.deepEqual((await page.locator("[data-prio]").evaluateAll(l => l.map(x => x.dataset.prio))).sort(), ["sv01-002", "sv01-004"]);
  await page.waitForFunction(() => /^Environ/.test(document.querySelector("#prioTotal")?.textContent || ""));
  assert.match(await page.locator("#prioTotal").innerText(), /^Environ 32,00\s€ pour tes 2 cartes prioritaires\.$/);
  // La liste copiée est celle qu'on voit
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: t => { window.__copie = t; return Promise.resolve(); } } }));
  await page.locator("#copyWants").click();
  const copie = await page.waitForFunction(() => window.__copie).then(h => h.jsonValue());
  assert.match(copie, /^Cartes Pokémon que je recherche en priorité :/);
  assert.ok(copie.includes("Dracaufeu ex") && copie.includes("Salamèche") && !copie.includes("Carapuce"), copie);
  // Retirer une étoile dans la vue : la carte en sort, le total suit, la liste copiée aussi
  await page.locator('[data-prio="sv01-002"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-prio]").length === 1);
  await page.waitForFunction(() => /^Environ/.test(document.querySelector("#prioTotal")?.textContent || ""));
  assert.match(await page.locator("#prioTotal").innerText(), /^Environ 30,00\s€ pour ta carte prioritaire\.$/);
  assert.equal(await page.locator("details.setgroup .pill").first().innerText(), "1 manquante", "la pastille du groupe suit (2 → 1)");
  await page.evaluate(() => { window.__copie = null; });
  await page.locator("#copyWants").click();
  const copie2 = await page.waitForFunction(() => window.__copie).then(h => h.jsonValue());
  assert.ok(copie2.includes("Dracaufeu ex") && !copie2.includes("Salamèche"), copie2);
  // Dernière étoile retirée : la vue le dit (sans tout redessiner) ; le filtre ramène à la liste complète
  await page.locator('[data-prio="sv01-004"]').click();
  await page.waitForFunction(() => document.querySelectorAll("[data-prio]").length === 0);
  assert.match(await page.locator("#prioTotal").innerText(), /^Plus aucune carte prioritaire/);
  assert.equal(await page.locator("#kPrio").innerText(), "0");
  await page.locator("#prioOnly").click();
  await page.waitForFunction(() => document.querySelectorAll("[data-prio]").length === 3);
  assert.equal(await page.locator("#prioOnly").isHidden(), true, "plus d'étoile : filtre masqué");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("étoile « prioritaire » : on reste où on est (défilement, extensions repliées, focus)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: { "pk.owned": { "sv01-001": true, "sv02-001": true } } });
  await page.setViewportSize({ width: 390, height: 500 });
  await page.locator('[data-prio="sv02-002"]').waitFor();
  // L'utilisateur replie la 1re extension, puis descend jusqu'à une carte de la 2e
  await page.locator("details.setgroup").first().evaluate(d => { d.open = false; });
  // « Rien n'a bougé » vu par l'utilisateur : l'étoile touchée reste au même endroit DE L'ÉCRAN (le
  // navigateur peut compenser le défilement si la rangée du filtre change de hauteur : vu en CI, +9 px)
  const etat = () => page.evaluate(() => ({ ecran: Math.round(document.querySelector('[data-prio="sv02-002"]').getBoundingClientRect().top),
    ouvertes: [...document.querySelectorAll("details.setgroup")].map(d => d.open),
    focus: document.activeElement?.dataset?.prio || document.activeElement?.id || document.activeElement?.tagName }));
  await page.locator('[data-prio="sv02-002"]').evaluate(el => el.scrollIntoView({ block: "end" }));
  const avant = await etat();
  assert.ok(await page.evaluate(() => scrollY) > 0, "la page a défilé");
  await page.locator('[data-prio="sv02-002"]').focus();
  await page.keyboard.press("Enter");   // 1re étoile : le filtre « Mes priorités » apparaît
  await page.locator("#prioOnly:not([hidden])").waitFor();
  assert.deepEqual(await etat(), { ...avant, focus: "sv02-002" }, "rien n'a bougé, le clavier est resté sur l'étoile");
  assert.equal(await page.locator("#kPrio").innerText(), "1");
  // Retirer la dernière étoile : idem, et le filtre disparaît
  await page.keyboard.press("Enter");
  await page.locator("#prioOnly").waitFor({ state: "hidden" });
  assert.deepEqual(await etat(), { ...avant, focus: "sv02-002" });
  assert.equal(await page.locator("#kPrio").innerText(), "0");
  // Dans la vue filtrée, retirer une étoile retire la carte sur place, sans tout redessiner
  for(const id of ["sv02-002", "sv01-004"]) await page.locator(`[data-prio="${id}"]`).evaluate(el => el.click());
  await page.locator("#prioOnly").click();
  await page.locator("#prioTotal").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id), "prioOnly", "le clavier reste sur le filtre");
  // Témoin posé sur la vue : s'il survit, rien n'a été redessiné (donc ni retour en haut ni repli)
  await page.locator("#prioTotal").evaluate(el => { el.dataset.temoin = "1"; });
  await page.locator('[data-prio="sv01-004"]').focus();
  await page.keyboard.press("Enter");
  await page.locator('[data-prio="sv01-004"]').waitFor({ state: "detached" });
  assert.equal(await page.locator("[data-prio]").count(), 1);
  assert.equal(await page.locator("#prioTotal").getAttribute("data-temoin"), "1", "mise à jour sur place, sans nouveau rendu");
  assert.deepEqual(await page.evaluate(() => { const a = document.activeElement, r = a.getBoundingClientRect();
    return [a.dataset.prio, r.top >= 0 && r.bottom <= innerHeight]; }), ["sv02-002", true], "le clavier passe à l'étoile restante, à l'écran");
  await page.waitForFunction(() => /^Environ/.test(document.querySelector("#prioTotal")?.textContent || ""));
  assert.match(await page.locator("#prioTotal").innerText(), /^Environ 12,00\s€ pour ta carte prioritaire\.$/);
  assert.equal(await page.locator("#kPrio").innerText(), "1");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Mes priorités » : rebasculer le filtre pendant le chargement des prix ne bloque pas le total", async () => {
  const page = await openApp(env.browser, env.url, { hash: "echanges/manque", storage: {
    "pk.owned": { "sv01-001": true }, "pk.wantPrefs": { priority: { "sv01-002": true, "sv01-004": true } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  // Prix lents : la vue est redessinée pendant que la file charge
  await page.route(/\/cards\/sv01-00[24]/, async r => { await new Promise(ok => setTimeout(ok, 700)); await r.fallback(); });
  await page.locator("#prioOnly").click();
  await page.locator("#prioTotal").waitFor();
  assert.match(await page.locator("#prioTotal").innerText(), /Chargement/);
  await page.locator("#prioOnly").click();
  await page.locator("#prioOnly").click();
  await page.waitForFunction(() => /^Environ 32,00/.test(document.querySelector("#prioTotal")?.textContent || ""), null, { timeout: 10000 });
  assert.match(await page.locator("#prioTotal").innerText(), /^Environ 32,00\s€ pour tes 2 cartes prioritaires\.$/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("stockage plein : cocher une carte l'enregistre quand même (les caches cèdent la place)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-002"]').waitFor();
  // Le cache des extensions parcourues a rempli le stockage de l'appareil (≈ 35 extensions)
  const caches = await page.evaluate(() => {
    let n = 0;   // blocs décroissants : plein jusqu'au dernier caractère
    for(const t of [400000, 20000, 1000, 50, 1]){
      const bloc = "x".repeat(t);
      try{ for(;;){ localStorage.setItem("pk.set.fr.faux" + n, bloc); n++; } }catch(e){ /* plus de place pour ce bloc */ }
    }
    return n;
  });
  assert.ok(caches > 3, `stockage rempli (${caches} blocs)`);
  const series = await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pk.serie")).length);
  assert.ok(series > 0, "séries en cache avant la purge");
  await page.locator('.card[data-id="sv01-002"] input[data-own]').check();
  // Mesuré AVANT de recharger (sinon elles seraient retéléchargées) : la purge n'a pas emporté les séries
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pk.serie")).length), series,
    "les séries restent (liste des collections hors ligne)");
  await page.reload();
  await page.locator('.card[data-id="sv01-002"]').waitFor();
  assert.deepEqual(await ls(page, "pk.owned"), { "sv01-002": true }, "la carte cochée a survécu au rechargement");
  assert.equal(await page.locator('.card[data-id="sv01-002"] input[data-own]').isChecked(), true);
  assert.ok(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pk.set.fr.faux")).length) < caches, "des caches ont été libérés");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("stockage plein de données à garder : l'échec est dit, pas avalé", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-002"]').waitFor();
  // Rien de purgeable : plus aucun cache, le reste est fait d'images de classeur (à garder)
  await page.evaluate(() => { let n = 0;
    Object.keys(localStorage).filter(k => CardfolioCore.isCacheKey(k)).forEach(k => localStorage.removeItem(k));
    for(const t of [400000, 20000, 1000, 50, 1]){ const b = "x".repeat(t); try{ for(;;){ localStorage.setItem("pk.binderImg.faux" + n++, b); } }catch(e){} } });
  // Simple consultation d'une autre extension : des caches ne s'écrivent pas, ce n'est pas une alerte
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator('.card[data-id="sv02-001"]').waitFor();
  assert.equal(await page.evaluate(() => storageFull.t || 0), 0, "pas de fausse alerte pour un cache ou un réglage");
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.locator('.card[data-id="sv01-002"] input[data-own]').check();
  await page.locator("#toast").waitFor();
  assert.match(await page.locator("#toast").innerText(), /Mémoire de l'appareil pleine.*Exporte une sauvegarde/);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pk.binderImg.faux")).length > 0), true, "rien de l'utilisateur n'a été effacé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Stockage plein pour la seule liste des cartes cochées (les autres écritures passent)
const failOwned = page => page.evaluate(() => {
  const orig = window.__setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function(k, v){
    if(k === "pk.owned") throw new DOMException("plein", "QuotaExceededError");
    return orig.call(this, k, v);
  };
});

test("stockage plein + synchro : une carte cochée mais non enregistrée n'est pas effacée du cloud au rechargement", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await failOwned(page);
  // pk.owned échoue, mais pk.ownedMeta (écrite juste après) réussit et déclenche la datation + l'envoi
  await page.locator('input[data-own="sv01-002"]').click();
  await page.waitForFunction(() => Cloud.syncStatus() === "ok" && Cloud.lastSyncAt > 0);
  for(let i = 0; i < 50 && !(fake.collections.get(ALICE) || {}).owned?.["sv01-002"]; i++) await new Promise(r => setTimeout(r, 100));
  assert.equal(fake.collections.get(ALICE).owned["sv01-002"], true, "la carte est partie dans le cloud");
  assert.equal(((await ls(page, "pk.owned")) || {})["sv01-002"], undefined, "mais pas enregistrée sur l'appareil (stockage plein)");
  assert.equal(((await ls(page, "pk.stamps")) || {})["sv01-002"], undefined, "pas de tampon neuf enregistré sans sa donnée");
  await page.reload();   // le stockage redevient disponible
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  assert.equal(fake.collections.get(ALICE).owned["sv01-002"], true, "toujours dans le cloud après la fusion");
  assert.equal(((await ls(page, "pk.owned")) || {})["sv01-002"], true, "et revenue sur l'appareil");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("stockage plein + synchro : quand la donnée finit par s'écrire, son tampon s'enregistre aussi", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await failOwned(page);
  await page.locator('input[data-own="sv01-002"]').click();
  await page.waitForFunction(() => owned["sv01-002"] === true);
  await page.evaluate(() => new Promise(r => setTimeout(r, 0)));
  assert.equal(((await ls(page, "pk.stamps")) || {})["sv01-002"], undefined, "pas de tampon tant que la carte n'est pas enregistrée");
  // La place revient ; la même liste est réécrite sans autre changement (ex. un import qui n'apporte rien)
  await page.evaluate(() => { Storage.prototype.setItem = window.__setItem; LS.set("pk.owned", owned); });
  await page.evaluate(() => new Promise(r => setTimeout(r, 0)));
  assert.equal((await ls(page, "pk.owned"))["sv01-002"], true);
  assert.equal(typeof (await ls(page, "pk.stamps"))["sv01-002"], "number", "le tampon de la carte est enfin enregistré");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("stockage plein + synchro : une carte reçue d'un autre appareil mais non enregistrée n'est pas effacée au rechargement", async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const page = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await failOwned(page);
  // Un autre appareil coche sv01-003
  const doc = JSON.parse(JSON.stringify(fake.collections.get(ALICE))), t = Date.now();
  doc.owned["sv01-003"] = true; doc.ownedMeta["sv01-003"] = meta("sv01-003", "Carapuce");
  doc.stamps["sv01-003"] = t; doc.stamps["@sv01-003"] = t; doc.updatedAt = t;
  fake.collections.set(ALICE, doc);
  await page.evaluate(() => Cloud.checkRemote());
  await page.waitForFunction(() => owned["sv01-003"] === true && Cloud.syncStatus() === "ok");
  assert.equal(((await ls(page, "pk.owned")) || {})["sv01-003"], undefined, "reçue mais pas enregistrée (stockage plein)");
  assert.equal(((await ls(page, "pk.stamps")) || {})["sv01-003"], undefined, "pas de tampon enregistré sans la carte");
  await page.reload();
  await page.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  assert.equal(fake.collections.get(ALICE).owned["sv01-003"], true, "toujours dans le cloud après la fusion");
  assert.equal(((await ls(page, "pk.owned")) || {})["sv01-003"], true, "et revenue sur l'appareil");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Un 2e onglet de la même app (même stockage), comme un lien partagé ouvert à côté
async function secondOnglet(page, url, hash){
  const b = await page.context().newPage();
  b.errors = []; b.on("pageerror", e => b.errors.push(e.message));
  await b.goto(url + "#" + hash);
  return b;
}

test("deux onglets ouverts : ce qui est coché dans l'un n'est pas effacé par l'autre", { timeout: 60000 }, async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01" });
  const b = await secondOnglet(a, env.url, "set-sv01");
  await a.locator('input[data-own="sv01-001"]').waitFor();
  await b.locator('input[data-own="sv01-001"]').waitFor();
  await b.locator('input[data-own="sv01-001"]').click();
  await a.waitForFunction(() => owned["sv01-001"] === true);   // l'onglet A a relu la collection
  assert.equal(await a.locator('input[data-own="sv01-001"]').isChecked(), true, "et l'affiche");
  await a.locator('input[data-own="sv01-002"]').click();
  assert.deepEqual(Object.keys(await ls(a, "pk.owned")).sort(), ["sv01-001", "sv01-002"], "les deux cartes restent");
  // Un retrait fait dans B ne ressuscite pas au geste suivant dans A
  await b.waitForFunction(() => owned["sv01-002"] === true);
  await b.locator('input[data-own="sv01-002"]').click();
  await a.waitForFunction(() => !owned["sv01-002"]);
  await a.locator('input[data-own="sv01-003"]').click();
  assert.deepEqual(Object.keys(await ls(a, "pk.owned")).sort(), ["sv01-001", "sv01-003"]);
  // Les exemplaires aussi : quantité changée dans B, carte cochée dans A
  await b.evaluate(() => { items["sv01-001"] = { q: 3, c: "NM", t: 1 }; LS.set("pk.items", items); });
  await a.waitForFunction(() => items["sv01-001"]?.q === 3);
  await a.locator('input[data-own="sv01-004"]').click();
  assert.deepEqual((await ls(a, "pk.items"))["sv01-001"], { q: 3, c: "NM", t: 1 }, "la quantité saisie dans B survit");
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  await a.context().close();
});

test("deux onglets ouverts avec un compte : les deux cartes partent dans le cloud, sans retamponner", { timeout: 60000 }, async () => {
  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" });
  const a = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "set-sv01" });
  await a.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  const b = await secondOnglet(a, env.url, "set-sv01");
  await b.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await b.locator('input[data-own="sv01-001"]').click();
  // Délai court : la vérification du cloud toutes les 15 s ne doit pas pouvoir faire le travail à sa place
  await a.waitForFunction(() => owned["sv01-001"] === true, null, { timeout: 5000 });
  const tB = (await ls(b, "pk.stamps"))["sv01-001"];
  assert.equal(typeof tB, "number");
  await a.locator('input[data-own="sv01-002"]').click();
  for(let i = 0; i < 60 && !(fake.collections.get(ALICE)?.owned?.["sv01-001"] && fake.collections.get(ALICE)?.owned?.["sv01-002"]); i++) await new Promise(r => setTimeout(r, 100));
  assert.deepEqual(Object.keys(fake.collections.get(ALICE).owned).sort(), ["sv01-001", "sv01-002"], "les deux cartes dans le cloud");
  assert.equal((await ls(a, "pk.stamps"))["sv01-001"], tB, "la carte de B garde la date de B (A ne la retamponne pas)");
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  await a.context().close();
});

test("deux onglets : « Annuler » d'un classeur n'efface pas ce que l'autre onglet y a rangé ; classeur supprimé ailleurs", { timeout: 60000 }, async () => {
  const Bdr = require("../../js/binder.js");
  const cl = Bdr.create({ id: "b1", cols: 3, rows: 3, sheets: 1, name: "Test", content: ["sv01-001", "sv01-002"], source: { kind: "pick" } });
  const a = await openApp(env.browser, env.url, { hash: "classeur-" + cl.id,
    storage: { "pk.binders": { [cl.id]: cl }, "pk.owned": { "sv01-001": true, "sv01-002": true } } });
  await a.locator(".bd-pocket").first().waitFor();
  const b = await secondOnglet(a, env.url, "set-sv01");
  await b.locator('input[data-own="sv01-001"]').waitFor();
  // A retire une carte du classeur (« Annuler » devient possible)
  await a.locator('[data-act="edit"]').first().click();
  await a.locator('.bd-pocket[data-id="sv01-001"]').click();
  await a.locator('.bd-selbar [data-act]').filter({ hasText: /bac|Retirer/i }).first().click();
  await a.locator('[data-act="undo"]:not([disabled])').first().waitFor();
  // B range une autre carte dans ce classeur
  await b.waitForFunction(id => !binders[id].slots.includes("sv01-001"), cl.id);
  await b.evaluate(id => { const x = binders[id], s = x.slots.slice(); s[s.indexOf(null)] = "sv01-003"; binders = { ...binders, [id]: { ...x, slots: s, updated: Date.now() } }; LS.set("pk.binders", binders); }, cl.id);
  await a.locator('.bd-pocket[data-id="sv01-003"]').waitFor({ timeout: 5000 });
  assert.equal(await a.locator('[data-act="undo"]').first().isDisabled(), true, "l'annulation d'avant ne peut plus effacer l'ajout de B");
  await a.keyboard.press("Control+z");
  assert.ok((await ls(a, "pk.binders"))[cl.id].slots.includes("sv01-003"), "la carte rangée dans B est toujours là");
  // B supprime le classeur ouvert dans A : A revient à la liste, sans erreur
  await b.evaluate(id => { const n = { ...binders }; delete n[id]; binders = n; LS.set("pk.binders", binders); }, cl.id);
  await a.waitForFunction(() => location.hash === "#classeurs", null, { timeout: 5000 });
  assert.match(await a.locator("#toast").innerText(), /supprimé ailleurs/);
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
  await a.context().close();
});

test("deux onglets : une fiche carte ouverte suit l'autre onglet ; la fiche d'un partenaire reste affichée", { timeout: 60000 }, async () => {
  const a = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 2, c: "", t: 0 } } } });
  await a.locator('[data-open="sv01-001"]').first().click();
  await a.locator("#mine").waitFor();
  const b = await secondOnglet(a, env.url, "set-sv01");
  await b.locator('input[data-own="sv01-001"]').waitFor();
  assert.equal(await a.locator("#mQ").innerText(), "2");
  await b.evaluate(() => { items["sv01-001"] = { q: 5, c: "", t: 0 }; LS.set("pk.items", items); });
  await a.waitForFunction(() => document.querySelector("#mQ")?.textContent === "5", null, { timeout: 5000 });
  assert.equal(await a.locator("#dlg").evaluate(d => d.open), true, "la fiche reste ouverte, à jour");
  assert.deepEqual(a.errors, []);
  await a.context().close();

  const fake = new FakeServer();
  fake.addUser(ALICE, "alice@example.test"); fake.addUser(BOB, "bob@example.test");
  fake.setProfile(ALICE, { pseudo: "Alice" }); fake.setProfile(BOB, { pseudo: "Bob", visibility: "public" });
  const p = await openApp(env.browser, env.url, { fake, user: ALICE, hash: "p/" + BOB });
  await p.waitForFunction(() => window.Cloud && window.Cloud.ready && Cloud.syncStatus() === "ok");
  await p.locator("#main", { hasText: "Bob" }).waitFor();
  const avant = await p.locator("#main h1").innerText();
  const q = await secondOnglet(p, env.url, "set-sv01");
  await q.locator('input[data-own="sv01-001"]').click();
  await p.waitForFunction(() => owned["sv01-001"] === true, null, { timeout: 5000 });
  await p.waitForTimeout(300);   // délibéré : laisser le rendu (s'il y en avait un) se faire
  assert.equal(await p.locator("#main h1").innerText(), avant, "la fiche du partenaire n'est pas remplacée");
  assert.equal(await p.evaluate(() => location.hash), "#p/" + BOB);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

// « Tout cocher » est dans le menu « Actions », qu'un toucher au dehors (filtre…) referme
const toucherTout = async (page, geste = "click") => {
  if(!await page.locator("#checkAll").isVisible()) await page.locator(".acts summary").click();
  await page.locator("#checkAll")[geste]();
};

// Copies de l'appareil d'il y a `jours` jours (comme après une longue absence)
function copiesAnciennes(jours){
  const { tcgdex } = require("./fixtures");
  const t = Date.now() - jours * 86400000, get = p => tcgdex("https://api.tcgdex.net/v2/fr" + p);
  return { "pk.series.fr": { t, d: get("/series") }, "pk.serie.fr.sv": { t, d: get("/series/sv") },
    "pk.set.fr.sv01": { t, d: get("/sets/sv01") } };
}

test("hors ligne après 30 jours : la collection s'ouvre avec les copies de l'appareil, et cocher tient", { timeout: 90000 }, async () => {
  const storage = { "pk.owned": { "sv01-001": true }, ...copiesAnciennes(30) };
  const page = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/**", r => r.abort()) });   // réseau coupé
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-002"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('input[data-own="sv01-001"]').isChecked(), true);
  await page.locator('input[data-own="sv01-002"]').click();
  await page.reload();
  await page.locator('.card[data-id="sv01-002"]').waitFor({ timeout: 10000 });
  assert.equal(await page.locator('input[data-own="sv01-002"]').isChecked(), true, "cochée hors ligne, toujours là au rechargement");
  // L'accueil aussi : la liste des extensions vient de la copie
  await page.evaluate(() => { location.hash = ""; });
  await page.locator("#allSets .hserie").first().waitFor({ timeout: 10000 });
  assert.equal(await page.locator("#main", { hasText: "Impossible de charger" }).count(), 0);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("réseau qui ne répond jamais : la copie de l'appareil s'affiche (4 appels enchaînés, 5 s chacun au plus) ; un 404 reste un 404", { timeout: 90000 }, async () => {
  const storage = copiesAnciennes(30);
  const page = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/**", () => {}) });   // ni réponse ni refus
  const t0 = Date.now();
  await page.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 30000 });
  assert.ok(Date.now() - t0 < 23000, `affichée en ${Date.now() - t0} ms`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
  // L'extension n'existe pas en français (404) : même avec une vieille copie, on passe à l'anglais
  const p404 = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/v2/fr/sets/sv01", r => r.fulfill({ status: 404, body: "{}" })) });
  await p404.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 10000 });
  assert.equal(await p404.locator('.card[data-id="sv01-001"] .lang-badge').count(), 1,
    "cartes venues de l'anglais (le 404 n'a pas été remplacé par la vieille copie française)");
  assert.deepEqual(p404.errors, []);
  await p404.context().close();
});

test("complément anglais qui n'arrive pas : la liste des cartes ne rétrécit pas, la progression de l'accueil reste juste ; un 404 la raccourcit", { timeout: 90000 }, async () => {
  // Liste connue : 6 cartes (dont 2 qui n'existent qu'en anglais) ; on possède 001 et 005
  const six = ["sv01-001", "sv01-002", "sv01-003", "sv01-004", "sv01-005", "sv01-006"];
  const storage = { "pk.owned": { "sv01-001": true, "sv01-005": true }, "pk.setids.sv01": six };
  const page = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/v2/en/sets/sv01", () => {}) });   // l'anglais ne répond jamais
  await page.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 15000 });
  assert.deepEqual(await ls(page, "pk.setids.sv01"), six, "les 6 cartes restent connues");
  assert.equal(await page.evaluate(() => setProgress(briefSet("sv01")).n), 2, "001 et 005 comptées");
  assert.deepEqual(page.errors, []);
  await page.context().close();
  // L'extension n'existe pas en anglais (404) : la lecture est complète, la liste suit le français
  const p404 = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/v2/en/sets/sv01", r => r.fulfill({ status: 404, body: "{}" })) });
  await p404.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 15000 });
  await p404.waitForFunction(() => JSON.parse(localStorage.getItem("pk.setids.sv01")).length === 4);
  await p404.context().close();
});

test("anglais en retard : rien ne bouge à son arrivée ; le geste suivant montre l'extension complète, compteurs ensemble", { timeout: 90000 }, async () => {
  const { tcgdex } = require("./fixtures");
  const en = tcgdex("https://api.tcgdex.net/v2/en/sets/sv01");
  const enPlus = { ...en, cardCount: { ...(en.cardCount || {}), total: 5 },
    cards: [...en.cards, { id: "sv01-005", localId: "005", name: "Card only in English", image: null }] };
  let appels = 0;
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-005": true } },
    prepare: ctx => ctx.route("https://api.tcgdex.net/v2/en/sets/sv01", async r => {
      appels++; await new Promise(x => setTimeout(x, 8000));
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(enPlus) }).catch(() => {});
    }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 15000 });
  assert.equal(await page.locator("#kOwned").innerText(), "1/4", "sans l'anglais (abandonné après 5 s)");
  const y0 = await page.locator('.card[data-id="sv01-002"]').evaluate(e => e.getBoundingClientRect().top);
  // L'anglais finit par arriver (nouvel essai en arrière-plan)
  await page.waitForFunction(() => !!(current && current.enAttente), null, { timeout: 20000 });
  assert.equal(await page.locator('.card[data-id="sv01-005"]').count(), 0, "rien n'est ajouté sous le doigt");
  assert.equal(await page.locator('.card[data-id="sv01-002"]').evaluate(e => e.getBoundingClientRect().top), y0, "rien ne bouge");
  assert.equal(await page.locator("#kOwned").innerText(), "1/4", "compteurs inchangés tant que la grille l'est");
  assert.ok((await ls(page, "pk.setids.sv01")).includes("sv01-005"), "la progression (accueil) est corrigée");
  // Geste suivant : filtre « Je l'ai » → la carte anglaise possédée apparaît, compteurs ajustés ensemble
  await page.locator('[data-f="owned"]').click();
  await page.locator('.card[data-id="sv01-005"]').waitFor();
  assert.equal(await page.locator("#kOwned").innerText(), "2/5");
  assert.equal((await ls(page, "pk.ownedMeta"))["sv01-005"]?.setId, "sv01", "fiche de la carte possédée complétée");
  assert.equal(appels, 2, "un seul nouvel essai");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("accueil : une extension aux cartes connues plus nombreuses que le total officiel n'est pas annoncée complète", { timeout: 60000 }, async () => {
  const six = ["sv01-001", "sv01-002", "sv01-003", "sv01-004", "sv01-005", "sv01-006"];
  const page = await openApp(env.browser, env.url, { storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true, "sv01-003": true, "sv01-004": true }, "pk.setids.sv01": six } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#mineShelf .album").first().waitFor();
  assert.match(await page.locator("#mineShelf .album").first().innerText(), /4 \/ 6 cartes/, "4/6, pas 4/4");
  await page.locator("#allSets summary").first().click();
  const lien = page.locator('#allSets .setlink[href="#set-sv01"]');
  await lien.waitFor();
  assert.match(await lien.innerText(), /4\/6/);
  assert.equal(await lien.locator(".bar.done").count(), 0, "pas de barre « complète »");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("serveur des cartes en panne (500) : même repli ; en ligne, une copie ancienne est rafraîchie", { timeout: 90000 }, async () => {
  const storage = copiesAnciennes(30);
  const panne = await openApp(env.browser, env.url, { storage, hash: "set-sv01",
    prepare: ctx => ctx.route("https://api.tcgdex.net/**", r => r.fulfill({ status: 500, body: "panne" })) });
  await panne.locator('.card[data-id="sv01-001"]').waitFor({ timeout: 10000 });
  assert.deepEqual(panne.errors, []);
  await panne.context().close();
  // En ligne : la copie de 30 jours est remplacée par la réponse fraîche
  const page = await openApp(env.browser, env.url, { storage, hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const t = await page.evaluate(() => JSON.parse(localStorage.getItem("pk.set.fr.sv01")).t);
  assert.ok(Date.now() - t < 60000, "copie rafraîchie");
  // Sans aucune copie et hors ligne : le message d'erreur reste
  const vide = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/**", r => r.abort()) });
  await vide.locator("#main", { hasText: /Impossible/ }).first().waitFor({ timeout: 10000 });
  await vide.context().close();
  await page.context().close();
});

test("fiche : « − » puis « + » rend le dernier double à l'identique (état propre, échange), et le dit", async () => {
  const item = { q: 3, c: "NM", t: 3, x: ["EX", "PL"] };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": item } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-open="sv01-001"]').first().click();
  const moins = page.locator('#mine [data-step="q"][data-d="-1"]'), plus = page.locator('#mine [data-step="q"][data-d="1"]');
  const it = async () => (await ls(page, "pk.items"))["sv01-001"];
  await moins.click();
  assert.deepEqual(await it(), { q: 2, c: "NM", t: 2, x: ["EX"] });
  assert.match(await page.locator("#toast").innerText(), /3e exemplaire retiré \(PL, à l'échange\)\. « \+ » le remet/);
  await moins.click();
  await plus.click();
  assert.deepEqual(await it(), { q: 2, c: "NM", t: 2, x: ["EX"] }, "« − − + » : l'état intermédiaire exact");
  assert.match(await page.locator("#toast").innerText(), /2e exemplaire rétabli \(EX, à l'échange\)/);
  await plus.click();
  assert.deepEqual(await it(), item, "avant : « + » ajoutait un exemplaire « comme le 1er » et l'échange restait à 2");
  assert.equal(await page.locator("#mQ").innerText(), "3");
  // Pile vide : « + » ajoute un exemplaire neuf, comme avant
  await plus.click();
  assert.deepEqual(await it(), { q: 4, c: "NM", t: 3, x: ["EX", "PL"] });
  // Une retouche entre « − » et « + » (échange) : « + » ordinaire, rien de périmé ne revient
  await moins.click();
  await page.locator('#mine [data-step="t"][data-d="-1"]').click();
  await plus.click();
  assert.deepEqual(await it(), { q: 4, c: "NM", t: 2, x: ["EX", "PL"] });
  // Fiche fermée puis rouverte : la mémoire est oubliée
  await moins.click();
  await page.keyboard.press("Escape");
  await page.locator('[data-open="sv01-001"]').first().click();
  await plus.click();
  assert.deepEqual(await it(), { q: 4, c: "NM", t: 2, x: ["EX", "PL"] }, "le 4e revient « comme le 1er », pas en échange");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Tout cocher » ne retire plus toute la collection d'un toucher : il le dit, le confirme, et s'annule", async () => {
  const items = { "sv01-001": { q: 3, c: "NM", t: 1 }, "sv01-002": { q: 1, c: "EX", t: 0 } };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": items } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  assert.equal(await page.locator("#checkAll").textContent(), "Tout cocher", "tout n'est pas coché");
  await page.locator('[data-f="owned"]').click();   // filtre « Je l'ai » : tout ce qui est affiché est coché
  assert.equal(await page.locator("#checkAll").textContent(), "Tout décocher", "le bouton dit ce qu'il va faire");
  await toucherTout(page);
  assert.equal(await page.locator("#checkAll").textContent(), "Confirmer : décocher 2 cartes");
  assert.deepEqual(Object.keys(await ls(page, "pk.owned")).sort(), ["sv01-001", "sv01-002"], "un toucher ne retire rien");
  await page.waitForTimeout(450);   // délibéré : un 2e toucher sous 400 ms est un double toucher, ignoré
  await toucherTout(page);
  assert.deepEqual(await ls(page, "pk.owned"), {}, "confirmé : décochées");
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (2 cartes décochées)");
  await page.waitForTimeout(450);   // délibéré : « Annuler » apparaît sous le doigt, un double toucher ne l'actionne pas
  await toucherTout(page);
  assert.deepEqual(Object.keys(await ls(page, "pk.owned")).sort(), ["sv01-001", "sv01-002"], "annulé : remises");
  assert.deepEqual(await ls(page, "pk.items"), items, "exemplaires, états et échanges retrouvés à l'identique");
  assert.match(await page.locator("#toast").innerText(), /2 cartes remises/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Tout cocher » s'annule aussi : seules les cartes cochées par le geste repartent, sauf celles retouchées depuis", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const possede = async () => Object.keys(await ls(page, "pk.owned")).sort();
  // Une carte décochée plus tôt avec ses détails : « Tout cocher » ne doit pas les perdre si on annule
  await page.evaluate(() => retiredCards.set("sv01-003", { item: { q: 2, c: "NM", t: 1 }, meta: null }));
  await page.locator('[data-f="missing"]').click();
  await toucherTout(page);
  await page.waitForTimeout(450);
  await toucherTout(page);
  assert.deepEqual(await possede(), ["sv01-001", "sv01-002", "sv01-003", "sv01-004"], "confirmé : cochées");
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (3 cartes cochées)");
  assert.match(await page.locator("#toast").innerText(), /3 cartes cochées\. Pour annuler/);
  // Double toucher : « Annuler » est apparu sous le doigt, il ne part pas
  await toucherTout(page);
  assert.equal((await possede()).length, 4, "un toucher sous 400 ms n'annule rien");
  // Entre-temps : un double ajouté à sv01-002, et le filtre change (les cartes cochées restent concernées)
  await page.evaluate(() => setItem("sv01-002", { q: 2 }));
  await page.locator('[data-f="all"]').click();
  await page.waitForTimeout(450);
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (3 cartes cochées)", "le bouton survit au changement de filtre");
  await toucherTout(page);
  assert.deepEqual(await possede(), ["sv01-001", "sv01-002"], "annulé, sauf la carte retouchée ; celle d'avant reste");
  assert.match(await page.locator("#toast").innerText(), /2 cartes décochées · 1 gardée/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "checkAll", "le focus reste sur le bouton (clavier, lecteur d'écran)");
  assert.equal(await page.evaluate(() => retiredCards.get("sv01-003")?.item?.q), 2, "les détails d'avant reviennent en réserve");
  // Recocher sv01-003 rend ses 2 exemplaires
  await page.locator('[data-f="all"]').click();
  await page.locator('.card[data-id="sv01-003"] input[type=checkbox], .card[data-id="sv01-003"] .own').first().click();
  assert.equal((await ls(page, "pk.items"))["sv01-003"]?.q, 2);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Annuler » ne défait pas une carte reprise à la main entre-temps (cocher comme décocher)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const possede = async () => Object.keys(await ls(page, "pk.owned")).sort();
  const coche = async id => { await page.locator(`input[data-own="${id}"]`).click(); };
  // « Tout cocher », puis sv01-003 décochée et recochée à la main : c'est le dernier geste, il tient
  await toucherTout(page); await page.waitForTimeout(450); await toucherTout(page);
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (3 cartes cochées)");
  await coche("sv01-003"); await coche("sv01-003");
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (2 cartes cochées)", "le compte suit");
  await page.waitForTimeout(450);
  await toucherTout(page);
  assert.deepEqual(await possede(), ["sv01-001", "sv01-003"], "la carte reprise à la main reste");
  // « Tout décocher », puis sv01-001 cochée et décochée à la main : « Annuler » ne la ressuscite pas
  await page.locator('[data-f="owned"]').click();
  await toucherTout(page); await page.waitForTimeout(450); await toucherTout(page);
  assert.deepEqual(await possede(), []);
  await page.locator('[data-f="all"]').click();
  await coche("sv01-001"); await coche("sv01-001");
  assert.equal(await page.locator("#checkAll").textContent(), "Annuler (1 carte décochée)");
  await page.waitForTimeout(450);
  await toucherTout(page);
  assert.deepEqual(await possede(), ["sv01-003"]);
  // Le lot entièrement repris à la main : plus rien à annuler, le bouton redevient « Tout cocher »
  await page.locator('[data-f="missing"]').click();
  await toucherTout(page); await page.waitForTimeout(450); await toucherTout(page);
  await page.locator('[data-f="all"]').click();   // cochées, elles ont quitté « Il me manque »
  for(const id of ["sv01-001", "sv01-002", "sv01-004"]) await coche(id);
  assert.equal(await page.locator("#checkAll").textContent(), "Tout cocher");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Tout cocher » : la confirmation ne vaut que pour ce qu'elle annonce (filtre changé, liste vide, double toucher)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  const possede = async () => Object.keys(await ls(page, "pk.owned")).sort();
  // Annoncé « cocher 3 » (« Il me manque »), puis filtre « Je l'ai » : le toucher suivant n'exécute rien
  await page.locator('[data-f="missing"]').click();
  await toucherTout(page);
  assert.equal(await page.locator("#checkAll").textContent(), "Confirmer (3 cartes)");
  await page.locator('[data-f="owned"]').click();
  assert.equal(await page.locator("#checkAll").textContent(), "Tout décocher", "confirmation désarmée par le changement de filtre");
  await page.waitForTimeout(450);
  await toucherTout(page);
  assert.equal(await page.locator("#checkAll").textContent(), "Confirmer : décocher 1 carte", "nouvelle annonce, rien d'exécuté");
  assert.deepEqual(await possede(), ["sv01-001"]);
  // Un rafraîchissement sans changement de liste (prix chargés en arrière-plan) ne désarme pas
  await page.evaluate(() => { refreshKpis(); renderGrid(); });
  assert.equal(await page.locator("#checkAll").textContent(), "Confirmer : décocher 1 carte", "toujours armé");
  await page.waitForTimeout(450);
  await toucherTout(page);
  assert.deepEqual(await possede(), [], "confirmé malgré le rafraîchissement");
  await page.waitForTimeout(450);
  await toucherTout(page);   // « Annuler »
  assert.deepEqual(await possede(), ["sv01-001"]);
  // Liste vide : rien à cocher ni décocher
  await page.locator('[data-f="all"]').click();
  await page.locator("#q").fill("zzzz introuvable");
  await toucherTout(page);
  assert.match(await page.locator("#toast").innerText(), /Aucune carte affichée/);
  assert.equal(await page.locator("#checkAll").textContent(), "Tout cocher");
  await page.locator("#q").fill("");
  // Double toucher : il arme la confirmation, il ne l'exécute pas
  await toucherTout(page, "dblclick");
  assert.equal(await page.locator("#checkAll").textContent(), "Confirmer (4 cartes)");
  assert.deepEqual(await possede(), ["sv01-001"], "rien coché par un double toucher");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("décocher une carte par erreur : la recocher rend ses exemplaires (grille, fiche, après « Tout décocher »)", async () => {
  const items = { "sv01-001": { q: 3, c: "NM", t: 1 }, "sv01-002": { q: 2, c: "", t: 0 } };
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true, "sv01-002": true }, "pk.items": items } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  // Grille, filtre « Je l'ai » : la carte décochée disparaît, le message dit où la retrouver
  await page.locator('[data-f="owned"]').click();
  await page.locator('.card[data-id="sv01-001"] input[data-own]').click();   // (pas uncheck() : la carte quitte la vue)
  await page.locator('.card[data-id="sv01-001"]').waitFor({ state: "detached" });
  assert.equal(await page.locator("#toast").innerText(), "Carte retirée. Recoche-la (filtre « Il me manque ») pendant cette séance pour retrouver ses détails : 3 exemplaires, 1 à l'échange, état Near Mint.");
  assert.equal((await ls(page, "pk.items"))["sv01-001"], undefined, "réellement retirée");
  await page.locator('[data-f="missing"]').click();
  await page.locator('.card[data-id="sv01-001"] input[data-own]').click();   // (pas check() : la carte quitte « Il me manque »)
  await page.locator('.card[data-id="sv01-001"]').waitFor({ state: "detached" });
  assert.equal(await page.locator("#toast").innerText(), "Carte ajoutée : Pikachu. Pour la revoir ou la décocher : filtre «\u00a0Je l'ai\u00a0». Détails retrouvés : 3 exemplaires, 1 à l'échange, état Near Mint.");
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], items["sv01-001"]);
  // Fiche carte : même chose
  await page.locator('[data-f="all"]').click();
  await page.locator('[data-open="sv01-002"]').first().click();
  await page.locator("#dlgOwn").uncheck();
  await page.locator("#dlgOwn").check();
  assert.deepEqual((await ls(page, "pk.items"))["sv01-002"], items["sv01-002"]);
  assert.equal(await page.locator("#mQ").innerText(), "2", "la fiche montre les 2 exemplaires");
  await page.locator("#dlg .close").click();
  // « Tout décocher » confirmé, puis on recoche UNE carte (sans « Annuler ») : ses détails reviennent
  await page.locator('[data-f="owned"]').click();
  await toucherTout(page); await page.waitForTimeout(450); await toucherTout(page);
  assert.deepEqual(await ls(page, "pk.owned"), {});
  await page.locator('[data-f="missing"]').click();
  await page.locator('.card[data-id="sv01-002"] input[data-own]').click();   // (pas check() : la carte quitte « Il me manque »)
  await page.locator('.card[data-id="sv01-002"]').waitFor({ state: "detached" });
  assert.deepEqual((await ls(page, "pk.items"))["sv01-002"], items["sv01-002"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("décocher puis recocher : jamais de détails périmés (après « Annuler », ou carte ramenée à 1 exemplaire)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true }, "pk.items": { "sv01-001": { q: 3, c: "NM", t: 1 } } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  // « Tout décocher » puis « Annuler » : la carte revient avec ses 3 exemplaires
  await page.locator('[data-f="owned"]').click();
  await toucherTout(page); await page.waitForTimeout(450); await toucherTout(page);
  await page.waitForTimeout(450);   // « Annuler » apparaît sous le doigt : un double toucher ne l'actionne pas
  await toucherTout(page);   // « Annuler »
  assert.deepEqual((await ls(page, "pk.items"))["sv01-001"], { q: 3, c: "NM", t: 1 });
  // On la ramène à 1 exemplaire sans état ni échange, puis on la décoche et la recoche
  await page.evaluate(() => { setItem("sv01-001", { q: 1, c: "", t: 0 }); });
  await page.locator('[data-f="all"]').click();
  await page.locator('.card[data-id="sv01-001"] input[data-own]').uncheck();
  await page.locator('.card[data-id="sv01-001"] input[data-own]').check();
  const it = (await ls(page, "pk.items"))["sv01-001"];
  assert.ok(!it || (it.q === 1 && !it.c && !it.t), `aucun détail périmé rétabli : ${JSON.stringify(it)}`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
