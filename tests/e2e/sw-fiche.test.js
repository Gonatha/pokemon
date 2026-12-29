// Le VRAI service worker dans Chromium : fiches de cartes (prix) hors ligne, repli anglais, 404, demande forcée.
// Playwright (Chromium) voit les requêtes du service worker par context.route, mais setOffline ne coupe pas une
// requête routée : la route simule elle-même la coupure (`etat.coupe`). Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup } = require("./helpers");
const { tcgdex } = require("./fixtures");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// absentes : posées AVANT la page (la file des prix demande toutes les cartes dès l'ouverture de l'extension)
async function ouvrir(absentes = []){
  const context = await env.browser.newContext({ serviceWorkers: "allow", locale: "fr-FR", viewport: { width: 390, height: 844 } });
  // absentes : chemins qui répondent 404 ; panne : chemins qui répondent 503 ; hits : requêtes venues du service worker
  const etat = { coupe: false, absentes: new Set(absentes), panne: new Set(), hits: [] };
  await context.route("https://api.tcgdex.net/**", route => {
    const url = route.request().url(), chemin = new URL(url).pathname;
    if(route.request().serviceWorker()) etat.hits.push(chemin);
    if(etat.coupe) return route.abort("internetdisconnected");
    const body = etat.absentes.has(chemin) ? null : tcgdex(url);
    const status = etat.panne.has(chemin) ? 503 : body ? 200 : 404;
    return route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(status === 200 ? body : {}) });
  });
  await context.route(/^https:\/\/(?!api\.tcgdex\.net)/, route => route.abort());
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(env.url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.goto(env.url + "#set-sv01");
  await page.locator('[data-open="sv01-001"]').first().waitFor();
  return { context, page, etat, errors };
}
const fiche = async (page, id) => {
  await page.locator(`[data-open="${id}"]`).first().click();
  await page.locator("#dlg .price-main").waitFor();
};
const enCache = (page, chemin) => page.evaluate(async c => {
  const r = await (await caches.open("fiches-v1")).match("https://api.tcgdex.net" + c);
  return r ? Number(r.headers.get("X-Cardfolio-Copie")) : null;
}, chemin);
// Pas waitForFunction : un prédicat asynchrone n'y est pas attendu jusqu'à devenir vrai
const attendreCopie = async (page, chemin) => {
  for(let i = 0; i < 100; i++){ if(await enCache(page, chemin) > 0) return; await page.waitForTimeout(50); }
  assert.fail("copie jamais écrite : " + chemin);
};
const vieillir = (page, chemin, date) => page.evaluate(async ([c, d]) => {
  const cache = await caches.open("fiches-v1"), url = "https://api.tcgdex.net" + c, r = await cache.match(url);
  const h = new Headers(r.headers); h.set("X-Cardfolio-Copie", String(d));
  await cache.put(url, new Response(await r.blob(), { status: r.status, headers: h }));
}, [chemin, date]);
const demander = (page, chemin, init) => page.evaluate(async ([c, i]) => {
  try{ const r = await fetch("https://api.tcgdex.net" + c, i || {}); return { status: r.status, copie: Number(r.headers.get("X-Cardfolio-Copie")) || 0 }; }
  catch(e){ return { erreur: true }; }
}, [chemin, init]);
const oublierPrix = (page, id) => page.evaluate(i => { delete prices[i]; LS.set("pk.prices", prices); }, id);
const prix = (page, id) => page.evaluate(i => ({ p: prices[i], frais: !!priceFresh(i) }), id);
const couper = async (s) => { s.etat.coupe = true; await s.context.setOffline(true); await s.page.reload(); };
const DATE = () => Date.now() - 3 * 864e5;

