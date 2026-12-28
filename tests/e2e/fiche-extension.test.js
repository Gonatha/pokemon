// Ouvrir une carte pendant que les prix de l'extension se chargent : la fiche n'attend pas la file des prix.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const NB = 40, num = i => String(i).padStart(3, "0");
// sv01 agrandie à 40 cartes ; chaque réponse de carte est retenue jusqu'à liberer(n°)
async function ouvrir(){
  const demandes = [], portes = new Map();
  const modele = tcgdex("https://api.tcgdex.net/v2/fr/cards/sv01-001");
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: async ctx => {
    await ctx.route(/\/v2\/\w+\/sets\/sv01$/, r => r.fulfill({ json: { ...tcgdex(r.request().url()),
      cards: Array.from({ length: NB }, (_, i) => ({ id: "sv01-" + num(i + 1), localId: num(i + 1), name: "Carte " + (i + 1) })) } }));
    await ctx.route(/\/v2\/\w+\/cards\/sv01-\d+$/, async r => {
      const n = r.request().url().slice(-3);
      demandes.push(n);
      await new Promise(ok => portes.set(n, ok));
      await r.fulfill({ json: { ...modele, id: "sv01-" + n, localId: n, name: "Carte " + Number(n) } }).catch(() => {});
    });
  } });
  await page.waitForSelector('.card[data-id="sv01-001"]');
  const attendre = async f => { for(let i = 0; i < 200 && !f(); i++) await page.waitForTimeout(20); assert.ok(f(), "demandes : " + demandes); };
  await attendre(() => demandes.length === 6);
  return { page, demandes, attendre, liberer: n => portes.get(n)() };
}
const fiche = (page, n) => page.waitForFunction(n => document.querySelector("#dlg .card-sheet h2")?.textContent.includes("Carte " + n), n, { timeout: 3000 });

test("fiche : une carte dont le prix est déjà chargé, ou en route, n'est pas redemandée", async () => {
  const { page, demandes, attendre, liberer } = await ouvrir();
  liberer("001");
  await attendre(() => demandes.length === 7);   // 001 traitée : la file est passée à la suivante
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await fiche(page, 1);
  assert.equal(demandes.filter(n => n === "001").length, 1, "carte déjà reçue : aucune nouvelle demande");
  await page.click("#dlg .close");
  await page.click('.card[data-id="sv01-004"] [data-open]');   // en route
  liberer("004");
  await fiche(page, 4);
  assert.equal(demandes.filter(n => n === "004").length, 1, "carte en route : la même demande sert");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche : la carte ouverte passe devant la file des prix, qui reprend ensuite", async () => {
  const { page, demandes, attendre, liberer } = await ouvrir();
  await page.click('.card[data-id="sv01-030"] [data-open]');
  await attendre(() => demandes.includes("030"));
  ["001", "002", "003"].forEach(liberer);
  await page.waitForTimeout(400);
  assert.deepEqual(demandes.slice(6), ["030"], "aucun prix demandé pendant que la fiche charge");
  liberer("030");
  await fiche(page, 30);
  await attendre(() => demandes.includes("007"));
  await page.context().close();
});

test("fiche : une carte qui ne répond pas ne bloque pas les prix de l'extension", async () => {
  const { page, demandes, attendre, liberer } = await ouvrir();
  await page.click('.card[data-id="sv01-030"] [data-open]');
  await attendre(() => demandes.includes("030"));
  liberer("001");
  await page.waitForTimeout(4200);
  await attendre(() => demandes.includes("007"));
  await page.context().close();
});

// sv01 telle quelle ; `repondre(langue, n°, nième demande)` : une réponse, "panne" (503), "jamais", ou rien (réponse normale)
async function ouvrirAvec(repondre){
  const demandes = [];
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: ctx =>
    ctx.route(/\/v2\/\w+\/cards\/sv01-\d+$/, r => {
      const [, l, n] = r.request().url().match(/v2\/(\w+)\/cards\/sv01-(\d+)$/);
      demandes.push(l + n);
      const x = repondre(l, n, demandes.filter(d => d === l + n).length);
      if(x === "jamais") return;
      if(x?.dans) return setTimeout(() => r.fulfill({ json: x.json }).catch(() => {}), x.dans);
      if(x === "panne") return r.fulfill({ status: 503, body: "" });
      return x ? r.fulfill({ json: x }) : r.fallback();
    }) });
  await page.waitForSelector('.card[data-id="sv01-001"]');
  return { page, demandes };
}
const carte = l => tcgdex(`https://api.tcgdex.net/v2/${l}/cards/sv01-001`);
const filePrixFinie = page => page.waitForFunction(() => /Actualiser/.test(document.querySelector("#loadPrices")?.textContent));
const titre = (page, t) => page.waitForFunction(t => document.querySelector("#dlg .card-sheet h2")?.textContent.includes(t), t, { timeout: 8000 });

