// Calendrier des sorties laissé ouvert : au changement de jour, toute la page suit, à la même position.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

test("calendrier laissé ouvert à minuit : frise, repère et prochaine sortie passent au jour suivant, sans bouger la page", async () => {
  // La veille de la sortie de « Poings Fluides » (ME07, 6 février 2027 en France), 30 s avant minuit
  const page = await openApp(env.browser, env.url, { hash: "calendrier", prepare: ctx => ctx.clock.install({ time: new Date(2027, 1, 5, 23, 59, 30) }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#cal-me07").waitFor();
  const tag = () => page.locator("#cal-me07 .cal-tag").allInnerTexts();
  const repere = () => page.locator("#cal-today").innerText();
  const prochaineFr = () => page.locator(".cal-next-card").first().innerText();
  assert.deepEqual(await tag(), ["J-1"]);
  assert.match(await prochaineFr(), /Demain[\s\S]*Poings Fluides/);
  // Lecture au milieu de la frise, ME07 à mi-écran
  await page.evaluate(() => { const e = document.getElementById("cal-me07"); scrollTo(0, scrollY + e.getBoundingClientRect().top - 400); });
  await page.waitForTimeout(100);
  // Carte repère : la première visible (le repère « Aujourd'hui », lui, se déplace d'une ligne : c'est voulu)
  const premiere = () => page.evaluate(() => { const e = [...document.querySelectorAll(".cal-set[id]")].find(x => x.getBoundingClientRect().bottom > 0); return { id: e.id, top: e.getBoundingClientRect().top }; });
  const avant = await premiere();

  // Minuit passe (le minuteur tourne chaque minute)
  await page.clock.runFor(61000);
  await page.waitForFunction(() => /Aujourd'hui/.test(document.querySelector("#cal-me07 .cal-tag")?.textContent || ""));
  assert.match(await repere(), /6 février 2027/, "repère « Aujourd'hui » sur le nouveau jour");
  assert.match(await prochaineFr(), /Aujourd'hui[\s\S]*Poings Fluides/);
  await page.waitForTimeout(100);
  const apres = await page.evaluate(id => document.getElementById(id).getBoundingClientRect().top, avant.id);
  assert.ok(Math.abs(apres - avant.top) < 4, `la page n'a pas bougé : ${apres} au lieu de ${avant.top}`);
  assert.ok(await page.evaluate(() => scrollY) > 500, "pas remontée en haut");

  // Le lendemain : la sortie est passée, plus personne ne dit « Aujourd'hui » pour elle
  await page.clock.runFor(24 * 3600 * 1000);
  await page.waitForFunction(() => !document.querySelector("#cal-me07 .cal-tag"));
  assert.match(await repere(), /7 février 2027/);
  assert.doesNotMatch(await prochaineFr(), /Poings Fluides/, "la prochaine sortie en France est la suivante");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("calendrier : au retour de l'app au premier plan, un nouveau jour redessine aussi (minuteur gelé)", async () => {
  const page = await openApp(env.browser, env.url, { hash: "calendrier", prepare: ctx => ctx.clock.install({ time: new Date(2027, 1, 5, 23, 59, 30) }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#cal-me07").waitFor();
  await page.locator('[data-cal-show="both"]').focus();
  // L'app dort deux jours (minuteurs gelés), puis revient au premier plan
  await page.clock.setSystemTime(new Date(2027, 1, 7, 9, 0, 0));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /7 février 2027/.test(document.querySelector("#cal-today")?.textContent || ""));
  assert.equal(await page.locator("#cal-me07 .cal-tag").count(), 0, "la sortie passée ne dit plus J-1 ni « Aujourd'hui »");
  assert.equal(await page.evaluate(() => scrollY), 0, "tout en haut : on y reste");
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.calShow), "both", "le focus clavier est rendu");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("calendrier : en haut de page au changement de jour, la page ne glisse pas ; quitté avant minuit, rien n'est redessiné ailleurs", async () => {
  // Cas mesuré par le testeur : le 19 février 2027, les prochaines sorties changent de hauteur (page qui glissait de 25 px)
  const page = await openApp(env.browser, env.url, { hash: "calendrier", prepare: ctx => ctx.clock.install({ time: new Date(2027, 1, 19, 23, 59, 30) }) });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#cal-me07").waitFor();
  const jourAffiche = () => page.locator("#cal-today").innerText();
  const avant = await jourAffiche();
  await page.clock.runFor(61000);
  await page.waitForFunction(a => document.querySelector("#cal-today")?.textContent !== a, avant);
  assert.equal(await page.evaluate(() => scrollY), 0, "la page reste en haut");
  // Quitté avant minuit : la page ouverte ensuite n'est ni remplacée ni défilée
  await page.evaluate(() => { location.hash = "classeurs"; });
  await page.locator(".bl-head").waitFor();
  await page.clock.runFor(24 * 3600 * 1000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  assert.equal(await page.locator("#main > .cal").count(), 0, "les classeurs restent affichés");
  assert.equal(await page.locator(".bl-head").count(), 1);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