for(const [titre, id, langue] of [["carte française", "sv01-001", "fr"], ["carte anglaise (repli /en/)", "sv01-002", "en"]]){
  test(`service worker réel, hors ligne : ${titre}, la fiche s'ouvre et son prix garde la date de la copie`, async () => {
    const s = await ouvrir(langue === "en" ? [`/v2/fr/cards/${id}`] : []), { page, etat } = s, chemin = `/v2/${langue}/cards/${id}`, date = DATE();
    await fiche(page, id);
    assert.ok(etat.hits.includes(chemin), "la fiche est passée par le service worker");
    await attendreCopie(page, chemin);
    if(langue === "en") assert.equal(await enCache(page, `/v2/fr/cards/${id}`), null, "un 404 n'est pas gardé");
    await vieillir(page, chemin, date);
    await oublierPrix(page, id);
    await couper(s);
    await fiche(page, id);
    await page.waitForFunction(i => !!prices[i], id);
    const { p, frais } = await prix(page, id);
    assert.equal(p.t, date, `prix daté de la copie : ${new Date(p.t).toISOString()}`);
    assert.equal(frais, false);
    assert.equal(p.cm.avg30, id === "sv01-001" ? 5 : 2);
    assert.match(await page.locator("#dlg .price-main b").textContent(), id === "sv01-001" ? /^5,00/ : /^2,00/);
    assert.deepEqual(s.errors, []);
    await s.context.close();
  });
}

// context.route coupe le cache HTTP : le service worker voit alors CHAQUE demande en « reload » (donc forcée) et la voie
// « copie récente » n'est jamais prise. Ici aucune route : les noms externes sont introuvables, et le réseau est joué
// en remplaçant `fetch` DANS le service worker.
test("service worker réel, sans route : copie récente sans réseau, « no-cache » y va ; repli sur 503, coupure et silence ; 404 passe", async () => {
  const e2 = await setup({ args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"] });
  const context = await e2.browser.newContext({ serviceWorkers: "allow", locale: "fr-FR" });
  try{
    const page = await context.newPage();
    await page.goto(e2.url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const worker = context.serviceWorkers()[0], chemin = "/v2/fr/cards/sv01-001";
    await worker.evaluate(body => {
      self.__reseau = { mode: 200, vus: [] };
      self.fetch = req => {
        self.__reseau.vus.push(req.cache);
        const m = self.__reseau.mode;
        if(m === "coupe") return Promise.reject(new TypeError("coupé"));
        if(m === "silence") return new Promise(() => {});
        return Promise.resolve(new Response(body, { status: m, headers: { "content-type": "application/json" } }));
      };
    }, JSON.stringify(tcgdex("https://api.tcgdex.net" + chemin)));
    const mode = m => worker.evaluate(v => { self.__reseau.mode = v; }, m);
    const vus = () => worker.evaluate(() => self.__reseau.vus);
    assert.deepEqual(await demander(page, chemin), { status: 200, copie: 0 });
    await attendreCopie(page, chemin);
    assert.ok((await demander(page, chemin)).copie > 0, "copie récente marquée, date lisible par la page");
    assert.deepEqual(await vus(), ["default"], "sans réseau");
    assert.deepEqual(await demander(page, chemin, { cache: "no-cache" }), { status: 200, copie: 0 });
    assert.deepEqual(await vus(), ["default", "no-cache"], "demande forcée : réseau");
    await page.waitForTimeout(300);   // fin de l'écriture de la demande forcée
    const date = DATE();
    await vieillir(page, chemin, date);
    for(const m of [503, 429, 408, "coupe"]){
      await mode(m);
      assert.deepEqual(await demander(page, chemin), { status: 200, copie: date }, m + " : la copie, avec sa date");
    }
    await mode("silence");
    const t0 = Date.now();
    assert.deepEqual(await demander(page, chemin), { status: 200, copie: date });
    assert.ok(Date.now() - t0 >= 2900, "après 3 s d'attente du réseau");
    await mode(404);
    assert.deepEqual(await demander(page, chemin), { status: 404, copie: 0 }, "404 : il passe");
  } finally { await context.close(); await e2.close(); }
});
