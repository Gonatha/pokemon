// Prix sans connexion : rien n'est tenté ni annoncé, et ils se chargent au retour du réseau.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("prix hors ligne : extension ouverte sans réseau → aucun « 0 prix chargés » ; bouton → « pas de connexion » ; retour du réseau → prix chargés", async () => {
  // 1re visite : l'extension se garde sur l'appareil, mais aucun prix n'arrive (fiches des cartes bloquées)
  let fiches = 0, bloquer = true;
  const page = await openApp(env.browser, env.url, { hash: "set-sv02", prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/cards\/sv0\d-\d+$/, route => { fiches++; return bloquer ? route.abort() : route.fallback(); });
  } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv02-002"]').waitFor();
  await page.waitForFunction(() => !document.querySelector("#loadPrices")?.disabled);   // file de prix finie (en échec)
  await page.evaluate(() => { const t = document.querySelector(".toast"); if(t) t.hidden = true; });
  // Hors ligne, puis l'extension rouverte depuis l'appareil
  await page.context().setOffline(true);
  await page.evaluate(() => { location.hash = "set-sv01"; });
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator('#grid [data-open="sv02-002"]').waitFor();
  const avant = fiches;
  await page.waitForTimeout(800);
  assert.equal(fiches, avant, "aucune fiche demandée hors ligne");
  const toast = () => page.evaluate(() => { const t = document.querySelector(".toast"); return t && !t.hidden ? t.textContent : ""; });
  assert.doesNotMatch(await toast(), /indisponibles|prix chargés/, "aucun « 0 prix chargés, N indisponibles »");
  // Le bouton dit pourquoi
  if(!await page.locator("#loadPrices").isVisible()) await page.locator("summary", { hasText: "Actions" }).click();
  await page.locator("#loadPrices").click();
  assert.match(await toast(), /Pas de connexion internet : les prix se chargeront au retour du réseau/);
  // Le réseau revient : les prix manquants se chargent d'eux-mêmes
  bloquer = false;
  await page.context().setOffline(false);
  await page.waitForFunction(() => /12,00/.test(document.querySelector('#grid .card[data-id="sv02-002"]')?.textContent || ""));
  assert.deepEqual(page.errors.filter(e => !/Failed to fetch|NetworkError|ERR_INTERNET/i.test(e)), []);
  await page.context().close();
});

test("prix : tout en échec alors qu'on se croit en ligne → « Prix indisponibles pour le moment », pas « 0 prix chargés »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv02", prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/cards\/sv0\d-\d+$/, route => route.fulfill({ status: 503, body: "{}" }));
  } });
  await page.locator('#grid [data-open="sv02-002"]').waitFor();
  await page.waitForFunction(() => /Prix indisponibles pour le moment/.test(document.querySelector(".toast")?.textContent || ""));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("prix : retour du réseau pendant qu'une AUTRE extension est en échec → les prix de la précédente ne partent pas, aucune erreur", async () => {
  // Scénario du relecteur : A (sv01) affichée, tri par prix, puis B (sv02) ouverte hors ligne → échec ; le réseau
  // revient, B est toujours en panne : avant, la file de A partait page cachée et renderGrid() plantait.
  const demandees = [];
  let panneB = true;
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/cards\/sv01-\d+$/, route => { demandees.push(route.request().url()); return route.abort(); });
    await ctx.route(/\/v2\/(fr|en)\/sets\/sv02$/, route => panneB ? route.fulfill({ status: 503, body: "{}" }) : route.fallback());
  } });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('#grid [data-open="sv01-001"]').waitFor();
  await page.waitForFunction(() => !document.querySelector("#loadPrices")?.disabled);   // file de A finie (prix absents)
  await page.locator("#sort").selectOption("price");
  await page.context().setOffline(true);
  await page.evaluate(() => { location.hash = "set-sv02"; });
  await page.locator("#main .error").waitFor();
  const avant = demandees.length;
  await page.context().setOffline(false);   // B toujours en panne : son nouvel essai échoue encore
  await page.waitForTimeout(1500);
  assert.equal(demandees.length, avant, "aucune fiche de A demandée page cachée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Calculer la valeur » hors ligne : rien n'est tenté, « pas de connexion » ; calculée au retour du réseau", async () => {
  // Au démarrage, le prix ne passe pas (le calcul automatique échoue, « Calculer la valeur » apparaît)
  let fiches = 0, bloquer = true;
  const page = await openApp(env.browser, env.url, { storage: { "pk.owned": { "sv01-001": true } }, prepare: async ctx => {
    await ctx.route(/\/v2\/(fr|en)\/cards\/sv01-\d+$/, route => { fiches++; return bloquer ? route.abort() : route.fallback(); });
  } });
  await page.locator("#gCalc:not([hidden]):not([disabled])").waitFor();
  assert.doesNotMatch(await page.locator("#gValue").innerText(), /5,00/);
  await page.context().setOffline(true);
  const avant = fiches;
  await page.locator("#gCalc").click();
  await page.waitForFunction(() => /Pas de connexion internet : la valeur sera calculée au retour du réseau/.test(document.querySelector(".toast")?.textContent || ""));
  assert.equal(fiches, avant, "aucune fiche demandée hors ligne");
  bloquer = false;
  await page.context().setOffline(false);   // seul le retour du réseau peut maintenant calculer la valeur
  await page.waitForFunction(() => /5,00/.test(document.querySelector("#gValue")?.textContent || ""));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
