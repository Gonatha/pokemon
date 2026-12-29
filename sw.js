/* Service worker — Mon Classeur Pokémon
   Rend l'app installable et utilisable hors-ligne.
   Stratégies :
   - Navigation (la page)      -> réseau d'abord, repli sur la page en cache
   - Coquille (icônes, manifest)-> cache d'abord
   - Polices Google            -> cache d'abord (stale-while-revalidate)
   - Images des cartes (assets)-> cache d'abord (immuables), redemandées en CORS pour pouvoir
                                  être mises en cache ; cache au nom fixe, gardé entre les versions
   - API TCGdex                -> cache d'abord + rafraîchissement en arrière-plan (listes, extensions, recherches)
   - Fiches de cartes (prix)   -> copie de moins de 24 h, sinon réseau d'abord (copie si hors ligne, panne ou 3 s
                                  sans réponse) ; copie marquée de sa date (X-Cardfolio-Copie) ; cache au nom fixe
   - Moteur OCR (jsDelivr)     -> cache d'abord (scanner de cartes)
*/
"use strict";

const VERSION = "v1.23.2";
const SHELL  = `shell-${VERSION}`;
const FONTS  = `fonts-${VERSION}`;
// Nom fixe : les images des cartes (immuables) survivent aux mises à jour de l'app
const IMAGES = "images-v2";
const PETITES = "images-petites-v1";   // nom fixe aussi
const API    = `api-${VERSION}`;   // versionné : borne l'âge de ce que sert « cache d'abord » (prix)
// Fiches de cartes (`/cards/{id}`, elles portent le prix) : nom fixe, gardées entre les versions (avant : vidées à
// chaque mise à jour, les fiches vues disparaissaient hors ligne). L'âge est borné autrement : réseau d'abord au-delà
// de 24 h, et la date de la copie suit le prix dans la page.
const FICHES = "fiches-v1";
const OCR    = "ocr-tesseract-5.1.1";   // nom fixe : le moteur (≈ 5 Mo) survit aux mises à jour de l'app
// Empreintes des cartes (« Prix en direct », 1,6 Mo) : pas dans la coquille, prises au premier usage. Le nom suit
// le contenu du fichier (8 premiers caractères de son SHA-256, écrits par scripts/prix-direct/build.py).
const PRINTS = "prints-c8395a52";
const KEEP = new Set([SHELL, FONTS, IMAGES, PETITES, API, FICHES, OCR, PRINTS]);

// Fichiers de base de l'app (chemins relatifs = compatible GitHub Pages / sous-dossier)
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/favicon-16.png",
  "./data/image-fallbacks.json",
  "./data/pokemon-names.json",
  "./config.js",
  "./js/core.js",
  "./js/images.js",
  "./js/cloud.js",
  "./js/trade.js",
  "./js/track.js",
  "./js/admin.js",
  "./js/calendar.js",
  "./js/print.js",
  "./js/binder.js",
  "./js/multiscan.js",
  "./js/live.js",
  "./js/vision.js",
  "./js/direct.js",
];

const MAX_IMAGES = 3000; // plafond (≈ 150 Mo) pour ne pas saturer le stockage
const MAX_PETITES = 4000; // ≈ 80 Mo de petites images
const TRIM_EVERY = 50;   // on ne compte les entrées d'un cache qu'une écriture sur 50 (lister ses clés coûte)
const MAX_API = 400;
const MAX_FICHES = 2000;   // ≈ 3 Ko par fiche : quelques Mo
const JOUR = 864e5, ATTENTE_FICHE = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    // Tout ou rien : si un seul fichier manque (panne du serveur, 404 passager), l'installation échoue et le
    // navigateur GARDE l'ancienne version, intacte, puis réessaiera. Avant, les absences étaient tolérées puis
    // `activate` supprimait l'ancienne coquille : hors ligne cassé jusqu'à la version suivante. Chaque fichier
    // listé doit donc exister (tests/sw.test.js le vérifie).
    await cache.addAll(SHELL_ASSETS.map((u) => new Request(u, { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.map((n) => (KEEP.has(n) ? null : caches.delete(n))));
    await self.clients.claim();
  })());
});

// Permet à la page de forcer l'activation d'une nouvelle version
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

