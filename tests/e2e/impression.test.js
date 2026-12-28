// Impression des cartes manquantes : préparée hors ligne (fiches de remplacement), puis réseau revenu — retoucher
// « PDF » sans fermer la fenêtre retente les images manquantes. Avant, le rendu gardé ressortait les fiches sans image.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("imprimer les manquantes : préparé sans images, le réseau revenu, « PDF » retente les images manquantes", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  const png = fs.readFileSync(path.join(__dirname, "../../icons/icon-512.png"));
  const etat = { coupe: true, demandes: 0 };
  await page.context().route("https://assets.tcgdex.net/**", route => {
    etat.demandes++;
    if(etat.coupe) return route.abort();
    return route.request().url().includes("/004/") ? route.fulfill({ status: 404, body: "" })
      : route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: png });
  });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await page.locator('input[data-own="sv01-001"]').check();
  await page.locator(".acts summary").click();
  await page.locator("#printMissing").click();
  await page.locator("#dlg h2", { hasText: "Imprimer les cartes manquantes" }).waitFor();

  // Images injoignables : 3 fiches de remplacement
  const [dl1] = await Promise.all([page.waitForEvent("download"), page.locator("#prPdf").click()]);
  await page.locator("#prNote", { hasText: "3 cartes sans image" }).waitFor();
  assert.ok(dl1);

  // Réseau revenu (Dracaufeu reste introuvable) : même fenêtre, « PDF » à nouveau
  etat.coupe = false;
  const [dl2] = await Promise.all([page.waitForEvent("download"), page.locator("#prPdf").click()]);
  await page.locator("#prNote", { hasText: "PDF prêt : 1 feuille. 1 carte sans image" }).waitFor({ timeout: 10000 });
  const pdf = fs.readFileSync(await dl2.path()).toString("latin1");
  assert.equal((pdf.match(/\/Filter \/DCTDecode/g) || []).length, 3, "toujours trois cartes");

  // Tout est prêt sauf l'introuvable : « Imprimer » ne redemande que lui
  const avant = etat.demandes;
  await page.locator("#prPrint").click();
  await page.locator("#prNote", { hasText: "Fenêtre d'impression ouverte" }).waitFor();
  assert.ok(etat.demandes - avant <= 2, `images redemandées : ${etat.demandes - avant} (seulement Dracaufeu, fr puis en)`);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
