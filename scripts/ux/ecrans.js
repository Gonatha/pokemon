// Harnais UX : la liste des écrans de l'app, ouverts avec une collection de démonstration réaliste.
// Partagé par les captures (scripts/ux/captures.js) et par le garde-fou chiffré (tests/ux/ux.test.js).
//  mode "fige" : faux catalogue, images dessinées ici, aucun réseau → mesures reproductibles
//  mode "reel" : vrai catalogue TCGdex, vraies images et polices, gardés dans scripts/.cache → captures à regarder
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { openApp } = require("../../tests/e2e/helpers");
const { FakeServer } = require("../../tests/e2e/fake-server");

const RACINE = path.resolve(__dirname, "../..");
const CACHE = path.join(RACINE, "scripts/.cache/ux");
const MAINTENANT = new Date("2026-12-21T10:00:00Z");

/* ---------- Faux catalogue ---------- */
const SERIES = [
  ["sv", "Écarlate et Violet", [["sv01", "Écarlate et Violet", 48, "2023-03-31"], ["sv02", "Évolutions à Paldea", 40, "2023-06-09"],
    ["sv03", "Flammes Obsidiennes", 36, "2023-08-11"], ["sv03.5", "151", 60, "2023-09-22"], ["sv04", "Faille Paradoxe", 30, "2023-11-03"]]],
  ["swsh", "Épée et Bouclier", [["swsh1", "Épée et Bouclier", 30, "2020-02-07"], ["swsh7", "Évolution Céleste", 45, "2021-08-27"]]],
  ["base", "De base", [["base1", "Set de Base", 40, "1999-01-09"]]],
];
const NOMS = ["Bulbizarre", "Herbizarre", "Florizarre ex", "Salamèche", "Reptincel", "Dracaufeu ex", "Carapuce", "Carabaffe", "Tortank ex",
  "Chenipan", "Chrysacier", "Papilusion", "Aspicot", "Coconfort", "Dardargnan", "Roucool", "Roucoups", "Roucarnage", "Rattata", "Rattatac",
  "Énergie de Combat de Base", "Bracelet de Bravoure du Professeur"];
const SETS = {};
for(const [sid, snom, sets] of SERIES) for(const [id, nom, n, date] of sets)
  SETS[id] = { id, nom, n, date, serie: { id: sid, name: snom } };
// Comme dans le vrai catalogue : numéros sur 3 chiffres depuis « Écarlate et Violet » seulement
const num = (s, i) => s.serie.id === "sv" ? String(i + 1).padStart(3, "0") : String(i + 1);
const cartes = s => Array.from({ length: s.n }, (_, i) => ({ id: `${s.id}-${num(s, i)}`, localId: num(s, i), name: NOMS[i % NOMS.length],
  image: `https://assets.tcgdex.net/fr/${s.serie.id}/${s.id}/${num(s, i)}` }));