async function trimCache(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

// Lister les clés à CHAQUE écriture occupait le cache pendant le chargement des prix d'une extension (une
// écriture par carte) : même une carte déjà en cache mettait longtemps à s'ouvrir.
const puts = new Map();   // nom du cache → écritures depuis le démarrage
function trimSometimes(cacheName, max) {
  const n = (puts.get(cacheName) || 0) + 1;
  puts.set(cacheName, n);
  if (n % TRIM_EVERY === 1) trimCache(cacheName, max).catch(() => {});
}

// Images des cartes : la page les demande en « no-cors » (balise <img>), ce qui donne une réponse
// opaque, illisible et donc jamais mise en cache. Les serveurs d'images autorisent le CORS : on
// redemande l'image en CORS pour obtenir une vraie réponse, rangée sous son URL.
//
// Une carte existe en plusieurs tailles. La petite est demandée d'abord (js/images.js) : si une plus grande est déjà
// rangée, on la rend tout de suite, plus nette et sans réseau — c'est aussi ce qui garde lisibles les extensions
// « gardées hors ligne », dont seule la version nette est en cache. Jamais l'inverse : le navigateur garderait la petite
// sous l'adresse de la grande, et la carte resterait floue au retour du réseau.
function tailles(url) {   // toutes les adresses de la même image, de la plus grande à la plus petite
  let m = /^(https:\/\/assets\.tcgdex\.net\/.+)\/(?:low|high)\.webp$/.exec(url);
  if (m) return [m[1] + "/high.webp", m[1] + "/low.webp"];
  // Images de secours : les mêmes chez Scrydex et Pokémon TCG API (rangées par les versions précédentes)
  m = /^https:\/\/images\.scrydex\.com\/pokemon\/([^/]+)-([^/-]+)\/(?:small|medium|large)$/.exec(url)
    || /^https:\/\/images\.pokemontcg\.io\/([^/]+)\/([^/]+?)(?:_hires)?\.png$/.exec(url);
  if (!m) return [url];
  const p = `https://images.pokemontcg.io/${m[1]}/${m[2]}`, x = `https://images.scrydex.com/pokemon/${m[1]}-${m[2]}`;
  return [p + "_hires.png", x + "/large", x + "/medium", x + "/small", p + ".png"];
}
// Petites images affichées par la page : rangées à part. Prises d'avance pour toute une extension, elles pousseraient
// sinon hors du cache (plafonné) les images que le collectionneur a choisi de garder hors ligne.
const estPetite = (url) => /\/low\.webp$|\/small$|^https:\/\/images\.pokemontcg\.io\/(?!.*_hires).*\.png$/.test(url);
async function imageFirst(request, event) {
  const url = request.url, toutes = tailles(url);
  // « cors » : scanner, impression, « Garder hors ligne » — la taille demandée est celle qu'il faut
  const affichage = request.mode === "no-cors";
  const cache = await caches.open(IMAGES), petites = await caches.open(PETITES);
  const premiere = async (urls) => {
    for (const u of urls) { const r = (await cache.match(u)) || (estPetite(u) && await petites.match(u)); if (r) return r; }
    return null;
  };
  const hit = affichage ? await premiere(estPetite(url) ? toutes : toutes.slice(0, toutes.indexOf(url) + 1)) : await cache.match(url);
  if (hit) return hit;
  let res = affichage || !estPetite(url) ? null : await petites.match(url);
  if (!res) {
    try {
      res = await fetch(new Request(url, { mode: "cors", credentials: "omit" }));
    } catch {
      return fetch(request);          // CORS refusé ou réseau coupé : comportement d'origine
    }
  }
  if (res && res.ok) {
    const petite = affichage && estPetite(url);
    const ecrit = (petite ? petites : cache).put(url, res.clone())
      .then(() => petite ? trimSometimes(PETITES, MAX_PETITES) : trimSometimes(IMAGES, MAX_IMAGES));
    // Affichage : sans attendre l'écriture. Sinon on l'attend, et son échec (mémoire pleine) remonte :
    // « Garder hors ligne » ne doit pas annoncer une image qui n'est pas rangée.
    if (affichage) event.waitUntil(ecrit.catch(() => {}));
    else await ecrit;
  }
  return res;
}

async function cacheFirst(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res && res.ok) {
    cache.put(request, res.clone());
    if (max) trimSometimes(cacheName, max);
  }
  return res;
}

// Renvoie vite le cache, met à jour en tâche de fond (prix/cartes récents au prochain chargement)
async function staleWhileRevalidate(request, cacheName, max) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request).then((res) => {
    if (res && res.ok) {
      cache.put(request, res.clone());
      if (max) trimSometimes(cacheName, max);
    }
    return res;
  }).catch(() => null);
  return hit || network || fetch(request);
}

