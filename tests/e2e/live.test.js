// Scanner en continu : fausse caméra de Chromium + faux moteur de lecture, vraie chaîne de reconnaissance
// (lecture du numéro, recherche TCGdex, prix), son, liste de la séance, ajout et vidéo enregistrée.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { setup, openApp: open, ls, FAKE_CAMERA, fakeScanner } = require("./helpers");
const { tcgdex } = require("./fixtures");

// Les extensions du faux TCGdex ont 4 et 2 cartes ; un vrai numéro imprimé a un total d'au moins 5
// (« 001/4 » n'est pas lu comme un numéro). Ici, elles ont la taille d'extensions réelles.
const OFFICIAL = { sv01: 165, sv02: 102 };
const openApp = (browser, url, o) => open(browser, url, { ...o, prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", route => {
  const body = tcgdex(route.request().url());
  body.sets.forEach(s => { s.cardCount = { total: OFFICIAL[s.id], official: OFFICIAL[s.id] }; });
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
}) });

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

// Deux gestes voulus, pas un double toucher : un 2e appui à moins de 400 ms d'un avertissement est ignoré
const geste = page => page.waitForTimeout(450);

async function openLive(page){
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  await page.locator("#scanLive").click();
  await page.locator(".live-panel").waitFor();
}

