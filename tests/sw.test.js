// Tests du service worker (sw.js) — le vrai fichier, exécuté dans un bac à sable avec un faux réseau et un
// faux cache. Lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCOPE = "https://exemple.github.io/pokemon/";
const SOURCE = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");

// Monte le service worker ; `reseau(url)` rend une Response, ou lève une erreur (hors ligne)
function monter() {
  const caches = new Map();   // nom → Map(url → Response)
  const cle = k => (typeof k === "string" ? new URL(k, SCOPE).href : k.url);
  const ouvrir = nom => {
    if (!caches.has(nom)) caches.set(nom, new Map());
    const m = caches.get(nom);
    return {
      async match(k) { const r = m.get(cle(k)); return r ? r.clone() : undefined; },
      async put(k, res) { if (env.plein) throw new Error("QuotaExceededError"); m.set(cle(k), res); },
      async add(k) { m.set(cle(k), new Response("x")); },
      // Comme le vrai : tout ou rien, rejet sur la première réponse qui n'est pas 2xx
      async addAll(reqs) {
        const res = [];
        for (const r of reqs) { const x = await env.reseau(cle(r)); if (!x.ok) throw new TypeError("addAll : " + x.status); res.push([cle(r), x]); }
        for (const [k, x] of res) m.set(k, x);
      },
      async keys() { return [...m.keys()].map(url => ({ url })); },
      async delete(k) { return m.delete(cle(k)); },
    };
  };
  const ecouteurs = {};
  let attente = 0;
  const env = {
    reseau: () => { throw new TypeError("Failed to fetch"); },
    self: { location: { href: SCOPE + "sw.js", origin: new URL(SCOPE).origin },
      addEventListener: (t, f) => { ecouteurs[t] = f; }, skipWaiting() { env.attente = ++attente; }, clients: { claim() {} } },
  };
  const ctx = vm.createContext({
    // Dans le navigateur, une adresse relative se lit depuis celle du service worker ; sous Node, il faut le dire
    self: env.self, URL, Response, console,
    Request: class extends Request { constructor(u, o) { super(typeof u === "string" ? new URL(u, SCOPE).href : u, o); } },
    caches: { open: async n => ouvrir(n), keys: async () => [...caches.keys()], delete: async n => caches.delete(n) },
    fetch: async req => env.reseau(typeof req === "string" ? req : req.url),
  });
  vm.runInContext(SOURCE, ctx);
  // Une requête de la page : navigation (ouverture de l'app) ou script
  env.demander = async (url, mode = "no-cors") => {
    let p = null;
    const fond = [];
    ecouteurs.fetch({ request: { url: new URL(url, SCOPE).href, method: "GET", mode }, respondWith: x => { p = x; }, waitUntil: x => { fond.push(x); } });
    const res = await p;
    await Promise.all(fond);
    return res.type === "error" ? "ERREUR RÉSEAU" : await res.text();
  };
  // Installation / activation d'une version : rend vrai si l'installation a réussi
  env.installer = async () => { let p; ecouteurs.install({ waitUntil: x => { p = x; } }); try { await p; return true; } catch { return false; } };
  env.activer = async () => { let p; ecouteurs.activate({ waitUntil: x => { p = x; } }); await p; };
  env.caches = caches;
  env.ok = corps => () => new Response(corps, { status: 200 });
  env.panne = () => new Response("ERREUR 503", { status: 503 });
  return env;
}

test("sw : une panne du serveur (503) n'efface pas la copie hors ligne de l'app", async () => {
  const sw = monter();
  sw.reseau = sw.ok("APP");
  assert.equal(await sw.demander(SCOPE, "navigate"), "APP");
  assert.equal(await sw.demander(SCOPE + "js/core.js"), "APP");
  // Le serveur tombe en panne : la dernière bonne version, pas la page d'erreur
  sw.reseau = sw.panne;
  assert.equal(await sw.demander(SCOPE, "navigate"), "APP", "avant : « ERREUR 503 »");
  assert.equal(await sw.demander(SCOPE + "js/core.js"), "APP");
  // Puis hors ligne : toujours l'app (avant : la page d'erreur mise en cache)
  sw.reseau = () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await sw.demander(SCOPE, "navigate"), "APP");
  assert.equal(await sw.demander(SCOPE + "js/core.js"), "APP");
});

test("sw : un autre fichier ouvert dans la portée ne devient pas « l'app » hors ligne", async () => {
  const sw = monter();
  sw.reseau = sw.ok("APP");
  await sw.demander(SCOPE + "index.html", "navigate");
  sw.reseau = sw.ok("# README");
  assert.equal(await sw.demander(SCOPE + "README.md", "navigate"), "# README", "servi tel quel en ligne");
  sw.reseau = () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await sw.demander(SCOPE + "#calendrier", "navigate"), "APP", "avant : le README");
});

