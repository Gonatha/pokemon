/* Pokéclat — chargement fluide des images de cartes.
 *
 * Avant, un téléphone téléchargeait directement la version HD de chaque vignette (≈ 80 Ko, jusqu'à 800 Ko pour une
 * image de secours) et la case restait vide jusqu'au bout. Maintenant :
 *  1. la petite image (≈ 19 Ko) d'abord, demandée plusieurs écrans avant d'être vue ;
 *  2. la version nette ensuite, seulement pour les cartes à l'écran, quand le défilement se calme ;
 *  3. quand le réseau est libre, les petites images du reste de l'extension.
 * thumbHTML (index.html) écrit la petite image avec data-vig (à suivre) et data-hd (version nette).
 * En mode « économie de données », rien de tout cela : petites images, au fil du défilement.
 */
"use strict";
(function(root, factory){
  const api = factory();
  if(typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioImages = api;
})(typeof self !== "undefined" ? self : this, function(){
  const LARGEUR_PETITE = 245;   // largeur des petites images (TCGdex, Pokémon TCG API, Scrydex)
  const PROCHES_MAX = 8;        // petites images d'approche en même temps (3 tant qu'il en manque à l'écran)
  const HD_MAX = 3;             // versions nettes téléchargées en même temps
  const AVANCE_MAX = 4;         // petites images prises d'avance en même temps
  const CALME = 150;            // ms sans défilement avant de demander du HD…
  const CALME_MAX = 700;        // … mais au plus cette attente si on défile lentement sans s'arrêter

  // La petite image suffit-elle pour une vignette de cette largeur (px CSS) sur cet écran ?
  const besoinHD = (largeur, dpr) => (largeur || 0) * (dpr || 1) > LARGEUR_PETITE;
  // Combien de versions nettes lancer : une seule tant qu'une petite image visible manque (elle passe d'abord,
  // sans qu'une image qui ne répond pas bloque toutes les autres)
  const placesHD = (enCours, petitesAttendues) => Math.max(0, (petitesAttendues ? 1 : HD_MAX) - enCours);
  const placesProches = (enVol, petitesAttendues) => Math.max(0, (petitesAttendues ? 3 : PROCHES_MAX) - enVol);
  // Attente avant de demander du HD : `dernier` = dernier défilement, `debut` = début de ce défilement
  const attenteCalme = (maintenant, dernier, debut) =>
    Math.max(0, Math.min(dernier + CALME, debut + CALME_MAX) - maintenant);
  // Prise d'avance réservée aux petites images légères (celles de images.pokemontcg.io pèsent dix fois plus)
  const avanceUtile = url => /^https:\/\/(assets\.tcgdex\.net\/.+\/low\.webp|images\.scrydex\.com\/.+\/small)$/.test(url || "");
  // Ordre de la prise d'avance : la suite de ce qu'on regarde, puis ce qui est au-dessus
  const ordreAvance = (urls, position) => [...urls.slice(position), ...urls.slice(0, position)];

  // Adresses qui valent celle-ci hors ligne : le service worker (tailles() dans sw.js) rend une plus grande déjà rangée.
  // Les images de secours gardées par les versions précédentes le sont sous l'adresse de Pokémon TCG API.
  function equivalentes(url){
    let m = /^(https:\/\/assets\.tcgdex\.net\/.+)\/low\.webp$/.exec(url || "");
    if(m) return [url, m[1] + "/high.webp"];
    m = /^(https:\/\/images\.scrydex\.com\/pokemon\/([^/]+)-([^/-]+))\/(small|medium)$/.exec(url || "");
    if(!m) return url ? [url] : [];
    return [url, ...(m[4] === "small" ? [m[1] + "/medium"] : []), m[1] + "/large", `https://images.pokemontcg.io/${m[2]}/${m[3]}_hires.png`];
  }

  // Les prix d'une extension (une requête par carte) cèdent le passage aux images à l'écran, une seconde au plus
  // par requête : ils continuent d'arriver même si une image ne répond pas.
  let occupe = () => false;
  async function laisserPasser(max = 1000){
    for(let t = 0; t < max && occupe(); t += 100) await new Promise(ok => setTimeout(ok, 100));
  }

  const nettes = new Set();     // versions nettes déjà reçues : une carte redessinée les reprend sans repasser par le flou

  function demarrer(){
    if(typeof IntersectionObserver !== "function") return;   // chargement « lazy » du navigateur
    const visibles = new Set(), hd = new Map();              // hd : <img> affichée → Image en cours
    const plusTard = new Set();                              // version nette qui n'a pas répondu
    const prises = new Set();                                // petites images déjà prises d'avance (ou essayées)
    const proches = new Set(), enVol = new Set();            // cartes bientôt à l'écran : à demander, demandées
    let avance = 0, minuterie = 0, dernier = 0, debut = 0;

    const proche = new IntersectionObserver(es => {
      for(const e of es) if(e.isIntersecting) proches.add(e.target); else proches.delete(e.target);
      preparer();
    }, {rootMargin:"150% 0px 350% 0px"});
    const vue = new IntersectionObserver(es => {
      for(const e of es){
        if(e.isIntersecting) visibles.add(e.target);
        else {
          visibles.delete(e.target); plusTard.delete(e.target);
          // Sortie de l'écran : le réseau va aux cartes qu'on regarde
          const t = hd.get(e.target);
          if(t){ hd.delete(e.target); t.src = ""; }
          if(!e.target.isConnected){ vue.unobserve(e.target); proche.unobserve(e.target); }
        }
      }
      planifier();
    }, {rootMargin:"15% 0px"});

    const manquantes = () => { let n = 0; for(const i of visibles) if(i.isConnected && !i.complete) n++; return n; };
    occupe = () => !document.hidden && navigator.onLine !== false && (hd.size > 0 || manquantes() > 0);
    // Les petites images des écrans suivants, la plus proche d'abord, sans attendre la fin du défilement
    function preparer(){
      for(const i of enVol) if(i.complete || !i.isConnected) enVol.delete(i);
      let n = placesProches(enVol.size, manquantes());
      if(!n || !proches.size) return;
      const milieu = innerHeight / 2;
      const file = [...proches].map(i => [Math.abs(i.getBoundingClientRect().top - milieu), i]).sort((a, b) => a[0] - b[0]);
      for(const [, i] of file){
        proches.delete(i); proche.unobserve(i);
        if(!i.isConnected || i.loading !== "lazy") continue;
        i.loading = "eager";
        if(!i.complete){ enVol.add(i); if(!--n) break; }
      }
    }

    function planifier(){
      if(minuterie) return;
      minuterie = setTimeout(() => {
        minuterie = 0;
        if(attenteCalme(performance.now(), dernier, debut) > 0) planifier(); else pomper();
      }, Math.max(16, attenteCalme(performance.now(), dernier, debut)));
    }

    function nette(img){
      const url = img.dataset.hd, t = new Image();
      hd.set(img, t);
      t.decoding = "async"; t.src = url;
      t.decode().then(() => {
        nettes.add(url);
        // Déjà décodée : l'échange se fait sans éclair. (imgFail a pu changer la carte d'image entre-temps.)
        if(hd.get(img) === t && img.isConnected && img.dataset.hd === url){
          delete img.dataset.hd; img.decoding = "sync"; img.src = url;
        }
      }).catch(() => {
        // Version nette absente ou réseau coupé : la petite image reste, sans insister. Nouvel essai au retour du
        // réseau ou de la carte à l'écran (comme pour celle abandonnée parce qu'elle en est sortie).
        if(hd.get(img) === t && img.dataset.hd === url) plusTard.add(img);
      }).finally(() => { if(hd.get(img) === t) hd.delete(img); planifier(); });
    }

    function pomper(){
      if(document.hidden) return;
      const attendues = manquantes(), candidates = [];
      for(const img of visibles){
        if(!img.isConnected){ visibles.delete(img); continue; }
        if(img.complete && img.dataset.hd && !hd.has(img) && !plusTard.has(img) && img.naturalWidth){
          // Le service worker a déjà rendu la version nette, ou la petite suffit pour cette vignette
          if(img.naturalWidth > LARGEUR_PETITE * 1.2 || !besoinHD(img.clientWidth, devicePixelRatio)) delete img.dataset.hd;
          else candidates.push(img);
        }
      }
      for(const img of candidates.slice(0, placesHD(hd.size, attendues))) nette(img);
      if(!attendues && !hd.size && !candidates.length && !enVol.size) prendreAvance();
    }

    // Le reste de l'extension, par de simples Image() : un échec (tunnel, réseau coupé) ne touche pas à la grille
    function prendreAvance(){
      if(navigator.onLine === false || avance >= AVANCE_MAX) return;
      const imgs = [...document.querySelectorAll("#grid img[data-vig]")];
      const urls = ordreAvance(imgs, imgs.findIndex(i => visibles.has(i)) + 1)
        .filter(i => i.loading === "lazy" && !prises.has(i.src) && avanceUtile(i.src)).map(i => i.src);
      for(const url of urls.slice(0, AVANCE_MAX - avance)){
        prises.add(url); avance++;
        const t = new Image();
        t.fetchPriority = "low";
        t.onload = t.onerror = () => { avance--; planifier(); };
        t.src = url;
      }
    }

    const suivre = racine => {
      if(racine.nodeType !== 1) return;
      const imgs = racine.matches("img[data-vig]") ? [racine] : racine.querySelectorAll("img[data-vig]");
      for(const img of imgs){ proche.observe(img); vue.observe(img); }
    };
    new MutationObserver(ms => { for(const m of ms) m.addedNodes.forEach(suivre); }).observe(document.body, {childList:true, subtree:true});
    suivre(document.body);
    // « load » et « error » ne remontent pas : on les écoute en capture
    for(const t of ["load", "error"]) document.addEventListener(t, e => { if(e.target.dataset?.vig != null){ preparer(); planifier(); } }, true);
    addEventListener("scroll", () => {
      const n = performance.now();
      if(n - dernier > CALME) debut = n;
      dernier = n;
    }, {passive:true, capture:true});
    document.addEventListener("visibilitychange", planifier);
    addEventListener("online", () => { plusTard.clear(); planifier(); });
  }

  return {besoinHD, placesHD, placesProches, attenteCalme, avanceUtile, ordreAvance, equivalentes, nettes, laisserPasser, demarrer};
});