test("mode continu : chaque carte est reconnue toute seule, avec son prix et un « gling », une seule fois", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv02-002": true } } });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await openLive(page);
  assert.match(await page.locator("#scanDlg h2").innerText(), /en continu/);
  assert.equal(await page.locator("#scanQ").isVisible(), false, "la recherche manuelle s'efface en mode continu");

  // 1re carte : Pikachu, n° 001/165
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  const hud = page.locator("#scanDlg .live-hud");
  await hud.getByText("Pikachu").waitFor({ timeout: 15000 });
  await hud.getByText("5,00").waitFor({ timeout: 5000 });   // prix Cardmarket du faux TCGdex
  assert.match(await hud.innerText(), /Écarlate et Violet · n° 001\/165[\s\S]*Nouvelle !/);
  assert.ok(await page.evaluate(() => window.__notes) >= 2, "le « gling » a sonné");
  const notes = await page.evaluate(() => window.__notes);

  // Carte gardée devant la caméra : relue plusieurs fois, jamais réannoncée
  await page.waitForTimeout(1500);
  assert.equal(await page.evaluate(() => window.__notes), notes, "pas de 2e « gling » pour la même carte");
  assert.equal(await page.locator(".ls-list li").count(), 1);
  // Le message alterne à chaque relecture (« N° lu … — recherche… » puis « … déjà reconnue ») : on l'attend au
  // lieu de le lire à un instant donné (échec intermittent en CI quand la lecture tombait sur « recherche… »)
  await page.locator("#scanDlg .scan-msg", { hasText: /Pikachu déjà reconnue/ }).waitFor({ timeout: 5000 });

  // 2e carte : Mew (déjà dans la collection), n° 002/102
  await page.evaluate(() => { window.__ocrText = "Mew 002/102"; });
  await hud.getByText("Mew").waitFor({ timeout: 15000 });
  await hud.getByText("Déjà dans ta collection ×1").waitFor();
  assert.ok(await page.evaluate(() => window.__notes) > notes, "nouveau « gling »");
  const items = page.locator(".ls-list li");
  assert.equal(await items.count(), 2);
  assert.match(await items.nth(0).innerText(), /Mew/, "la plus récente en tête");
  await page.locator(".ls-head").getByText("valeur 17,00").waitFor();   // 5 + 12

  // Rien n'est ajouté sans accord ; « ＋ Je l'ai » ajoute la carte
  assert.equal((await ls(page, "pk.owned"))["sv01-001"], undefined);
  await page.getByRole("button", { name: "Ajouter Pikachu à ma collection" }).click();
  await page.locator(".ls-list li", { hasText: "Pikachu" }).getByText("✓ Ajoutée").waitFor();
  assert.equal((await ls(page, "pk.owned"))["sv01-001"], true);
  assert.equal((await ls(page, "pk.items"))?.["sv02-002"]?.q ?? 1, 1, "Mew pas touchée");

  // Retirer une erreur de lecture : toujours devant la caméra, elle ne revient pas (ni « gling »),
  // et le message dit comment la scanner à nouveau (au lieu de « déjà reconnue »)
  const avantRetrait = await page.evaluate(() => window.__notes);
  await page.getByRole("button", { name: "Retirer Mew de la liste" }).click();
  assert.equal(await items.count(), 1);
  await page.locator("#scanDlg .scan-msg").getByText("Mew retirée de la liste").waitFor({ timeout: 5000 });
  assert.equal(await items.count(), 1, "pas réajoutée tant qu'elle est devant la caméra");
  assert.equal(await page.evaluate(() => window.__notes), avantRetrait, "pas de « gling »");

  // Son coupé : plus de « gling », bouton à jour, réglage gardé
  await page.locator("[data-live-sound]").click();
  assert.equal(await page.locator("[data-live-sound]").getAttribute("aria-pressed"), "false");
  assert.equal(await ls(page, "pk.liveSound"), false);
  const before = await page.evaluate(() => window.__notes);
  await page.evaluate(() => { window.__ocrText = "Salamèche 002/165"; });
  await hud.getByText("Salamèche").waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => window.__notes), before, "son coupé");

  // Quitter le mode continu : retour au scanner classique
  await page.locator("[data-live-off]").click();
  await page.locator("#scanQ").waitFor();
  assert.equal(await page.locator(".live-panel").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("mode continu : filmer la séance et télécharger la vidéo (MP4 ou WebM, non vide)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await openLive(page);
  // Compte les images dessinées dans le canevas filmé (une seule image = vidéo figée, bug déjà vu)
  await page.evaluate(() => {
    window.__frames = 0;
    const cap = HTMLCanvasElement.prototype.captureStream, draw = CanvasRenderingContext2D.prototype.drawImage;
    HTMLCanvasElement.prototype.captureStream = function(...a){ this.__filmed = true; return cap.apply(this, a); };
    CanvasRenderingContext2D.prototype.drawImage = function(src, ...a){
      if(this.canvas.__filmed && src instanceof HTMLVideoElement) window.__frames++;
      return draw.call(this, src, ...a);
    };
  });
  await page.locator("[data-live-rec]").click();
  await page.locator(".scan-view.recording").waitFor();
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .live-hud").getByText("Pikachu").waitFor({ timeout: 15000 });
  await page.locator(".live-rec-time").getByText(/^0:0[1-9]/).waitFor({ timeout: 5000 });
  assert.ok(await page.evaluate(() => window.__frames) >= 10, "la vidéo suit la caméra image après image");

  // Fermer pendant l'enregistrement : l'enregistrement s'arrête, la fenêtre reste, la vidéo est proposée
  await page.locator("#scanDlg .close").click();
  await page.locator(".live-ready").waitFor();
  assert.equal(await page.locator("#scanDlg").evaluate(d => d.open), true, "vidéo pas perdue sans prévenir");
  assert.match(await page.locator(".live-ready").innerText(), /Ta vidéo est prête · 0:0\d · .*(Ko|Mo) · (MP4|WEBM)/);

  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("[data-live-dl]").click()]);
  assert.match(dl.suggestedFilename(), /^pokeclat-scan-\d{4}-\d\d-\d\d-\d\dh\d\d\.(mp4|webm)$/);
  const file = await dl.path();
  assert.ok(fs.statSync(file).size > 5000, "vidéo non vide");
  await page.locator(".live-ready").getByText("Vidéo enregistrée ✓").waitFor();

  // Vidéo enregistrée : la fenêtre se ferme normalement
  await page.locator("#scanDlg .close").click();
  await page.waitForFunction(() => !document.querySelector("#scanDlg").open);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("mode continu : une vidéo pas encore enregistrée n'est pas perdue au premier clic sur Fermer", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await openLive(page);
  await page.locator("[data-live-rec]").click();
  await page.locator(".live-rec-time").getByText(/^0:01/).waitFor({ timeout: 5000 });
  await page.locator("[data-live-stop]").click();
  await page.locator(".live-ready").waitFor();
  // « Nouvelle vidéo » : la précédente, pas enregistrée, n'est pas écrasée sans prévenir
  await page.locator("[data-live-rec]").click();
  await page.locator("#toast").getByText("précédente n'est pas enregistrée").waitFor();
  assert.equal(await page.locator(".live-ready").count(), 1, "vidéo précédente toujours proposée");
  assert.equal(await page.locator(".scan-view.recording").count(), 0, "pas de nouvel enregistrement");
  await page.keyboard.press("Escape");
  await page.locator("#toast").getByText("pas enregistrée").waitFor();
  assert.equal(await page.locator("#scanDlg").evaluate(d => d.open), true, "1er Échap : retenu, avec un message");
  await geste(page);
  await page.evaluate(() => {   // le moteur de son est fermé avec le scanner
    window.__audioClosed = 0;
    const close = AudioContext.prototype.close;
    AudioContext.prototype.close = function(){ window.__audioClosed++; return close.call(this); };
  });
  await page.locator("#scanDlg .close").click();
  await page.waitForFunction(() => !document.querySelector("#scanDlg").open);
  // L'événement « close » (qui ferme le moteur) arrive à la tâche suivante, après le passage à « fermée » :
  // on l'attend au lieu de lire le compteur entre les deux (rouge en CI sur 03c8a1f)
  await page.waitForFunction(() => window.__audioClosed > 0, null, { timeout: 5000 }).catch(() => {});
  assert.equal(await page.evaluate(() => window.__audioClosed), 1, "moteur de son fermé");
  // Réouverture : séance remise à zéro, caméra relancée
  await page.locator("#scanBtn").click();
  await page.locator("#scanLive").waitFor();
  assert.equal(await page.locator(".live-panel").count(), 0);
  // Le mode continu repart, avec un nouveau moteur de son
  await page.locator("#scanLive").click();
  await page.locator("[data-live-rec]").click();
  await page.locator(".scan-view.recording").waitFor();
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("mode continu : le quitter pendant un enregistrement propose d'abord la vidéo", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await openLive(page);
  await page.locator("[data-live-rec]").click();
  await page.locator(".live-rec-time").getByText(/^0:01/).waitFor({ timeout: 5000 });
  await page.locator("[data-live-off]").click();
  await page.locator(".live-ready").waitFor();
  assert.equal(await page.locator(".live-panel").count(), 1, "toujours en mode continu, vidéo proposée");
  assert.equal(await page.locator(".scan-view.recording").count(), 0, "enregistrement arrêté");
  // 2e clic : on abandonne la vidéo et on revient au scanner classique
  await geste(page);
  await page.locator("[data-live-off]").click();
  await page.locator("#scanQ").waitFor();
  assert.equal(await page.locator(".live-panel").count(), 0);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("mode continu : un double toucher ne vaut pas confirmation, et chaque vidéo a son propre avertissement", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await openLive(page);
  const filmer = async () => {
    await page.locator("[data-live-rec]").click();
    await page.locator(".live-rec-time").getByText(/^0:01/).waitFor({ timeout: 5000 });
    await page.locator("[data-live-stop]").click();
    await page.locator(".live-ready").waitFor();
  };
  await filmer();
  // Double toucher sur « Nouvelle vidéo » : avertit, mais n'abandonne pas la vidéo
  await page.locator("[data-live-rec]").dblclick();
  await page.waitForTimeout(600);
  assert.equal(await page.locator(".scan-view.recording").count(), 0, "pas de nouvel enregistrement");
  assert.equal(await page.locator(".live-ready").count(), 1, "vidéo toujours proposée");
  // Double toucher sur × : retenu
  await page.locator("#scanDlg .close").dblclick();
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#scanDlg").evaluate(d => d.open), true, "double toucher sur × : pas de fermeture");
  // Vidéo 1 abandonnée volontairement (2e appui, plus tard) ; la vidéo 2 a son propre avertissement
  await geste(page);
  await page.locator("[data-live-rec]").click();
  await page.locator(".scan-view.recording").waitFor();
  await page.locator(".live-rec-time").getByText(/^0:01/).waitFor({ timeout: 5000 });
  await page.locator("[data-live-stop]").click();
  await page.locator(".live-ready").waitFor();
  await page.locator("#scanDlg .close").click();
  await page.locator("#toast").getByText("pas enregistrée").waitFor();
  assert.equal(await page.locator("#scanDlg").evaluate(d => d.open), true, "vidéo 2 : retenue au premier clic, avec un message");
  await geste(page);
  await page.locator("[data-live-rec]").click();
  await page.locator("#toast").getByText("précédente n'est pas enregistrée").waitFor();
  assert.equal(await page.locator(".scan-view.recording").count(), 0, "« Nouvelle vidéo » avertit aussi pour la vidéo 2");
  assert.deepEqual(page.errors, []);
  await page.close();
});