test("sw : une page introuvable (404) n'est ni mise en cache ni remplacée", async () => {
  const sw = monter();
  sw.reseau = sw.ok("APP");
  await sw.demander(SCOPE, "navigate");
  await sw.demander(SCOPE + "data/pokemon-names.json");
  sw.reseau = () => new Response("introuvable", { status: 404 });
  assert.equal(await sw.demander(SCOPE + "data/pokemon-names.json"), "introuvable", "un 404 est rendu tel quel");
  sw.reseau = () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await sw.demander(SCOPE + "data/pokemon-names.json"), "APP", "la bonne version d'avant reste en cache");
  assert.equal(await sw.demander(SCOPE + "js/inconnu.js"), "ERREUR RÉSEAU");
});

test("sw : une mise à jour installée pendant une panne échoue, et l'ancienne version reste intacte", async () => {
  const sw = monter();
  sw.reseau = sw.ok("ANCIEN");
  assert.equal(await sw.installer(), true);
  await sw.activer();
  const shell = [...sw.caches.keys()].find(n => n.startsWith("shell-"));
  assert.ok(sw.caches.get(shell).size > 10, "coquille complète");
  // Nouvelle version : un seul fichier en panne → installation refusée, rien de nouveau mis en cache
  const neuf = monter();
  neuf.caches.set(shell.replace(/v[\d.]+$/, "v0.0.0"), new Map(sw.caches.get(shell)));   // l'ancienne coquille déjà là
  neuf.reseau = url => url.endsWith("/js/core.js") ? new Response("panne", { status: 503 }) : new Response("NOUVEAU");
  assert.equal(await neuf.installer(), false, "avant : installée quand même, avec une coquille incomplète");
  assert.equal(neuf.attente, undefined, "pas de prise de contrôle");
  assert.equal(neuf.caches.get(shell)?.size || 0, 0, "aucun fichier à moitié installé");
  assert.ok(neuf.caches.get(shell.replace(/v[\d.]+$/, "v0.0.0")).size > 10, "l'ancienne coquille reste");
  // 404 passager : pareil
  neuf.reseau = url => url.endsWith("/icons/favicon-16.png") ? new Response("", { status: 404 }) : new Response("NOUVEAU");
  assert.equal(await neuf.installer(), false);
  // Le réseau revient : installée
  neuf.reseau = () => new Response("NOUVEAU");
  assert.equal(await neuf.installer(), true);
});

test("sw : chaque fichier de la coquille existe, et chaque script local de la page y est listé", () => {
  const liste = vm.runInNewContext(SOURCE.match(/const SHELL_ASSETS = (\[[\s\S]*?\]);/)[1]);
  const racine = path.join(__dirname, "..");
  for (const u of liste) {
    if (u === "./") continue;
    assert.ok(fs.existsSync(path.join(racine, u)), `${u} est listé mais n'existe pas : les mises à jour seraient bloquées`);
  }
  const page = fs.readFileSync(path.join(racine, "index.html"), "utf8");
  const scripts = [...page.matchAll(/<script[^>]+src="(?!https?:)([^"]+)"/g)].map(m => "./" + m[1].replace(/^\.\//, "").replace(/\?.*$/, ""));
  assert.ok(scripts.length >= 5, "scripts trouvés");
  for (const sc of scripts) assert.ok(liste.includes(sc), `${sc} chargé par la page mais absent de la coquille hors ligne`);
});

test("empreintes des cartes : hors de la coquille, dans un cache nommé d'après leur contenu", async () => {
  const k = require("node:crypto").createHash("sha256").update(fs.readFileSync(path.join(__dirname, "..", "data", "card-prints.bin"))).digest("hex").slice(0, 8);
  const sw = monter();
  sw.reseau = sw.ok("empreintes");
  assert.equal(await sw.demander("data/card-prints.bin"), "empreintes");
  assert.ok(sw.caches.get(`prints-${k}`)?.size, "PRINTS (sw.js) ne correspond pas à data/card-prints.bin : relancer scripts/prix-direct/build.py");
  sw.reseau = () => { throw new TypeError("Failed to fetch"); };
  assert.equal(await sw.demander("data/card-prints.bin"), "empreintes", "disponible hors ligne ensuite");
  await sw.activer();
  assert.ok(sw.caches.has(`prints-${k}`), "gardé quand l'app change de version");
});

