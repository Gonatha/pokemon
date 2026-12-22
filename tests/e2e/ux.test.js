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

test("décocher une carte détaillée (doubles, état, offre) demande confirmation ; une carte simple, non", async () => {
  const page = await mobile({ hash: "set-sv01", storage: DOUBLE });
  const messages = []; let reponse = false;
  page.on("dialog", d => { messages.push(d.message()); return reponse ? d.accept() : d.dismiss(); });
  const caseGrille = page.locator('input[data-own="sv01-001"]');
  await caseGrille.click();
  assert.equal(messages.length, 1);
  assert.equal(await caseGrille.isChecked(), true, "refus : la case reste cochée");
  assert.equal((await ls(page, "pk.items"))["sv01-001"].q, 3, "refus : rien n'est perdu");
  await page.locator('[data-open="sv01-001"]').first().click();
  await page.locator("#dlgOwn").click();
  assert.equal(messages.length, 2, "même protection dans la fiche");
  assert.equal(await page.locator("#dlgOwn").isChecked(), true);
  await page.locator("#dlg .close").click();
  await page.locator('input[data-own="sv01-002"]').click();
  assert.equal(messages.length, 2, "carte simple : aucune question");
  assert.equal((await ls(page, "pk.owned"))["sv01-002"], undefined);
  reponse = true;
  await caseGrille.click();
  assert.equal((await ls(page, "pk.owned"))["sv01-001"], undefined, "accord : la carte est retirée");
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("tout décocher une extension complète demande confirmation", async () => {
  const page = await mobile({ hash: "set-sv02", storage: { "pk.owned": { "sv02-001": true, "sv02-002": true } } });
  let vu = 0; page.on("dialog", d => { vu++; return d.dismiss(); });
  await page.locator(".acts summary").click();
  await page.locator("#checkAll").click();
  assert.equal(vu, 1);
  assert.equal(Object.keys(await ls(page, "pk.owned")).length, 2);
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
  for(const [hash, nom] of [["classeurs", /^Classeurs/], ["echanges", /^Échanges/], ["calendrier", /^Plus/], ["pokemon-25", /^Plus/], ["", /^Collection/]]){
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
