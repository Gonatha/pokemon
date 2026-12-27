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
