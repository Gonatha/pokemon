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
      async put(k, res) { m.set(cle(k), res); },
      async add(k) { m.set(cle(k), new Response("x")); },
      async keys() { return [...m.keys()].map(url => ({ url })); },
      async delete(k) { return m.delete(cle(k)); },
    };
  };
  const ecouteurs = {};
  const env = {
    reseau: () => { throw new TypeError("Failed to fetch"); },
    self: { location: { href: SCOPE + "sw.js", origin: new URL(SCOPE).origin },
      addEventListener: (t, f) => { ecouteurs[t] = f; }, skipWaiting() {}, clients: { claim() {} } },
  };
  const ctx = vm.createContext({
    self: env.self, URL, Request, Response, console,
    caches: { open: async n => ouvrir(n), keys: async () => [...caches.keys()], delete: async n => caches.delete(n) },
    fetch: async req => env.reseau(typeof req === "string" ? req : req.url),
  });
  vm.runInContext(SOURCE, ctx);
  // Une requête de la page : navigation (ouverture de l'app) ou script
  env.demander = async (url, mode = "no-cors") => {
    let p = null;
    ecouteurs.fetch({ request: { url: new URL(url, SCOPE).href, method: "GET", mode }, respondWith: x => { p = x; } });
    const res = await p;
    return res.type === "error" ? "ERREUR RÉSEAU" : await res.text();
  };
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