// Fiche d'une carte. Avant : servie depuis la copie (stale-while-revalidate) et datée « maintenant » par la page — en
// ligne, le prix de la dernière visite (des semaines plus tôt) passait pour frais et entrait dans l'historique de
// valeur (architecte). Copie de moins de 24 h : servie tout de suite (la fraîcheur que l'app applique déjà aux prix ;
// rouvrir une fiche reste instantané — avocat), sauf demande forcée (« Actualiser les prix » : cache « no-cache »).
// Sinon le réseau ; la copie seulement s'il échoue, répond 5xx / 408 / 429, ou se tait 3 s. Un 404 passe (repli anglais).
const marquer = async (res) => {
  const h = new Headers(res.headers);
  h.set("X-Cardfolio-Copie", String(Date.now()));
  h.set("Access-Control-Expose-Headers", "X-Cardfolio-Copie");
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h });
};
async function ficheFraiche(request, event) {
  const cache = await caches.open(FICHES);
  const hit = await cache.match(request);
  const date = hit ? Number(hit.headers.get("X-Cardfolio-Copie")) || 0 : 0;
  const forcee = request.cache === "no-cache" || request.cache === "reload";
  // Âge positif aussi : une horloge reculée ferait passer une vieille copie pour fraîche (relecteur)
  const age = Date.now() - date;
  if (hit && !forcee && age >= 0 && age < JOUR) return hit;
  const reseau = fetch(request).then(async (res) => {
    // Seulement du JSON : une page d'erreur servie en 200 (incident) ne doit pas casser la fiche 24 h (relecteur)
    if (res && res.ok && /json/i.test(res.headers.get("content-type") || "")) {
      const ecrit = marquer(res.clone()).then(c => cache.put(request, c)).then(() => trimSometimes(FICHES, MAX_FICHES));
      event.waitUntil(ecrit.catch(() => {}));
    }
    return res;
  });
  if (!hit) return reseau;
  // Panne, limite ou refus passager (403 d'un pare-feu) : la copie. Un 404 / 410 passe (carte absente : repli anglais)
  const repli = (res) => (res.status >= 500 || [403, 408, 429].includes(res.status) ? hit : res);
  let minuteur;
  const silence = new Promise((ok) => { minuteur = setTimeout(() => ok(hit), ATTENTE_FICHE); });
  event.waitUntil(reseau.catch(() => {}).then(() => clearTimeout(minuteur)));
  return Promise.race([reseau.then(repli, () => hit), silence]);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Navigation (ouverture de l'app) : réseau d'abord, repli hors-ligne sur la page en cache
  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(SHELL);
        // Seule une VRAIE page de l'app remplace la copie hors ligne. Avant, toute réponse la remplaçait : une
        // panne du serveur (503) ou un autre fichier ouvert (README.md) devenait « l'app » une fois hors ligne.
        const app = new URL("./", self.location.href).pathname;
        if (res.ok && (url.pathname === app || url.pathname === app + "index.html")) cache.put("./index.html", res.clone());
        else if (res.status >= 500) return (await cache.match("./index.html")) || (await cache.match("./")) || res;
        return res;
      } catch {
        const cache = await caches.open(SHELL);
        return (await cache.match("./index.html")) || (await cache.match("./")) || Response.error();
      }
    })());
    return;
  }

  const host = url.hostname;

  // Polices Google
  if (host === "fonts.googleapis.com" || host === "fonts.gstatic.com") {
    event.respondWith(staleWhileRevalidate(req, FONTS, 60));
    return;
  }

  // Images des cartes / logos (immuables) — TCGdex et images de secours Pokémon TCG API
  if (host === "assets.tcgdex.net" || host === "images.pokemontcg.io" || host === "images.scrydex.com") {
    event.respondWith(imageFirst(req, event));
    return;
  }

  // Moteur de lecture de texte du scanner (Tesseract.js, versions figées donc immuables)
  if (host === "cdn.jsdelivr.net") {
    event.respondWith(cacheFirst(req, OCR));
    return;
  }

  // Fiche d'une carte (porte son prix) : voir ficheFraiche
  if (host === "api.tcgdex.net" && /^\/v2\/[a-z-]+\/cards\/[^/]+$/.test(url.pathname)) {
    event.respondWith(ficheFraiche(req, event));
    return;
  }

  // API TCGdex (listes, extensions, recherches) : cache rapide + mise à jour en fond
  if (host === "api.tcgdex.net") {
    event.respondWith(staleWhileRevalidate(req, API, MAX_API));
    return;
  }

  // Empreintes des cartes : gros fichier, figé pour un nom de cache donné — pas retéléchargé à chaque séance
  if (url.origin === self.location.origin && url.pathname.endsWith("/data/card-prints.bin")) {
    event.respondWith(cacheFirst(req, PRINTS).catch(() => Response.error()));
    return;
  }

  // config.js, scripts et données : réseau d'abord (toujours la dernière version, cache si hors-ligne)
  if (url.origin === self.location.origin && (url.pathname.endsWith("config.js") || url.pathname.includes("/data/") || url.pathname.includes("/js/"))) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const c = await caches.open(SHELL);
        // Erreur du serveur : la dernière bonne version plutôt que la page d'erreur (jamais mise en cache)
        if (res.ok) c.put(req, res.clone());
        else if (res.status >= 500) return (await c.match(req)) || res;
        return res;
      } catch {
        const c = await caches.open(SHELL);
        return (await c.match(req)) || Response.error();
      }
    })());
    return;
  }

  // Ressources de l'app (même origine)
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try { return await cacheFirst(req, SHELL); }
      catch { const c = await caches.open(SHELL); return (await c.match(req)) || Response.error(); }
    })());
  }
});