test("fiche : l'anglais reçu pendant une panne du français n'est pas resservi une fois le français revenu", async () => {
  let panne = true;
  const { page, demandes } = await ouvrirAvec((l, n) =>
    l === "fr" ? (panne ? "panne" : { ...carte("fr"), name: "Nom français" }) : { ...carte("fr"), name: "English name" });
  await filePrixFinie(page);
  assert.ok(demandes.includes("en001"), "la file s'est repliée sur l'anglais");
  panne = false;
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await titre(page, "Nom français");
  await page.context().close();
});

test("fiche : une carte qui n'existe qu'en anglais, déjà reçue, n'est pas redemandée", async () => {
  const { page, demandes } = await ouvrirAvec(l => l === "en" ? { ...carte("fr"), name: "English name", pricing: undefined } : undefined);
  await page.context().route(/\/v2\/fr\/cards\/sv01-\d+$/, r => r.fulfill({ status: 404, body: "{}" }));
  await filePrixFinie(page);
  await page.evaluate(() => { prices = {}; ficheCache.clear(); return fetchPrice("sv01-001"); });
  const avant = demandes.length;
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await titre(page, "English name");
  assert.deepEqual(demandes.slice(avant).filter(d => d.endsWith("001")), [], "carte servie depuis la mémoire, sans second appel anglais");
  await page.context().close();
});

test("fiche : un prix manqué pendant une panne de l'anglais est redemandé à l'ouverture", async () => {
  let panne = true;
  const { page } = await ouvrirAvec(l =>
    l === "fr" ? { ...carte("fr"), pricing: undefined } : panne ? "panne" : { ...carte("fr"), pricing: { cardmarket: { avg30: 77.5 } } });
  await filePrixFinie(page);
  panne = false;
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await page.waitForFunction(() => document.querySelector("#dlg .price-main")?.textContent.includes("77,50"), null, { timeout: 8000 });
  await page.context().close();
});

test("fiche : une demande de la file restée sans réponse ne bloque pas la fiche", async () => {
  const { page, demandes } = await ouvrirAvec((l, n, fois) => l === "fr" && n === "001" && fois === 1 ? "jamais" : undefined);
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await titre(page, carte("fr").name);
  assert.equal(demandes.filter(d => d === "fr001").length, 2, "la fiche a lancé sa propre demande");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("fiche : un prix anglais resté sans réponse ne bloque pas la fiche", async () => {
  const { page } = await ouvrirAvec((l, n, fois) => l === "fr" ? { ...carte("fr"), pricing: undefined }
    : fois === 1 ? "jamais" : { ...carte("fr"), pricing: { cardmarket: { avg30: 77.5 } } });
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await page.waitForFunction(() => document.querySelector("#dlg .price-main")?.textContent.includes("77,50"), null, { timeout: 8000 });
  await page.context().close();
});

test("fiche : une relance repliée sur l'anglais ne passe pas devant le français encore en route", async () => {
  const { page, demandes } = await ouvrirAvec((l, n, fois) => n !== "001" ? undefined
    : l === "en" ? { ...carte("fr"), name: "English name" }
    : fois === 1 ? { dans: 4500, json: { ...carte("fr"), name: "Nom français" } } : "panne");
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await page.waitForSelector("#dlg .card-sheet h2", { timeout: 8000 });
  assert.ok(demandes.includes("en001"), "la relance s'est bien repliée sur l'anglais");
  assert.match(await page.textContent("#dlg .card-sheet h2"), /Nom français/);
  await page.context().close();
});

test("fiche : la réponse de secours finit par s'afficher si la demande d'origine est perdue", async () => {
  const { page } = await ouvrirAvec((l, n, fois) => n !== "001" ? undefined
    : l === "en" ? { ...carte("fr"), name: "English name" } : fois === 1 ? "jamais" : "panne");
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await titre(page, "English name");
  await page.context().close();
});

test("fiche : une relance en panne ne passe pas devant le prix anglais encore en route", async () => {
  const { page } = await ouvrirAvec((l, n, fois) => l === "fr" ? { ...carte("fr"), pricing: undefined }
    : n === "001" && fois === 1 ? { dans: 4500, json: { ...carte("fr"), pricing: { cardmarket: { avg30: 77.5 } } } } : "panne");
  await page.click('.card[data-id="sv01-001"] [data-open]');
  await page.waitForSelector("#dlg .price-main", { timeout: 8000 });
  assert.match(await page.textContent("#dlg .price-main"), /77,50/);
  await page.context().close();
});

test("fiche : ni sa propre demande lente, ni une fiche refermée, ne sont redemandées", async () => {
  const { page, demandes } = await ouvrirAvec((l, n, fois) => l === "fr" && n === "001" ? { dans: 4000, json: carte("fr") } : undefined);
  await page.click('.card[data-id="sv01-001"] [data-open]');   // demande de la file, fiche refermée aussitôt
  await page.keyboard.press("Escape");
  await page.waitForTimeout(3400);
  assert.equal(demandes.filter(d => d === "fr001").length, 1, "fiche refermée : pas de relance");
  await page.evaluate(() => { ficheCache.clear(); openCard("sv01-001"); });   // demande de la fiche elle-même
  await titre(page, carte("fr").name);
  assert.equal(demandes.filter(d => d === "fr001").length, 2, "demande de la fiche : lente mais unique");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
