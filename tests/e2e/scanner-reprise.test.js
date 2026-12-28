// Scanner : après une recherche tapée ratée, la caméra reprend sa lecture (le message d'échec reste affiché). Avant,
// la lecture restait en pause sans le dire : la carte suivante présentée n'était jamais lue.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

async function ouvrir(){
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx => ctx.route("https://api.tcgdex.net/v2/*/series/sv", r => {
    const b = tcgdex(r.request().url()); b.sets.forEach(s => { const n = s.id === "sv01" ? 165 : 102; s.cardCount = { total: n, official: n }; });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) }); }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.evaluate(() => { window.__ocrText = ""; });
  await page.locator("#scanBtn").click();
  return page;
}

test("scanner : recherche tapée sans résultat → la caméra lit à nouveau la carte présentée", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  // La carte suivante est présentée à la caméra
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : tant que rien n'est lu, le message d'échec reste affiché", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  assert.match(await page.locator("#scanDlg .scan-out").innerText(), /Aucune carte trouvée pour « zzz introuvable »/);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : recherche ratée avant que la caméra soit prête → elle lit quand même à son arrivée", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanDlg .close").click();
  // Caméra lente à venir (autorisation demandée, appareil lent) : la recherche échoue avant elle
  await page.evaluate(() => {
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async c => { await new Promise(r => { window.__camera = r; }); return gum(c); };
  });
  await page.locator("#scanBtn").click();
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; window.__camera(); });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : photo illisible → message en français, puis la caméra lit la carte présentée", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.locator("#scanFile").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") });
  await page.locator("#scanDlg .scan-out", { hasText: "Cette photo n'a pas pu être lue" }).waitFor({ timeout: 15000 });
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : proposition refusée par une recherche tapée ratée → vidéo rendue à sa taille, cadre neutre", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  await page.evaluate(() => { window.__ocrText = ""; });
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => document.querySelector("#scanDlg .scan").classList.contains("has-res")), false);
  assert.equal(await page.evaluate(() => document.querySelector("#scanDlg .scan-frame").classList.contains("hit")), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Lecture caméra encore en cours quand une recherche tapée démarre puis échoue : son image est d'avant, elle ne
// doit pas proposer de carte une fois la caméra relancée (avant : la carte retirée du cadre apparaissait quand même)
test("scanner : une lecture d'avant la recherche ratée ne propose pas de carte", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await page.evaluate(() => {
    const orig = window.findCards;
    window.__retarder = true;
    window.findCards = async (...a) => {
      if(window.__retarder){ window.__retarder = false; window.__enVol = true; await new Promise(r => { window.__lacher = r; }); }
      return orig(...a);
    };
    window.__ocrText = "Pikachu 001/165";
  });
  await page.waitForFunction(() => window.__enVol === true, null, { timeout: 15000 });
  // La carte quitte le cadre ; on tape une recherche qui ne donne rien
  await page.evaluate(() => { window.__ocrText = ""; });
  await page.locator("#scanQ").fill("zzz introuvable");
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-out", { hasText: "Aucune carte trouvée" }).waitFor({ timeout: 15000 });
  // La relance de la recherche ratée (900 ms) tombe pendant la lecture encore en vol : seul finally peut la relancer
  await page.waitForTimeout(1200);
  await page.evaluate(() => window.__lacher());
  await page.waitForTimeout(2500);
  assert.equal(await page.locator("#scanDlg .scan-res").count(), 0, "aucune carte proposée");
  assert.match(await page.locator("#scanDlg .scan-out").innerText(), /Aucune carte trouvée pour « zzz introuvable »/);
  // La caméra lit toujours : la carte présentée ensuite est bien proposée
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Retient la prochaine lecture caméra dans sa recherche (carte Pikachu au cadre), puis retire la carte du cadre.
// window.__lacher() la laisse finir.
async function lectureEnVol(page){
  await page.evaluate(() => {
    const orig = window.findCards;
    let retarder = true;
    window.findCards = async (...a) => {
      if(retarder){ retarder = false; window.__enVol = true; await new Promise(r => { window.__lacher = r; }); }
      return orig(...a);
    };
    window.__ocrText = "Pikachu 001/165";
  });
  await page.waitForFunction(() => window.__enVol === true, null, { timeout: 15000 });
  await page.evaluate(() => { window.__ocrText = ""; });
}
async function puisLaCameraLit(page){
  await page.evaluate(() => { window.__ocrText = "Pikachu 001/165"; });
  await page.locator("#scanDlg .scan-res h3", { hasText: "Pikachu" }).waitFor({ timeout: 15000 });
  assert.deepEqual(page.errors, []);
  await page.context().close();
}

test("scanner : une lecture d'avant une photo sans résultat ne propose pas de carte, et la caméra continue", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await lectureEnVol(page);
  await page.locator("#scanFile").setInputFiles({ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") });
  await page.locator("#scanDlg .scan-out", { hasText: "Cette photo n'a pas pu être lue" }).waitFor({ timeout: 15000 });
  // La relance de la recherche ratée (900 ms) tombe pendant la lecture encore en vol : elle s'éteint
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__lacher());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#scanDlg .scan-res").count(), 0, "aucune carte proposée");
  assert.match(await page.locator("#scanDlg .scan-out").innerText(), /Cette photo n'a pas pu être lue/);
  await puisLaCameraLit(page);
});

test("scanner : recherche réussie pendant une lecture → sa proposition reste, même refusée ensuite", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await lectureEnVol(page);
  await page.locator("#scanQ").fill("002/165");
  await page.locator("#scanQ").press("Enter");
  const titre = page.locator("#scanDlg .scan-res h3");
  await titre.waitFor({ timeout: 15000 });
  const propose = await titre.innerText();
  assert.doesNotMatch(propose, /Pikachu/, "la recherche doit proposer une autre carte que la lecture en vol");
  // Refusée avant la fin de la lecture : la pause est levée, seule la péremption retient l'ancienne image
  await page.locator("#scanDlg [data-scan-no]").click();
  await page.evaluate(() => window.__lacher());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#scanDlg .scan-res").count(), 0, "l'ancienne lecture ne propose rien");
  await puisLaCameraLit(page);
});

test("scanner : recherche réussie pendant une lecture → la lecture ne remplace pas la proposition", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await lectureEnVol(page);
  await page.locator("#scanQ").fill("002/165");
  await page.locator("#scanQ").press("Enter");
  const titre = page.locator("#scanDlg .scan-res h3");
  await titre.waitFor({ timeout: 15000 });
  const propose = await titre.innerText();
  assert.doesNotMatch(propose, /Pikachu/);
  await page.evaluate(() => window.__lacher());
  await page.waitForTimeout(1500);
  assert.equal(await titre.innerText(), propose);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("scanner : fermé puis rouvert pendant une lecture → rien de l'ancienne image, et la caméra lit", { timeout: 60000 }, async () => {
  const page = await ouvrir();
  await lectureEnVol(page);
  await page.locator("#scanDlg .close").click();
  await page.locator("#scanBtn").click();
  // La première lecture du scanner rouvert tombe pendant l'ancienne, encore en vol
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__lacher());
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("#scanDlg .scan-res").count(), 0, "aucune carte proposée");
  await puisLaCameraLit(page);
});