const compte = s => ({ total: s.n, official: s.n });
const prix = id => Math.round((1 + parseInt(crypto.createHash("md5").update(id).digest("hex").slice(0, 4), 16) % 4000) / 7) / 10;
function catalogue(url){
  const p = decodeURIComponent(new URL(url).pathname).replace(/^\/v2\/(fr|en)/, "");
  if(p === "/series") return SERIES.map(([id, name]) => ({ id, name })).reverse();
  let m = /^\/series\/(.+)$/.exec(p);
  if(m){
    const s = SERIES.find(x => x[0] === m[1]);
    return s && { id: s[0], name: s[1], sets: s[2].map(([id, name]) => ({ id, name, cardCount: compte(SETS[id]) })) };
  }
  m = /^\/sets\/(.+)$/.exec(p);
  if(m){ const s = SETS[m[1]]; return s && { id: s.id, name: s.nom, releaseDate: s.date, serie: s.serie, cardCount: compte(s), cards: cartes(s) }; }
  m = /^\/cards\/(.+)$/.exec(p);
  if(m){
    const s = SETS[m[1].slice(0, m[1].lastIndexOf("-"))], c = s && cartes(s).find(x => x.id === m[1]), v = c && prix(c.id);
    return c && { ...c, rarity: "Rare", category: "Pokémon", dexId: [6], illustrator: "Mitsuhiro Arita", set: { id: s.id, name: s.nom },
      pricing: { cardmarket: { updated: "2026-12-20", idProduct: 1, avg30: v, avg7: v, avg: v, trend: v * 1.1, low: v / 2 } } };
  }
  if(p === "/illustrators") return ["Mitsuhiro Arita"];
  if(p === "/cards") return Object.values(SETS).flatMap(cartes).filter(c => c.name.startsWith("Dracaufeu"));
  return null;
}
function carteSVG(url){
  const h = parseInt(crypto.createHash("md5").update(url).digest("hex").slice(0, 3), 16) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="245" height="337"><rect width="245" height="337" rx="12" fill="hsl(${h} 45% 45%)"/>
    <rect x="14" y="36" width="217" height="140" rx="4" fill="hsl(${h} 60% 78%)"/><rect x="14" y="196" width="217" height="110" rx="4" fill="hsl(${h} 25% 88%)"/></svg>`;
}

/* ---------- Vrai catalogue, avec cache sur disque (curl suit le proxy de la machine) ---------- */
function reel(url){
  const f = path.join(CACHE, crypto.createHash("sha1").update(url).digest("hex"));
  if(fs.existsSync(f + ".json")) return Promise.resolve({ ...JSON.parse(fs.readFileSync(f + ".json")), body: fs.readFileSync(f) });
  fs.mkdirSync(CACHE, { recursive: true });
  return new Promise(ok => execFile("curl", ["-sSL", "-m", "25", "-A", "Mozilla/5.0 Chrome/140", "-w", "%{http_code} %{content_type}", "-o", f, "--", url], (err, out) => {
    const [code, ...type] = String(out).split(" ");
    if(err || !fs.existsSync(f)) return ok(null);
    const meta = { status: +code, contentType: type.join(" ") };
    if(+code < 500) fs.writeFileSync(f + ".json", JSON.stringify(meta));
    ok({ ...meta, body: fs.readFileSync(f) });
  }));
}
const EXTERNE = /^https:\/\/(api|assets)\.tcgdex\.net|^https:\/\/fonts\.(googleapis|gstatic)\.com|^https:\/\/images\.(pokemontcg|scrydex)/;
const cors = { "access-control-allow-origin": "*" };
const router = mode => async ctx => {
  await ctx.route(EXTERNE, async route => {
    const url = route.request().url();
    if(mode === "reel"){
      const r = await reel(url);
      return r ? route.fulfill({ ...r, headers: cors }) : route.abort();
    }
    if(url.startsWith("https://api.")){
      const d = catalogue(url);
      return route.fulfill({ status: d ? 200 : 404, headers: cors, contentType: "application/json", body: JSON.stringify(d || {}) });
    }
    if(/assets\.tcgdex\.net\/fr\/.*\/\d+\/(low|high)/.test(url)) return route.fulfill({ status: 200, headers: cors, contentType: "image/svg+xml", body: carteSVG(url) });
    return route.abort();
  });
};

/* ---------- Collection de démonstration ---------- */
function collection(){
  const owned = {}, ownedMeta = {}, items = {};
  const prendre = (sid, garde) => cartes(SETS[sid]).forEach((c, i) => {
    if(!garde(i)) return;
    owned[c.id] = true;
    ownedMeta[c.id] = { setId: sid, set: SETS[sid].nom, name: c.name, n: c.localId, img: c.image };
    if(i % 7 === 0) items[c.id] = { q: 3, c: "NM", t: 1 };
  });
  prendre("sv03.5", i => i % 5 !== 3);
  prendre("sv01", i => i % 3 === 0);
  prendre("swsh7", i => i % 9 === 0);
  const slots = Array(36).fill(null);
  cartes(SETS["sv03.5"]).slice(0, 14).forEach((c, i) => { slots[i] = c.id; });
  return { "pk.owned": owned, "pk.ownedMeta": ownedMeta, "pk.items": items,
    "pk.binders": { b1: { id: "b1", name: "Mon 151", cols: 3, rows: 3, sheets: 2, duplex: true, created: 1, updated: 2, slots } } };
}

/* ---------- Écrans ---------- */
// aller(page) finit quand l'écran est prêt ; contenu = premier élément utile (mesure « hauteur avant le contenu »)
const pret = sel => page => page.locator(sel).first().waitFor();
// Accueil : la valeur se calcule toute seule après un instant, et le bouton « Calculer » disparaît alors
const accueil = async page => {
  await page.locator(".album").first().waitFor();
  await page.waitForFunction(() => document.querySelector("#gCalc").hidden, null, { timeout: 12000 });
};
const MOI = "aaaaaaaa-0000-0000-0000-000000000001";
const ECRANS = [
  { id: "accueil-vide", nom: "Premier lancement", vide: true, contenu: ".start-actions .btn", aller: pret(".start") },
  { id: "accueil", nom: "Ma collection", contenu: ".album", aller: accueil },
  { id: "recherche", nom: "Accueil : recherche « dracaufeu »", aller: async page => {
    await accueil(page); await page.locator("#homeQ").click(); await page.locator("#homeQ").fill("dracaufeu");
    // Pas de carte dans la recherche d'une version antérieure : les pastilles suffisent
    await page.locator("#homeCards [data-carte], #homePoke a").first().waitFor(); await page.waitForTimeout(1500); } },
  { id: "extension", nom: "Une extension", hash: "set-sv03.5", contenu: ".grid .card", aller: pret(".grid .card") },
  { id: "fiche", nom: "Fiche d'une carte", hash: "set-sv03.5", aller: async page => {
    await page.locator('[data-open="sv03.5-006"], [data-open="sv03.5-001"]').first().click(); await page.locator("#dlg .price-main").waitFor(); } },
  { id: "classeurs", nom: "Mes classeurs", hash: "classeurs", aller: pret(".bl-head") },
  { id: "classeur", nom: "Un classeur ouvert", hash: "classeur-b1", contenu: ".bd-pocket", aller: pret(".bd-pocket") },
  { id: "doubles", nom: "Échanges : mes doubles", hash: "echanges", aller: pret(".tabs") },
  { id: "manque", nom: "Échanges : ce qu'il me manque", hash: "echanges/manque", aller: pret("button.star") },
  { id: "explorer", nom: "Explorer", hash: "explorer", aller: pret("#exPoke") },
  { id: "calendrier", nom: "Calendrier des sorties", hash: "calendrier", aller: pret(".cal") },
  { id: "menu", nom: "Menu « Plus »", aller: async page => { await accueil(page); await page.locator("#moreBtn").click(); await page.locator("#settings").waitFor(); } },
  { id: "scanner", nom: "Scanner (sans caméra)", aller: async page => {
    await accueil(page);
    await page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotFoundError" })); });
    await page.locator("#scanBtn").click(); await page.locator("#scanQ").waitFor(); } },
  { id: "connexion", nom: "Se connecter", visiteur: true, aller: async page => { await page.locator("#accountBtn").click(); await page.locator("#dlg .authform").first().waitFor(); } },
];
const VUES = {
  mobile: { nom: "Téléphone (390 px)", width: 390, height: 844, mobile: true },
  petit: { nom: "Petit téléphone (360 px)", width: 360, height: 640, mobile: true },
  ordinateur: { nom: "Ordinateur (1280 px)", width: 1280, height: 800 },
};

async function ouvrir(browser, url, ecran, vue, { mode = "fige", theme = "light" } = {}){
  let fake;
  if(ecran.visiteur){ fake = new FakeServer(); fake.addUser(MOI, "a@x.test"); }
  const page = await openApp(browser, "about:blank", { fake, storage: ecran.vide ? {} : collection(), prepare: router(mode) });
  await page.clock.setFixedTime(MAINTENANT);
  await page.setViewportSize({ width: vue.width, height: vue.height });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.goto(url + (ecran.hash ? "#" + ecran.hash : ""));
  await ecran.aller(page);
  await stable(page);
  return page;
}
// L'écran est stable quand le HTML ne change plus (prix, images et polices arrivés)
async function stable(page, calme = 500, max = 15000){
  await page.evaluate(() => document.fonts.ready);
  let avant = "", depuis = Date.now(); const debut = Date.now();
  while(Date.now() - debut < max){
    const h = await page.evaluate(() => document.body.innerHTML.length + ":" + document.documentElement.scrollHeight + ":"
      + [...document.images].filter(i => !i.complete && i.loading !== "lazy").length);
    if(h !== avant){ avant = h; depuis = Date.now(); }
    else if(Date.now() - depuis > calme) break;
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getComputedTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
}

// Sert un dossier (le dépôt, ou une version antérieure extraite par git)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json", ".png": "image/png", ".css": "text/css", ".webmanifest": "application/manifest+json" };
function servir(dossier){
  return new Promise(ok => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if(p.endsWith("/")) p += "index.html";
      const f = path.join(dossier, p);
      if(!f.startsWith(dossier + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() }));
  });
}
module.exports = { ECRANS, VUES, RACINE, ouvrir, servir };