test("sw : charger les prix d'une extension ne relit pas tout le cache de l'API à chaque carte, et le plafond tient", async () => {
  const sw = monter();
  let listes = 0;
  sw.reseau = sw.ok("{}");
  await sw.demander("https://api.tcgdex.net/v2/fr/cards/x-0");
  const [nom, m] = [...sw.caches].find(([n]) => n.startsWith("api-"));
  const keys = m.keys.bind(m);
  m.keys = () => { listes++; return keys(); };
  for (let i = 1; i <= 600; i++) await sw.demander("https://api.tcgdex.net/v2/fr/cards/x-" + i);
  await new Promise(r => setTimeout(r, 20));
  assert.ok(listes <= 13, `${nom} listé ${listes} fois pour 600 cartes`);
  assert.ok(m.size <= 450, `plafond (400, à 50 près) : ${m.size}`);
});

/* ---------------- Images des cartes ---------------- */
const HORS_LIGNE = () => { throw new TypeError("Failed to fetch"); };
const CARTE = "https://assets.tcgdex.net/fr/hgss/hgss2/58";

test("sw : la version nette déjà rangée remplace la petite, sans réseau (extensions « gardées hors ligne »)", async () => {
  const sw = monter();
  sw.reseau = sw.ok("NETTE");
  await sw.demander(CARTE + "/high.webp");
  sw.reseau = HORS_LIGNE;
  assert.equal(await sw.demander(CARTE + "/low.webp"), "NETTE");
});

test("sw : la petite rangée ne se fait jamais passer pour la grande", async () => {
  const sw = monter();
  sw.reseau = url => new Response(url.endsWith("low.webp") ? "PETITE" : "NETTE");
  assert.equal(await sw.demander(CARTE + "/low.webp"), "PETITE");
  assert.equal(await sw.demander(CARTE + "/high.webp"), "NETTE", "en ligne : la grande est bien téléchargée");
  await sw.demander(CARTE + "9/low.webp");
  sw.reseau = HORS_LIGNE;
  await assert.rejects(sw.demander(CARTE + "9/high.webp"), "hors ligne : échec, la page garde la petite affichée");
  assert.equal(await sw.demander(CARTE + "9/low.webp"), "PETITE");
  await assert.rejects(sw.demander(CARTE + "8/low.webp"), "aucune taille en cache : échec, comme avant");
});

test("sw : le scanner et l'impression (cors) reçoivent la taille demandée", async () => {
  const sw = monter();
  sw.reseau = url => new Response(url.endsWith("low.webp") ? "PETITE" : "NETTE");
  await sw.demander(CARTE + "/high.webp");
  assert.equal(await sw.demander(CARTE + "/low.webp", "cors"), "PETITE");
});

test("sw : une image de secours rangée par une version précédente (Pokémon TCG API) sert encore", async () => {
  const sw = monter();
  sw.reseau = sw.ok("ANCIENNE");
  await sw.demander("https://images.pokemontcg.io/sm35/1_hires.png");
  sw.reseau = HORS_LIGNE;
  assert.equal(await sw.demander("https://images.scrydex.com/pokemon/sm35-1/small"), "ANCIENNE");
  assert.equal(await sw.demander("https://images.scrydex.com/pokemon/sm35-1/medium"), "ANCIENNE");
});

test("sw : mémoire pleine — l'image s'affiche, mais « Garder hors ligne » (cors) échoue au lieu d'annoncer un succès", async () => {
  const sw = monter();
  sw.reseau = sw.ok("IMAGE"); sw.plein = true;
  assert.equal(await sw.demander(CARTE + "/low.webp"), "IMAGE");
  await assert.rejects(sw.demander(CARTE + "/high.webp", "cors"), /Quota/);
});

test("sw : ouvrir beaucoup d'extensions n'évince pas celles gardées hors ligne", async () => {
  const sw = monter();
  sw.reseau = sw.ok("IMAGE");
  const url = (s, n, t) => `https://assets.tcgdex.net/fr/x/${s}/${n}/${t}.webp`;
  // Gardées sur un téléphone (nettes) et sur un ordinateur (petites, déjà affichées avant)
  for (let n = 0; n < 100; n++) {
    await sw.demander(url("tel", n, "high"), "cors");
    await sw.demander(url("ordi", n, "low")); await sw.demander(url("ordi", n, "low"), "cors");
  }
  for (let s = 0; s < 25; s++) for (let n = 0; n < 200; n++) await sw.demander(url("e" + s, n, "low"));
  await new Promise(r => setTimeout(r, 50));
  assert.ok(sw.caches.get("images-petites-v1").size <= 4050, "les petites sont plafonnées");
  sw.reseau = HORS_LIGNE;
  for (let n = 0; n < 100; n++) for (const s of ["tel", "ordi"]) assert.equal(await sw.demander(url(s, n, "low")), "IMAGE", `${s} ${n}`);
  await sw.activer();
  assert.ok(sw.caches.has("images-petites-v1"), "gardées quand l'app change de version");
});
