// Touche « Rechercher » du clavier d'un téléphone dans les champs qui filtrent à la frappe : elle range le clavier
// (le champ perd le focus) sans rien ouvrir ni choisir. Au clavier d'un ordinateur, rien ne change.
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Écran tactile (comme un téléphone) : `(pointer: coarse)`
async function tactile(page){
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  assert.equal(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), true);
}
const actif = page => page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
async function entree(page, sel, texte){
  await page.locator(sel).fill(texte);
  await page.locator(sel).press("Enter");
}

test("téléphone, extension : « Rechercher » range le clavier ; recherche, grille, filtre et adresse intacts", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await tactile(page);
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await page.locator('[data-f="missing"]').click();
  await entree(page, "#q", "pika");
  await page.waitForFunction(() => document.activeElement?.id !== "q");
  assert.equal(await page.locator("#q").inputValue(), "pika");
  assert.equal(await page.locator('.card[data-id="sv01-001"]').isVisible(), true, "la carte trouvée est là");
  assert.equal(await page.locator('.card[data-id="sv01-004"]').count(), 0);
  assert.equal(await page.locator('[data-f="missing"]').getAttribute("aria-pressed"), "true", "filtre gardé");
  assert.equal(await page.evaluate(() => location.hash), "#set-sv01");
  assert.equal(await page.locator("#dlg").isVisible(), false, "aucune fiche ouverte");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("téléphone, accueil : « Rechercher » range le clavier, les résultats restent (y compris les cartes, qui arrivent après)", async () => {
  const page = await openApp(env.browser, env.url);
  await page.setViewportSize({ width: 390, height: 844 });
  await tactile(page);
  await page.locator("#homeQ").click();
  await entree(page, "#homeQ", "dracau");
  await page.waitForFunction(() => document.activeElement?.id !== "homeQ");
  await page.locator('#homeCards [data-carte="sv01-004"]').waitFor();
  assert.equal(await page.locator("#homeQ").inputValue(), "dracau");
  assert.equal(await page.evaluate(() => location.hash), "");
  assert.equal(await page.locator("#dlg").isVisible(), false);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("tablette, accueil : « Rechercher » touché avant l'arrivée des cartes, elles ne naissent pas hors de vue", async () => {
  const page = await openApp(env.browser, env.url);
  await page.setViewportSize({ width: 1024, height: 768 });
  await tactile(page);
  await page.locator("#allSets details").first().waitFor();
  // Le champ, bas dans l'écran, n'a pas été remonté par le toucher (comme un focus au clavier de tablette)
  await page.evaluate(() => document.querySelector("#homeQ").focus({ preventScroll: true }));
  await page.keyboard.type("evol");
  await page.keyboard.press("Enter");
  await page.locator("#homeCards [data-carte]").first().waitFor();
  await page.waitForTimeout(200);
  const r = await page.evaluate(() => { const b = document.querySelector("#homeCards [data-carte]").getBoundingClientRect(); return { haut: b.top, bas: b.bottom, vh: innerHeight }; });
  assert.ok(r.haut >= 0 && r.bas <= r.vh, "carte entière à l'écran : " + JSON.stringify(r));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("téléphone, accueil : « Rechercher » quand les cartes sont déjà là ne fait rien défiler plus tard", async () => {
  const page = await openApp(env.browser, env.url);
  await page.setViewportSize({ width: 390, height: 844 });
  await tactile(page);
  await page.locator("#homeQ").click();
  await page.locator("#homeQ").fill("pika");
  await page.locator('#homeCards [data-carte="sv01-001"]').waitFor();
  await page.locator("#homeQ").press("Enter");
  await page.waitForFunction(() => document.activeElement?.id !== "homeQ");
  // Plus tard, sans nouvelle frappe : retour en haut, puis un nouveau rendu des cartes (changement de langue)
  await page.evaluate(() => scrollTo(0, 0));
  await page.evaluate(() => { const s = document.querySelector("#lang"); s.value = "en"; s.dispatchEvent(new Event("change", { bubbles: true })); });
  await page.waitForFunction(() => document.querySelector("#homeCards")?.dataset.lang === "en");
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => scrollY), 0, "aucun défilement non demandé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("téléphone, assistant de classeur : « Rechercher » range le clavier sans rien choisir ni fermer", async () => {
  const meta = (id, name) => ({ name, set: "Écarlate et Violet", setId: "sv01", n: id.split("-")[1], img: null });
  const page = await openApp(env.browser, env.url, { hash: "classeurs", storage: {
    "pk.owned": { "sv01-001": true, "sv01-002": true },
    "pk.ownedMeta": { "sv01-001": meta("sv01-001", "Pikachu"), "sv01-002": meta("sv01-002", "Salamèche") } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await tactile(page);
  await page.locator(".bl-empty [data-act=new]").click();
  await page.locator('#bwFoot [data-go="2"]').click();
  await page.locator('.bw-kind[data-kind="set"]').click();
  await entree(page, "#bwSetQ", "evolutions");
  await page.waitForFunction(() => document.activeElement?.id !== "bwSetQ");
  assert.deepEqual(await page.locator(".bw-set").evaluateAll(l => l.map(b => b.dataset.set)), ["sv02"]);
  assert.equal(await page.locator(".bw-set[aria-pressed=true]").count(), 0, "aucune extension choisie");
  await page.locator('.bw-kind[data-kind="pick"]').click();
  await entree(page, "#bwPickQ", "salameche");
  await page.waitForFunction(() => document.activeElement?.id !== "bwPickQ");
  assert.deepEqual(await page.locator(".bw-pick").evaluateAll(l => l.map(b => b.dataset.pick)), ["sv01-002"]);
  assert.equal(await page.locator('.bw-pick[aria-pressed="true"]').count(), 0, "aucune carte choisie");
  assert.equal(await page.locator("dialog[open]").count(), 1, "l'assistant reste ouvert");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("tablette, liste des extensions : « Rechercher » range le clavier, rien ne s'ouvre", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 1024, height: 768 });
  await tactile(page);
  await page.locator("#setSearch").waitFor();
  await entree(page, "#setSearch", "paldea");
  await page.waitForFunction(() => document.activeElement?.id !== "setSearch");
  assert.equal(await page.locator("#setSearch").inputValue(), "paldea");
  assert.equal(await page.evaluate(() => location.hash), "#set-sv01", "aucune extension ouverte");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("ordinateur (souris) : Entrée garde le focus ; au téléphone, une composition en cours (IME) aussi", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('.card[data-id="sv01-004"]').waitFor();
  await entree(page, "#q", "pika");
  await page.waitForTimeout(200);
  assert.equal(await actif(page), "q", "au clavier d'un ordinateur, on garde sa place");
  await tactile(page);
  await page.locator("#q").focus();
  await page.evaluate(() => document.querySelector("#q").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })));
  await page.waitForTimeout(200);
  assert.equal(await actif(page), "q", "Entrée qui valide une composition : le clavier reste");
  // Un champ de formulaire (Explorer) marqué comme les autres : Entrée l'envoie toujours (blur l'aurait annulé)
  await page.evaluate(() => { location.hash = "explorer"; });
  const champ = page.locator("#exPokeQ");
  await champ.waitFor();
  assert.equal(await champ.evaluate(el => { el.setAttribute("enterkeyhint", "search"); window.__envois = 0;
    el.form?.addEventListener("submit", e => { e.preventDefault(); window.__envois++; }, true); return !!el.form; }), true, "champ dans un formulaire");
  await champ.fill("pika");
  await champ.press("Enter");
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__envois), 1, "le formulaire est envoyé");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
