/* Cardfolio — échanges entre utilisateurs.
 *
 *  #echanges                 Mes doubles (liste existante de index.html)
 *  #echanges/manque          Ce qu'il me manque dans les extensions commencées
 *  #echanges/partenaires     Amis et partenaires possibles
 *  #echanges/propositions    Propositions reçues / envoyées et leur suivi
 *  #p/<id>                   Ce qu'un partenaire et moi pouvons échanger
 *  #u/<jeton>                Page partagée par lien (lisible sans compte)
 *
 * Chargé après index.html et js/cloud.js ; utilise leurs variables globales.
 */
"use strict";
(function initTrade(){
  const C = window.CardfolioCore;
  const Cloud = window.Cloud || { enabled: false, ready: true, on(){} };
  const Trade = window.Trade = { tab: "doubles", route, render, tabsHTML, myWants, publishNow, majManque, majPartenaire };
  const TABS = [["doubles", "Mes doubles", "echanges"], ["manque", "Ce qu'il me manque", "echanges/manque"],
                ["partenaires", "Partenaires", "echanges/partenaires"], ["propositions", "Propositions", "echanges/propositions"]];
  let renderSeq = 0;               // ignore les rendus asynchrones devenus obsolètes
  const me = () => Cloud.user?.id;
  const collection = () => ({ owned, items, custom, ownedMeta, prefs: { wantPrefs } });

  /* ================= Navigation ================= */
  function route(h){
    if(h === "echanges"){ Trade.tab = "doubles"; return false; }   // géré par renderTrades() de index.html
    const m = /^echanges\/(manque|partenaires|propositions)$/.exec(h);
    if(m){ Trade.tab = m[1]; render(); return true; }
    if(h.startsWith("u/")){ renderShared(h.slice(2)); return true; }
    if(h.startsWith("p/")){ renderPartner(h.slice(2)); return true; }
    return false;
  }
  // Un rendu d'échange est obsolète si une autre page a été ouverte OU si l'adresse a changé depuis son début :
  // avant, seul begin() avançait le compteur, et une réponse tardive (partenaires, page d'un ami, lien partagé)
  // remplaçait l'accueil, une extension ou les classeurs ouverts entre-temps (architecte). Comparer l'adresse ne
  // dépend pas de l'ordre des écouteurs « hashchange » (variable selon les navigateurs — relecteur).
  let renderHash = "";
  const perime = seq => seq !== renderSeq || location.hash !== renderHash;
  function begin({ garderPosition = false } = {}){
    view = "trades"; current = null;
    renderSide();
    if(!garderPosition) window.scrollTo({ top: 0 });
    renderHash = location.hash;
    return ++renderSeq;
  }
  function render(){
    if(Trade.tab === "doubles"){ renderTrades(); return; }
    if(Trade.tab === "manque") renderWantsTab();
    else if(Trade.tab === "partenaires") renderPartners();
    else if(Trade.tab === "propositions") renderProposals();
  }
  function tabsHTML(){
    const tabs = Cloud.enabled ? TABS : TABS.slice(0, 2);
    const inbox = inboxCount();
    const doubles = Object.keys(owned).reduce((a, id) => a + tradeN(id), 0);
    return `<nav class="tabs" aria-label="Échanges">${tabs.map(([k, label, href]) =>
      `<a href="#${href}"${Trade.tab === k ? ` aria-current="page"` : ""} data-tab="${k}">${label}${k === "doubles" ? ` <span class="note">(${doubles})</span>` : ""}${k === "propositions" && inbox ? `<span class="inbox">${inbox}</span>` : ""}</a>`).join("")}</nav>`;
  }
  // Un clic sur l'onglet actif « Mes doubles » doit aussi revenir à la liste
  $("#main").addEventListener("click", e => {
    const a = e.target.closest(".tabs a[data-tab]");
    if(a && a.dataset.tab === "doubles"){ Trade.tab = "doubles"; if(location.hash === "#echanges"){ e.preventDefault(); renderTrades(); } }
  });
  const main = () => $("#main");
  const loader = text => `<div class="loader"><span class="spin"></span>${esc(text)}</div>`;

  /* ================= Cartes ================= */
  // N'accepte que les images de TCGdex (les listes des autres utilisateurs ne doivent pas charger n'importe quoi)
  const safeImg = C.imageSure;   // une seule règle : affichage, publication et échange appliqué (js/core.js)
  function cardTile(c, opts = {}){
    const name = c.name || c.card_id;
    const extra = opts.flag ? `<span class="flag">${esc(opts.flag)}</span>` : "";
    return `<article class="card${opts.owned ? " owned" : ""}${opts.hl ? " hl" : ""}" data-id="${esc(c.card_id)}">
      <button type="button" class="pic" data-open="${esc(c.card_id)}" aria-label="Voir ${esc(name)}">${placeholderHTML(name, c.num)}${thumbHTML(c.card_id, safeImg(c.img), name)}<span class="glare"></span><span class="sheen"></span>${extra}${c.qty > 1 ? `<span class="tags"><span class="tag trade">⇄ ${c.qty}</span></span>` : ""}</button>
      <div class="cinfo"><span class="cname" title="${esc(name)}">${esc(name)}</span><span class="cnum">n° ${esc(c.num || "")}</span></div>
      <div class="crow"><span class="cond note" title="${esc(c.set_name || "")}">${esc(c.set_name || "")}</span>${opts.right || (c.cond && CONDS_SHORT[c.cond] ? condTag(c.cond) : "")}</div>
    </article>`;
  }
  const grid = (list, opts, liste) => list.length ? `<div class="grid"${liste ? ` data-liste="${liste}"` : ""}>${list.map(c => cardTile(c, typeof opts === "function" ? opts(c) : opts)).join("")}</div>` : "";

  /* ================= Ce qu'il me manque ================= */
  const setMem = new Map();        // `${lang}:${setId}` → {name, cards, incomplet, t}
  const INCOMPLET_MS = 120000;
  async function loadSets(sids, onProgress){
    let i = 0, done = 0; const failed = [];
    // Une extension incomplète (réseau lent) est gardée 2 min, puis redemandée : pas à chaque geste
    // (filtre, exclure…), qui redessine l'onglet — sinon chaque toucher réattendrait le réseau.
    const frais = v => v && (!v.incomplet || Date.now() - v.t < INCOMPLET_MS);
    const todo = sids.filter(s => !frais(setMem.get(lang + ":" + s)));
    const worker = async () => {
      while(i < todo.length){
        const sid = todo[i++];
        try{ const s = await fetchSet(sid);
          setMem.set(lang + ":" + sid, { name: s.name, cards: s.cards.map(c => ({ id: c.id, name: c.name, localId: c.localId, image: c.image || null })),
            incomplet: !!s.incomplet, t: Date.now() }); }
        catch(e){ failed.push(sid); }
        onProgress && onProgress(++done, todo.length);
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    const out = {};
    sids.forEach(s => { const v = setMem.get(lang + ":" + s); if(v) out[s] = v; });
    return { setCards: out, failed };
  }
  // Cartes manquantes des extensions commencées (hors extensions exclues)
  async function myWants(onProgress){
    const { setCards } = await loadSets(C.startedSets(collection(), []), onProgress);
    return C.computeWants(collection(), setCards, wantPrefs);
  }
  const savePrefs = patch => { wantPrefs = { ...wantPrefs, ...patch }; LS.set("pk.wantPrefs", wantPrefs); };

  let onlyPrio = false;            // « Mes priorités » : n'afficher que les cartes marquées ☆
  // Prix des prioritaires en cours de chargement : id → promesse de la file qui le charge. Une vue
  // redessinée attend ces promesses au lieu de redemander (pas de doublon) ou d'abandonner (relecteur, PR #70)
  const enCharge = new Map();
  // État de « Ce qu'il me manque » à rendre après un redessin en place : extensions dépliées ou non, focus
  function etatManque(){
    const m = main(), groupes = new Map();
    m.querySelectorAll("details.setgroup").forEach(d => { const sid = d.querySelector("[data-exclude]")?.dataset.exclude; if(sid) groupes.set(sid, d.open); });
    const a = document.activeElement, tuiles = tuilesVisibles(m);
    return { groupes, y: window.scrollY, focus: m.contains(a) ? a.dataset.open || null : null, rang: m.contains(a) ? tuiles.indexOf(a) : -1 };
  }
  // Les cartes qu'on peut atteindre (pas celles d'une extension repliée : un focus y serait sans effet — relecteur)
  const tuilesVisibles = m => [...m.querySelectorAll("[data-open]")].filter(t => !t.closest("details:not([open])"));
  function rendreManque(m, avant){
    window.scrollTo({ top: avant.y });
    if(!avant.focus) return;
    // La même carte ; partie (cochée), sa voisine au même rang ; sinon « Copier la liste »
    const tuiles = tuilesVisibles(m);
    const cible = tuiles.find(t => t.dataset.open === avant.focus) || tuiles[Math.min(avant.rang, tuiles.length - 1)] || m.querySelector("#copyWants");
    cible?.focus({ preventScroll: true });
  }
  // La collection a changé pendant que « Ce qu'il me manque » est affiché : redessin en place ; fiche ouverte
  // dessus → à sa fermeture seulement (rien ne bouge sous elle, et sa suite de défilement reste intacte)
  let majManqueEnAttente = false;
  function majManque(){
    const dlg = document.getElementById("dlg");
    if(dlg && dlg.open){
      if(majManqueEnAttente) return;
      majManqueEnAttente = true;
      // L'adresse, pas seulement l'onglet : après « retour », `view` et `Trade.tab` restent les mêmes alors que la page
      // a changé — le redessin recouvrait la nouvelle page (relecteur)
      dlg.addEventListener("close", () => { majManqueEnAttente = false;
        if(view === "trades" && Trade.tab === "manque" && location.hash === "#echanges/manque") renderWantsTab({ filtre: true, doux: true }); }, { once: true });
      return;
    }
    renderWantsTab({ filtre: true, doux: true });
  }
  async function renderWantsTab(opts = {}){
    // `doux` : la collection a changé sous la page (carte cochée depuis sa fiche, synchro, autre onglet) — on la
    // redessine EN PLACE : ni chargement, ni retour en haut, extensions dépliées et focus rendus (avocat, architecte)
    const doux = !!opts.doux;
    const seq = begin({ garderPosition: doux });
    if(!opts.filtre) window.track?.("wants_view");   // basculer le filtre n'est pas une nouvelle visite
    if(!doux) main().innerHTML = tabsHTML() + loader("Recherche des cartes manquantes…");
    const all = C.startedSets(collection(), []);
    const { setCards, failed } = await loadSets(all, (d, n) => {
      if(!perime(seq)){ const l = main().querySelector(".loader"); if(l) l.lastChild.textContent = `Chargement des extensions… ${d}/${n}`; }
    });
    if(perime(seq)) return;
    // Une fiche a été ouverte pendant l'attente : rien sous elle, le redessin attend sa fermeture (testeur)
    if(doux && document.getElementById("dlg")?.open){ majManque(); return; }
    // État lu APRÈS l'attente (focus et dépliés ont pu changer pendant le chargement — relecteur) ; rien n'est attendu
    // d'ici au remplacement de la page
    const avant = doux ? etatManque() : null;
    const excluded = new Set(wantPrefs.excluded || []);
    const wants = C.computeWants(collection(), setCards, wantPrefs);
    const bySet = new Map();
    wants.forEach(w => { if(!bySet.has(w.set_id)) bySet.set(w.set_id, []); bySet.get(w.set_id).push(w); });
    const prio = wants.filter(w => w.priority).length;
    if(!prio) onlyPrio = false;
    const shown = onlyPrio ? wants.filter(w => w.priority) : wants;
    const shownBySet = new Map();
    shown.forEach(w => { if(!shownBySet.has(w.set_id)) shownBySet.set(w.set_id, []); shownBySet.get(w.set_id).push(w); });
    let html = tabsHTML() + `<section class="sethead"><div style="min-width:0"><h1>Ce qu'il me manque</h1>
        <div class="sub">Les cartes qu'il te manque dans les extensions où tu as au moins une carte. Touche ☆ pour marquer une carte prioritaire.</div></div>
        <div class="kpis"><div class="kpi"><b>${wants.length}</b><span>cartes recherchées</span></div>
        <div class="kpi"><b>${bySet.size}</b><span>extensions</span></div><div class="kpi"><b id="kPrio">${prio}</b><span>prioritaires</span></div></div></section>
      <div class="filters">${wants.length ? `<button class="btn primary" id="copyWants">Copier la liste</button>` : ""}
        ${wants.length ? `<button class="btn" id="prioOnly" aria-pressed="${onlyPrio}"${prio ? "" : " hidden"}>★ Mes priorités (<span id="prioN">${prio}</span>)</button>` : ""}
        ${Cloud.enabled ? `<span class="progress-note">${Cloud.profile ? "Cette liste est utilisée pour trouver des partenaires d'échange." : Cloud.user && !Cloud.profileKnown ? "Profil injoignable : ta liste n'est pas partagée pour l'instant." : "Connecte-toi et choisis un pseudo pour la partager."}</span>` : ""}</div>`;
    if(!all.length) html += `<div class="empty"><p><b>Tu n'as encore coché aucune carte.</b></p>
      <p>Coche celles que tu possèdes dans une extension : celles qui te manquent pour la compléter apparaîtront ici.</p>
      <a class="btn primary" href="./">Ouvrir ma collection</a></div>`;
    else if(!wants.length && !excluded.size) html += `<div class="empty">Bravo, toutes tes extensions commencées sont complètes ! 🎉</div>`;
    if(failed.length) html += `<div class="error">${failed.length} extension(s) n'ont pas pu être chargées (connexion ?). Elles ne sont pas comptées.</div>`;
    // Vue « Mes priorités » : leur coût estimé (un exemplaire chacune, prix connus seulement)
    if(onlyPrio) html += `<p class="prio-total" id="prioTotal" role="status"></p>`;
    const many = !onlyPrio && bySet.size > 3;
    for(const sid of all.filter(s => !excluded.has(s) && shownBySet.has(s))){
      const list = shownBySet.get(sid);
      const ouvert = avant && avant.groupes.has(sid) ? avant.groupes.get(sid) : !many;
      html += `<details class="setgroup"${ouvert ? " open" : ""}><summary class="setgroup-head"><h2>${esc(setCards[sid]?.name || sid)}</h2>
        <span class="pill">${list.length} manquante${list.length > 1 ? "s" : ""}</span>
        <label><input type="checkbox" data-exclude="${esc(sid)}"> ne pas chercher cette extension</label></summary>
        ${grid(list, w => ({ right: `<button type="button" class="star" data-prio="${esc(w.card_id)}" aria-pressed="${w.priority}" aria-label="Carte prioritaire" title="Carte prioritaire">${w.priority ? "★" : "☆"}</button>` }))}</details>`;
    }
    const ex = all.filter(s => excluded.has(s));
    if(ex.length){
      html += `<div class="panel excluded"><h3>Extensions que tu ne cherches pas à compléter</h3><ul class="people">${ex.map(s =>
        `<li><span class="who">${esc(setCards[s]?.name || s)}</span><button class="btn" data-include="${esc(s)}">Chercher à nouveau</button></li>`).join("")}</ul></div>`;
    }
    main().innerHTML = html;
    const m = main();
    if(avant) rendreManque(m, avant);
    m.querySelectorAll("[data-exclude]").forEach(x => x.addEventListener("click", e => e.stopPropagation()));
    m.querySelectorAll("[data-exclude]").forEach(x => x.onchange = () => { savePrefs({ excluded: [...excluded, x.dataset.exclude] }); renderWantsTab(); });
    m.querySelectorAll("[data-include]").forEach(x => x.onclick = () => { savePrefs({ excluded: [...excluded].filter(s => s !== x.dataset.include) }); renderWantsTab(); });
    m.querySelectorAll("[data-prio]").forEach(x => x.onclick = () => {
      const id = x.dataset.prio, p = C.togglePriority(wantPrefs, id).priority;
      savePrefs({ priority: p });
      x.setAttribute("aria-pressed", !!p[id]); x.textContent = p[id] ? "★" : "☆";
      wants.forEach(w => { if(w.card_id === id) w.priority = !!p[id]; });
      // Tout se met à jour SUR PLACE : un nouveau rendu ramènerait en haut, replierait les extensions
      // et perdrait le focus (relecteur et testeur, PR #70)
      const n = wants.filter(w => w.priority).length;   // le compteur suit le geste (il restait figé)
      const k = m.querySelector("#kPrio"); if(k) k.textContent = n;
      const pn = m.querySelector("#prioN"); if(pn) pn.textContent = n;
      const po = m.querySelector("#prioOnly"); if(po && !onlyPrio) po.hidden = !n;
      if(onlyPrio && !p[id]){
        // Vue filtrée : la carte retirée sort de la vue ; le clavier passe à l'étoile suivante (ou au filtre)
        const tuiles = [...m.querySelectorAll("[data-prio]")], i = tuiles.indexOf(x);
        const suite = tuiles[i + 1] || tuiles[i - 1] || m.querySelector("#prioOnly");
        const groupe = x.closest("details.setgroup");
        x.closest(".card")?.remove();
        const reste = groupe ? groupe.querySelectorAll("[data-prio]").length : 0;
        if(groupe && !reste) groupe.remove();
        else if(groupe){ const pill = groupe.querySelector(".setgroup-head .pill"); if(pill) pill.textContent = `${reste} manquante${reste > 1 ? "s" : ""}`; }
        ids.splice(ids.indexOf(id), 1);
        total();
        if(suite) suite.focus();
      }
    });
    const po = m.querySelector("#prioOnly");
    if(po) po.onclick = async () => { onlyPrio = !onlyPrio; await renderWantsTab({ filtre: true }); main().querySelector("#prioOnly")?.focus(); };
    const ids = shown.filter(w => w.priority).map(w => w.card_id);
    let total = () => {};
    if(onlyPrio){
      let attente = false;
      total = () => {
        const el = m.querySelector("#prioTotal"); if(!el || perime(seq)) return;
        if(!ids.length){ el.textContent = "Plus aucune carte prioritaire : touche « Mes priorités » pour revoir toute la liste."; return; }
        const t = C.priceTotal(ids, refPrice);
        el.textContent = t.known ? `Environ ${fmtEur(t.total)} pour ${ids.length > 1 ? `tes ${ids.length} cartes prioritaires` : "ta carte prioritaire"}${t.unknown ? ` (prix connu pour ${t.known} sur ${ids.length})` : ""}${attente ? " — chargement des autres prix…" : "."}`
          : attente ? "Chargement des prix de tes cartes prioritaires…" : "Prix de tes cartes prioritaires inconnus pour l'instant (connexion ?).";
      };
      // Seuls les prix manquants sont demandés ; hors ligne, le cache suffit. La file ne s'arrête qu'en
      // quittant l'onglet (pas quand la vue est redessinée) ; une 2e tentative reprend ce qui manque encore.
      const charger = tour => {
        if(perime(seq)) return;
        const manque = ids.filter(id => refPrice(id) == null);
        attente = !!manque.length && navigator.onLine !== false && tour < 2;
        total();
        if(!attente) return;
        const neufs = manque.filter(id => !enCharge.has(id));
        if(neufs.length){
          const pr = priceQueue(neufs, false, null, () => view !== "trades" || Trade.tab !== "manque")
            .finally(() => neufs.forEach(id => { if(enCharge.get(id) === pr) enCharge.delete(id); }));
          neufs.forEach(id => enCharge.set(id, pr));
        }
        Promise.allSettled([...new Set(manque.map(id => enCharge.get(id)).filter(Boolean))]).then(() => charger(tour + 1));
      };
      charger(0);
    }
    const cp = m.querySelector("#copyWants");
    if(cp) cp.onclick = () => {
      const lines = [onlyPrio ? "Cartes Pokémon que je recherche en priorité :" : "Cartes Pokémon que je recherche :"];
      // La liste affichée, À JOUR des étoiles retirées sur place (toutes, ou « Mes priorités »)
      for(const [sid, all] of shownBySet){
        const list = onlyPrio ? all.filter(w => w.priority) : all;
        if(!list.length) continue;
        lines.push("", setCards[sid]?.name || sid);
        list.forEach(w => lines.push(`• ${w.priority ? "★ " : ""}${w.name} (n° ${w.num})`));
      }
      if(lines.length === 1){ toast("Aucune carte à copier"); return; }   // ex. dernière étoile retirée
      copyText(lines.join("\n"), "Liste copiée");
    };
  }
  function copyText(text, ok){
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject())
      .then(() => toast(ok), () => { prompt("Copie ce texte :", text); });
  }

  /* ================= Publication des listes ================= */
  // Les listes sont publiées dès qu'un profil existe ; c'est le serveur qui décide qui peut les voir
  // (profil privé → personne). Elles servent aussi à vérifier les cartes d'une proposition.
  let pubTimer = 0, publishing = null;
  const hash = s => { let h = 5381; for(let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) + ":" + s.length; };
  function schedulePublish(delay = 4000){ clearTimeout(pubTimer); pubTimer = setTimeout(() => publishNow().catch(e => console.warn("publication", e)), delay); }
  async function publishNow(){
    if(!Cloud.user || !Cloud.profile) return;
    // Pas avant une synchro réussie (lecture du compte comprise) depuis la connexion : un appareil neuf dont
    // la lecture échoue publiait des listes VIDES, effaçant doubles et recherches chez les partenaires.
    if(!(Cloud.lastSyncFrom > 0)){ schedulePublish(15000); return; }
    if(publishing) await publishing.catch(() => {});
    publishing = (async () => {
      const offers = C.computeOffers(collection()).map(o => ({ ...o, img: safeImg(o.img) }));
      const sids = C.startedSets(collection(), []);
      const { setCards, failed } = await loadSets(sids);
      let wants = C.computeWants(collection(), setCards, wantPrefs);
      // Extensions en échec ou incomplètes : leurs recherches déjà publiées sont reprises (C.wantsToPublish).
      // Si on ne peut pas les relire non plus, on ne publie rien plutôt que d'effacer.
      const incertaines = sids.filter(s => failed.includes(s) || !setCards[s] || setCards[s].incomplet);
      if(incertaines.length){
        let avant;
        try{ avant = (await Cloud.api.getUserLists(Cloud.user.id))?.wants || []; }
        catch(e){ schedulePublish(60000); return; }
        wants = C.wantsToPublish(wants, incertaines, avant, collection(), wantPrefs);
      }
      wants = wants.map(w => ({ ...w, img: safeImg(w.img) }));
      // Empreinte liée au PROFIL, pas seulement au compte : après « Effacer mes données en ligne », le profil
      // recréé n'a plus de listes en ligne, mais l'empreinte gardée (mêmes listes) empêchait de les republier —
      // les partenaires ne voyaient plus rien (architecte). Un profil recréé a un nouveau code ami.
      const p = Cloud.profile || {};
      const h = hash(Cloud.user.id + (p.friend_code || "") + (p.created_at || "") + JSON.stringify([offers, wants]));
      if(h === LS.get("pk.pubHash", "")) return;
      await Cloud.api.publishLists(C.wellFormed(offers), C.wellFormed(wants));
      LS.set("pk.pubHash", h);
    })();
    try{ await publishing; } finally { publishing = null; }
  }

  /* ================= Propositions : chargement, badge, mise à jour de la collection ================= */
  let trades = [], tradesLoaded = false;
  function needsMe(t){
    const acts = C.tradeActions(t, me());
    return acts.includes("accept") || acts.includes("done");
  }
  const inboxCount = () => (Cloud.user ? trades.filter(needsMe).length : 0);
  function updateInbox(){
    const b = $("#gInbox"); if(!b) return;
    const n = inboxCount();
    b.hidden = !n; b.textContent = n;
    // Nom lu par les lecteurs d'écran : « Échanges, 2 propositions en attente » (et non « Échanges2 »)
    const btn = $("#tradeBtn");
    if(btn){ if(n) btn.setAttribute("aria-label", `Échanges, ${n} proposition${n > 1 ? "s" : ""} en attente`); else btn.removeAttribute("aria-label"); }
  }
  async function loadTrades(){
    if(!Cloud.user){ trades = []; tradesLoaded = false; updateInbox(); return; }
    trades = await Cloud.api.myTrades();
    tradesLoaded = true;
    updateInbox();
    await autoApply();
  }
  // Échange terminé (les deux ont confirmé) → ma collection est mise à jour, une seule fois même sur plusieurs appareils
  // Échanges en cours d'application sur CET appareil (« pk.tradePending », clé compte:échange) : la note est
  // posée juste avant l'appel au serveur et effacée dès qu'on sait. Si la réponse s'est perdue alors que le
  // serveur l'avait validé, le passage suivant applique l'échange ici, une seule fois (C.tradeRecovery).
  const NOTE_MS = 30 * 86400000;
  const notes = () => { const n = LS.get("pk.tradePending", {}); return n && typeof n === "object" && !Array.isArray(n) ? n : {}; };
  const setNote = (id, note) => { const n = notes(); if(note) n[me() + ":" + id] = note; else delete n[me() + ":" + id]; LS.set("pk.tradePending", n); };
  // Quantités des cartes à donner, notées quand l'échange est vu « accepté » (« pk.tradeAccord », clé compte:échange) :
  // une carte retirée à la main en attendant la confirmation de l'autre n'est pas retirée une 2e fois (C.noteAccord)
  const accords = () => { const n = LS.get("pk.tradeAccord", {}); return n && typeof n === "object" && !Array.isArray(n) ? n : {}; };
  function noterAccords(){
    const toutes = accords(), prefixe = me() + ":";
    let change = false;
    for(const t of trades){
      const k = prefixe + t.id;
      if(t.status === "accepted" && !Object.prototype.hasOwnProperty.call(toutes, k)){ toutes[k] = { ...C.noteAccord(Cloud.collection(), t, me(), trades), at: Date.now() }; change = true; }
    }
    // Oubliées : celles d'échanges finis ailleurs (annulés…) au bout de 60 jours — jamais celle d'un échange encore
    // accepté (reprise, elle partirait de la quantité déjà baissée — relecteur)
    const acceptes = new Set(trades.filter(t => t.status === "accepted").map(t => prefixe + t.id));
    for(const [k, n] of Object.entries(toutes)) if(!acceptes.has(k) && !(n && Date.now() - (n.at || 0) < 2 * NOTE_MS)){ delete toutes[k]; change = true; }
    if(change) LS.set("pk.tradeAccord", toutes);
  }
  const oublierAccord = id => { const toutes = accords(), k = me() + ":" + id; if(Object.prototype.hasOwnProperty.call(toutes, k)){ delete toutes[k]; LS.set("pk.tradeAccord", toutes); } };
  // Échanges appliqués ici pendant cette séance : reportés sur la liste lue par accordUtile, même si un chargement
  // concurrent l'a remplacée par une réponse antérieure à l'application (relecteur)
  const appliquesIci = new Set();
  const avecAppliques = liste => liste.map(u => appliquesIci.has(u.id) && u.status === "completed"
    ? (u.proposer === me() ? { ...u, proposer_applied: true } : { ...u, recipient_applied: true }) : u);
  const appliquerIci = (t, recup) => {
    // La collection ENTIÈRE (classeurs compris) : la version réduite de ce module n'a pas les classeurs,
    // et remplacer la collection par elle les supprimait tous, sur tous les appareils.
    const toutes = accords(), k = me() + ":" + t.id;
    const accord = C.accordUtile(Object.prototype.hasOwnProperty.call(toutes, k) ? toutes[k] : null, t, avecAppliques(trades), me());
    const { collection: next, summary } = C.applyTrade(Cloud.collection(), t, me(), accord);
    oublierAccord(t.id);
    Cloud.replaceCollection(next);
    if(t.proposer === me()) t.proposer_applied = true; else t.recipient_applied = true;
    appliquesIci.add(t.id);
    // L'état de l'échange change avec la collection : la liste affichée suit (« Terminée », plus d'« Annuler »).
    // Avant, le redessin venait de collectionReplaced, qui ne redessine plus les Propositions (relecteur)
    if(view === "trades" && Trade.tab === "propositions" && !/^#(u|p)\//.test(location.hash)) renderProposals();
    // Le message est rendu (pas affiché) : un passage qui applique plusieurs échanges les dit en UN message — sinon le
    // 2e remplaçait le 1er et son avertissement n'était jamais lu (testeur)
    const deja = summary.deja.length, enPlus = (summary.enPlus || []).length;
    const noms = ids => { const tous = (t.give || []).concat(t.receive || []);
      return [...new Set(ids.map(id => (tous.find(c => c && c.card_id === id) || {}).name || id))].join(", "); };
    return { long: !!(deja || enPlus), texte: `Échange avec ${t.partner_pseudo || "ton partenaire"} terminé${recup ? " (la connexion avait coupé)" : ""} : ${summary.added} carte(s) ajoutée(s), ${summary.removed} retirée(s) ✓`
      + (deja ? ` — ${deja > 1 ? `${deja} cartes déjà retirées` : "1 carte déjà retirée"} à la main depuis l'accord : pas retirée${deja > 1 ? "s" : ""} une 2e fois. Vérifie ${deja > 1 ? "leur" : "sa"} quantité : ${noms(summary.deja)}.` : "")
      + (enPlus ? ` — ${enPlus > 1 ? `${enPlus} cartes reçues étaient` : "1 carte reçue était"} peut-être déjà ajoutée${enPlus > 1 ? "s" : ""} à la main : vérifie ${enPlus > 1 ? "leur" : "sa"} quantité : ${noms(summary.enPlus)}.` : "") };
  };
  // Un seul passage à la fois : au démarrage, deux chargements des échanges le lançaient en parallèle sur la
  // même liste ; le 2e recevait « not allowed » et effaçait la note du 1er dont la réponse s'était perdue.
  // Entre onglets aussi, quand le navigateur sait verrouiller (Web Locks).
  let enCours = null;
  function autoApply(){
    const verrou = fn => (navigator.locks && navigator.locks.request ? navigator.locks.request("cardfolio-echanges", fn) : fn());
    if(!enCours) enCours = verrou(appliquerEchanges).finally(() => { enCours = null; });
    return enCours;
  }
  async function appliquerEchanges(){
    const prefixe = me() + ":", toutes = notes();
    // Notes trop vieilles (échange sorti de la liste) : oubliées
    for(const [k, n] of Object.entries(toutes))
      if(k.startsWith(prefixe) && !(n && Date.now() - (n.at || 0) < NOTE_MS)){ delete toutes[k]; LS.set("pk.tradePending", toutes); }
    const mesNotes = Object.entries(notes()).filter(([k]) => k.startsWith(prefixe));
    // Un échange accepté pas encore noté : on passe aussi (la note se prend après une synchro réussie, jamais sur une
    // copie en retard — testeur)
    const aNoter = trades.some(t => t.status === "accepted" && !Object.prototype.hasOwnProperty.call(accords(), prefixe + t.id));
    if(!trades.some(t => C.tradeActions(t, me()).includes("apply")) && !mesNotes.length && !aNoter) return true;
    // D'abord récupérer ce que mes autres appareils ont envoyé : appliqué sur une copie en retard, l'échange
    // écrasait leurs ajouts (5 exemplaires saisis ailleurs → 1 après l'échange). Une synchro déjà en cours a
    // pu lire le cloud avant : on en veut une qui a commencé après. Sinon (hors ligne, erreur), on attend le
    // prochain passage, sans marquer l'échange comme appliqué.
    const debut = Date.now();
    await Cloud.sync();
    if(!(Cloud.lastSyncFrom >= debut)) await Cloud.sync();
    if(!(Cloud.lastSyncFrom >= debut)) return false;
    // Puis relire les échanges APRÈS la synchro : un autre appareil marque le serveur AVANT d'envoyer sa
    // collection. Sur une liste périmée, on notait un état déjà échangé et on appliquait une 2e fois (relecteur).
    try{ trades = await Cloud.api.myTrades(); updateInbox(); }
    catch(e){ return false; }
    try{ noterAccords(); }catch(e){ console.warn(e); }
    const aAppliquer = trades.filter(t => C.tradeActions(t, me()).includes("apply"));
    const messages = [];
    // Durée selon la longueur : deux échanges avec avertissements font plusieurs centaines de caractères (relecteur)
    const dire = () => { if(!messages.length) return; const texte = messages.map(m => m.texte).join(" • ");
      toast(texte, messages.some(m => m.long) || messages.length > 1 ? Math.min(20000, Math.max(9000, texte.length * 50)) : undefined); };
    // Réponse perdue à un passage précédent : le serveur dit maintenant « appliqué » pour moi
    for(const [, n] of Object.entries(notes()).filter(([k]) => k.startsWith(prefixe))){
      const t = trades.find(x => x.id === n.trade);
      // Échange disparu (supprimé) : la liste complète (moins de 200, la limite de my_trades) ne l'a plus → oubliée,
      // sinon on resynchroniserait à chaque passage pendant 30 jours (relecteur)
      if(!t){ if(trades.length < 200) setNote(n.trade, null); continue; }
      if(aAppliquer.includes(t)) continue;   // pas encore appliqué : le chemin normal s'en charge
      const verdict = C.tradeRecovery(Cloud.collection(), n, t, me());
      if(verdict === "keep") continue;
      setNote(t.id, null);
      if(verdict === "apply") messages.push(appliquerIci(t, true));
      else if(verdict === "changed") messages.push({ long: true, texte: `Échange avec ${t.partner_pseudo || "ton partenaire"} : la connexion avait coupé et ces cartes ont changé depuis. Vérifie qu'il est bien dans ta collection.` });
    }
    for(const t of aAppliquer){
      setNote(t.id, { ...C.tradeNote(Cloud.collection(), t, me()), at: Date.now() });
      try{ await Cloud.api.respondTrade(t.id, "applied"); }
      catch(e){
        // Refus du serveur : appliqué entre-temps par un autre appareil (la liste vient d'être relue). Sinon
        // (coupure), on ne sait pas : la note reste, et le prochain passage tranchera sur ce que dit le serveur.
        if(/not allowed/.test(e && e.message || "")) setNote(t.id, null);
        continue;
      }
      messages.push(appliquerIci(t, false));
      setNote(t.id, null);
    }
    dire();
    return true;
  }
  setInterval(() => { if(Cloud.user && document.visibilityState === "visible") loadTrades().catch(() => {}); }, 120000);
  document.addEventListener("visibilitychange", () => { if(Cloud.user && document.visibilityState === "visible") loadTrades().catch(() => {}); });

  Cloud.on(type => {
    if(type === "local-change") schedulePublish();
    if(type === "profile" || type === "ready" || type === "auth"){
      schedulePublish(500);
      loadTrades().catch(e => console.warn("propositions", e));
      if(view === "trades" && Trade.tab !== "doubles" && !/^#(u|p)\//.test(location.hash)) render();
    }
    // Profil revenu après une panne : la page d'un partenaire ou partagée qui le disait se redessine
    if(type === "profile-revenu" && /^#(u|p)\//.test(location.hash)) route(decodeURIComponent(location.hash.slice(1)));
  });
  // Les pages partagées / partenaires ouvertes avant la fin du démarrage sont redessinées une fois prêt
  const whenReady = () => new Promise(res => { if(Cloud.ready) res(); else { const off = Cloud.on(t => { if(t === "ready"){ off(); res(); } }); } });

  /* ================= Partenaires ================= */
  function gateHTML(){
    if(!Cloud.enabled) return `<div class="empty">Les échanges entre utilisateurs nécessitent la synchronisation en ligne (voir le README).</div>`;
    if(!Cloud.user) return `<div class="empty"><p>Connecte-toi pour trouver des partenaires d'échange et recevoir des propositions.</p><button class="btn primary" data-account>Se connecter</button></div>`;
    if(!Cloud.profile && !Cloud.profileKnown){
      Cloud.relireProfil?.();   // serveur injoignable : redemandé ; l'onglet est redessiné s'il revient
      return `<div class="empty"><p>Ton profil ne se charge pas pour le moment. Il n'est pas perdu : on réessaiera tout seul.</p></div>`;
    }
    if(!Cloud.profile) return `<div class="empty"><p>Choisis un pseudo pour commencer à échanger. Ton e-mail n'est jamais montré.</p><button class="btn primary" data-account>Créer mon profil</button></div>`;
    return "";
  }
  $("#main").addEventListener("click", e => { if(e.target.closest("[data-account]")) Cloud.openAccount(); });
  function privacyHint(){
    const p = Cloud.profile;
    if(!p) return "";
    if(p.visibility === "private" && !p.share_enabled)
      return `<div class="warnbox">Ton profil est <b>privé</b> : personne ne voit tes listes ni ne peut te proposer d'échange. Tu peux quand même proposer des échanges aux autres. <button class="btn" data-account>Changer</button></div>`;
    if(!p.accepts_trades) return `<div class="warnbox">Tu n'acceptes pas les propositions d'échange en ce moment. <button class="btn" data-account>Changer</button></div>`;
    return "";
  }

  // doux : après une action sur la page (ami accepté, demande refusée…), on redessine sur place — sans écran
  // « Recherche… » ni remontée en haut, qui faisaient perdre sa place à chaque geste (avocat)
  async function renderPartners({ doux = false } = {}){
    const seq = begin({ garderPosition: doux });
    if(!doux) window.track?.("partners_view");
    const head = tabsHTML() + `<section class="sethead"><div style="min-width:0"><h1>Partenaires d'échange</h1>
      <div class="sub">Les collectionneurs qui ont des cartes qu'il te manque, et qui cherchent tes doubles.</div></div></section>`;
    if(!Cloud.ready){ main().innerHTML = head + loader("Connexion…"); await whenReady(); if(perime(seq)) return; }
    const gate = gateHTML();
    if(gate){ main().innerHTML = head + gate; return; }
    if(!doux) main().innerHTML = head + privacyHint() + loader("Recherche de partenaires…");
    // Chaque lecture compte à part : un échec (hors ligne, panne) donne `null` — on n'affirme alors ni « Personne
    // pour l'instant » ni une liste d'amis vide (avant : l'erreur ET « Personne… », les amis semblaient disparus ;
    // et un échec de la publication empêchait même de lire les amis — architecte)
    let friends = null, matches = null, err = "";
    // La publication des doubles a échoué : le dire précisément (les partenaires sont alors calculés sur les listes
    // déjà en ligne, peut-être anciennes — relecteur)
    try{ await publishNow(); }catch(e){ err = `Tes doubles n'ont pas pu être mis à jour en ligne : ${Cloud.errText(e)}`; }
    const [lusAmis, lusPartenaires] = await Promise.allSettled([Cloud.api.myFriends(), Cloud.api.findMatches()]);
    if(lusAmis.status === "fulfilled") friends = lusAmis.value || []; else err = err || Cloud.errText(lusAmis.reason);
    if(lusPartenaires.status === "fulfilled") matches = lusPartenaires.value || []; else err = err || Cloud.errText(lusPartenaires.reason);
    if(perime(seq)) return;
    const amis = friends || [];
    const incoming = amis.filter(f => f.status === "pending" && f.direction === "incoming");
    const outgoing = amis.filter(f => f.status === "pending" && f.direction === "outgoing");
    const accepted = amis.filter(f => f.status === "accepted");
    const p = Cloud.profile;
    let html = head + privacyHint() + (err ? `<div class="error">${esc(err)}</div>` : "");
    html += (matches === null ? "" : `<div class="panel"><h2>Partenaires possibles</h2>
      ${matches.length ? `<ul class="people">${matches.map(m => `<li>
          <span class="who">${esc(m.pseudo)} ${m.is_friend ? `<span class="pill ok">ami</span>` : ""}
            <small>${m.they_have} carte${m.they_have > 1 ? "s" : ""} qu'il te manque · ${m.i_have} de tes doubles qu'il cherche</small></span>
          ${m.they_have && m.i_have ? `<span class="pill ok">échange possible</span>` : ""}
          <a class="btn primary" href="#p/${esc(m.user_id)}">Voir</a></li>`).join("")}</ul>`
        : `<p class="note">Personne pour l'instant. Ajoute des amis avec leur code, ou passe ton profil en « Public » pour être trouvé par plus de monde. Pense aussi à indiquer tes doubles : <a href="#echanges">choisir mes doubles</a>.</p>`}
      </div>`) + `
      <div class="panel"><h2>Mes amis</h2>
        <p>Mon code ami : <b style="font:700 15px var(--f-mono);letter-spacing:.08em">${esc(p.friend_code)}</b> <button class="btn" id="copyCode">Copier</button></p>
        <form class="row" id="addFriend"><input class="field" id="friendCode" maxlength="8" placeholder="Code ami (8 caractères)" aria-label="Code ami" autocomplete="off" style="text-transform:uppercase">
          <button class="btn primary" type="submit">Ajouter</button></form>
        ${incoming.length ? `<h3>Demandes reçues</h3><ul class="people">${incoming.map(f => `<li><span class="who">${esc(f.pseudo)}</span>
            <button class="btn primary" data-friend-ok="${esc(f.user_id)}">Accepter</button><button class="btn" data-friend-no="${esc(f.user_id)}">Refuser</button></li>`).join("")}</ul>` : ""}
        ${accepted.length ? `<h3>Amis</h3><ul class="people">${accepted.map(f => `<li><span class="who">${esc(f.pseudo)}</span>
            <a class="btn" href="#p/${esc(f.user_id)}">Voir ses cartes</a><button class="btn" data-friend-del="${esc(f.user_id)}" data-name="${esc(f.pseudo)}">Retirer</button></li>`).join("")}</ul>` : friends === null ? "" : `<p class="note">Partage ton code ami avec les personnes avec qui tu veux échanger.</p>`}
        ${outgoing.length ? `<h3>Demandes envoyées</h3><ul class="people">${outgoing.map(f => `<li><span class="who">${esc(f.pseudo)} <small>en attente</small></span>
            <button class="btn" data-friend-del="${esc(f.user_id)}" data-name="${esc(f.pseudo)}">Annuler</button></li>`).join("")}</ul>` : ""}
      </div>`;
    const y = window.scrollY;   // lue au dernier moment : défiler pendant l'appel ne ramène pas en arrière (testeur)
    main().innerHTML = html;
    if(doux) window.scrollTo({ top: y });   // même hauteur qu'avant le redessin
    const m = main();
    // Redessiner seulement si l'on est resté sur la page (sinon la page quittée revenait par-dessus la suivante)
    // Boutons inactifs pendant l'appel (pas de double envoi), puis redessin sur place à la même hauteur
    const act = async (fn, ok) => {
      const ici = location.hash, boutons = [...m.querySelectorAll("button")], focus = document.activeElement;
      boutons.forEach(b => { b.disabled = true; });
      try{ await fn(); if(ok) toast(ok); if(location.hash === ici) await renderPartners({ doux: true }); }
      catch(e){
        toast(Cloud.errText(e));
        boutons.forEach(b => { if(b.isConnected) b.disabled = false; });
        if(focus && focus.isConnected) focus.focus({ preventScroll: true });   // le clavier reprend là où il était
      }
    };
    m.querySelector("#copyCode").onclick = () => copyText(p.friend_code, "Code ami copié");
    m.querySelector("#addFriend").onsubmit = e => {
      e.preventDefault();
      const code = m.querySelector("#friendCode").value.trim();
      if(code) act(async () => { const r = await Cloud.api.requestFriend(code); window.track?.("friend_request", { status: r.status }); toast(r.status === "accepted" ? `Tu es maintenant ami avec ${r.pseudo} ✓` : `Demande envoyée à ${r.pseudo}`); });
    };
    m.querySelectorAll("[data-friend-ok]").forEach(b => b.onclick = () => act(() => Cloud.api.respondFriend(b.dataset.friendOk, true), "Ami ajouté ✓"));
    m.querySelectorAll("[data-friend-no]").forEach(b => b.onclick = () => act(() => Cloud.api.respondFriend(b.dataset.friendNo, false)));
    m.querySelectorAll("[data-friend-del]").forEach(b => b.onclick = () => { if(confirm(`Retirer ${b.dataset.name} ?`)) act(() => Cloud.api.removeFriend(b.dataset.friendDel)); });
  }

  /* ================= Page d'un partenaire / page partagée ================= */
  async function renderPartner(id){
    Trade.tab = "partenaires";
    const seq = begin();
    main().innerHTML = tabsHTML() + loader("Chargement…");
    await whenReady(); if(perime(seq)) return;
    const gate = gateHTML();
    if(gate){ main().innerHTML = tabsHTML() + gate; return; }
    let data = null;
    try{ data = await Cloud.api.getUserLists(id); }catch(e){ if(perime(seq)) return; main().innerHTML = tabsHTML() + `<div class="error">${esc(Cloud.errText(e))}</div>`; return; }
    if(perime(seq)) return;
    if(!data){ main().innerHTML = tabsHTML() + `<div class="empty">Ce profil n'est pas visible (privé, réservé à ses amis, ou indisponible).</div>`; return; }
    window.track?.("partner_view", { friend: !!data.profile.is_friend, offers: (data.offers || []).length });
    showLists(seq, data, { tabs: true });
  }
  async function renderShared(token){
    Trade.tab = "partage";
    const seq = begin();
    main().innerHTML = loader("Chargement de la liste partagée…");
    await whenReady(); if(perime(seq)) return;
    if(!Cloud.enabled){ main().innerHTML = `<div class="empty">Les listes partagées nécessitent la synchronisation en ligne.</div>`; return; }
    let data = null;
    try{ data = await Cloud.api.getShared(token); }catch(e){ if(perime(seq)) return; main().innerHTML = `<div class="error">${esc(Cloud.errText(e))}</div>`; return; }
    if(perime(seq)) return;
    if(!data){ main().innerHTML = `<div class="empty">Ce lien de partage n'existe pas ou n'est plus actif.</div>`; return; }
    window.track?.("shared_view", { logged: !!Cloud.user });
    showLists(seq, data, { token });
  }

  // Page d'un collectionneur affichée (rendu `seq`, ses listes `data`) : de quoi la recalculer sur place quand la
  // collection change (carte cochée depuis sa fiche, double ajouté, synchro), sans redemander son profil au serveur
  let pagePartenaire = null, majPartenaireSeq = 0, majPartenaireEnAttente = false;
  async function showLists(seq, data, opts){
    main().innerHTML = (opts.tabs ? tabsHTML() : "") + loader("Comparaison avec ta collection…");
    const wants = await myWants();
    if(perime(seq)) return;
    pagePartenaire = { seq, data, opts };
    dessinerListes(data, opts, wants);
  }
  // Ce qu'on peut échanger avec lui, d'après la collection À CET INSTANT (lue après toute attente)
  const comparer = (data, wants) => {
    const mine = { offers: C.computeOffers(collection()), wants };
    return { mine, m: C.matchLists(mine, { offers: data.offers || [], wants: data.wants || [] }) };
  };
  function dessinerListes(data, opts, wants){
    const prof = data.profile;
    const isMe = me() === prof.user_id;
    const { mine, m } = comparer(data, wants);
    const iGetIds = new Set(m.iGet.map(c => c.card_id)), myOfferIds = new Set(mine.offers.map(o => o.card_id));
    const canPropose = !isMe && Cloud.user && Cloud.profile && prof.accepts_trades;
    let html = (opts.tabs ? tabsHTML() : "") + `<section class="sethead"><div style="min-width:0">
        <h1>${esc(prof.pseudo)} ${prof.is_friend ? `<span class="pill ok">ami</span>` : ""}</h1>
        <div class="sub">${isMe ? "C'est ta page partagée : voici ce que voient les personnes qui ont ton lien." : opts.token ? "Liste partagée par lien." : "Ce que vous pouvez échanger."}</div></div>
        <div class="kpis"><div class="kpi"><b>${m.iGet.length}</b><span>de ses doubles te manquent</span></div>
          <div class="kpi"><b>${m.iGive.length}</b><span>de tes doubles l'intéressent</span></div></div></section>
      <div class="filters">
        ${canPropose ? `<button class="btn primary" id="propose"${m.iGet.length || m.iGive.length ? "" : " disabled"}>⇄ Proposer un échange</button>` : ""}
        ${!isMe && !Cloud.user && Cloud.enabled ? `<button class="btn primary" data-account>Se connecter pour proposer un échange</button>` : ""}
        ${!isMe && Cloud.user && !Cloud.profile && Cloud.profileKnown ? `<button class="btn primary" data-account>Créer mon profil pour proposer un échange</button>` : ""}
        ${!isMe && !prof.accepts_trades ? `<span class="pill warn">n'accepte pas les propositions en ce moment</span>` : ""}
        ${!isMe && Cloud.user ? `<button class="btn" id="report">Signaler</button><button class="btn" id="block">Bloquer</button>` : ""}
      </div>`;
    html += `<h2 class="setgroup-head"><span>Ses doubles qui te manquent (${m.iGet.length})</span></h2>`
      + (grid(m.iGet, c => ({ flag: c.priority ? "★ prioritaire" : "" }), "recues") || `<div class="empty">Aucun de ses doubles ne te manque${Cloud.user || Object.keys(owned).length ? "" : " (coche d'abord tes cartes)"}.</div>`);
    html += `<h2 class="setgroup-head"><span>Tes doubles qu'il cherche (${m.iGive.length})</span></h2>`
      + (grid(m.iGive, c => ({ owned: true, flag: c.priority ? "★ il la veut" : "" }), "donnees") || `<div class="empty">Aucun de tes doubles (cartes « Prêt à échanger ») n'est dans sa liste. <a href="#echanges">Choisir mes doubles</a></div>`);
    html += `<details class="panel"><summary><b>Tous ses doubles (${(data.offers || []).length})</b></summary>
        ${grid(data.offers || [], c => ({ owned: !!owned[c.card_id], hl: iGetIds.has(c.card_id), flag: iGetIds.has(c.card_id) ? "il te manque" : owned[c.card_id] ? "tu l'as" : "" }), "sesdoubles") || `<p class="note">Aucun double.</p>`}</details>
      <details class="panel"><summary><b>Toutes les cartes qu'il lui manque (${(data.wants || []).length})</b></summary>
        ${grid(data.wants || [], c => ({ owned: !!owned[c.card_id], hl: myOfferIds.has(c.card_id), flag: myOfferIds.has(c.card_id) ? "ton double" : owned[c.card_id] ? "tu l'as" : "" }), "sesmanques") || `<p class="note">Rien.</p>`}</details>`;
    main().innerHTML = html;
    const r = main();
    const pr = r.querySelector("#propose");
    // Les listes du compositeur sont recalculées au toucher : une carte cochée depuis sa fiche ne doit plus être
    // demandée, un double ajouté doit pouvoir être donné (la page peut ne pas encore être redessinée)
    if(pr) pr.onclick = async () => {
      // Bouton désactivé pendant le calcul (extension à recharger sur un réseau lent : il ne paraît pas mort, et un
      // second toucher ne relance rien — relecteur)
      const seq = pagePartenaire?.seq, avaitFocus = document.activeElement === pr;
      pr.disabled = true; pr.setAttribute("aria-busy", "true");
      let w;
      try{ w = await myWants(); }
      finally{ pr.disabled = false; pr.removeAttribute("aria-busy"); }
      if(seq !== pagePartenaire?.seq || perime(seq) || fenetreOuverte()) return;
      // Désactivé, il a pu perdre le focus : le compositeur doit le lui rendre à sa fermeture (relecteur)
      if(avaitFocus && pr.isConnected && document.activeElement === document.body) pr.focus({ preventScroll: true });
      const now = comparer(data, w).m;
      openComposer({ partner: prof, iGive: now.iGive, iGet: now.iGet, token: opts.token });
    };
    const rp = r.querySelector("#report"); if(rp) rp.onclick = () => reportUser(prof);
    const bl = r.querySelector("#block"); if(bl) bl.onclick = () => blockUser(prof);
  }
  // Fenêtre ouverte sur la page (fiche, compositeur) : rien ne se redessine dessous — à sa fermeture le focus doit
  // retrouver l'élément qui l'a ouverte (relecteur)
  const fenetreOuverte = () => ["dlg", "composer"].map(id => document.getElementById(id)).find(d => d && d.open) || null;
  // État de la page d'un collectionneur à rendre après un redessin en place : position, volets dépliés, focus.
  // Chaque liste a sa clé (`data-liste`) : une liste vidée ne décale pas les autres (relecteur, testeur)
  function etatPartenaire(){
    const m = main(), a = document.activeElement, ici = a && a !== m && m.contains(a);
    const volets = [...m.querySelectorAll("details.panel")].map(d => d.open);
    if(!ici) return { y: window.scrollY, volets, focus: null };
    const g = a.closest("[data-liste]"), resumes = [...m.querySelectorAll("summary")];
    const focus = g && a.dataset.open ? { carte: a.dataset.open, liste: g.dataset.liste, rang: [...g.querySelectorAll("[data-open]")].indexOf(a) }
      : a.id ? { sel: "#" + CSS.escape(a.id) }
      : a.dataset.tab ? { sel: `[data-tab="${CSS.escape(a.dataset.tab)}"]` }
      : a.tagName === "SUMMARY" ? { resume: resumes.indexOf(a) }
      : a.matches("a[href]") ? { href: a.getAttribute("href") }
      : { autre: true };
    return { y: window.scrollY, volets, focus };
  }
  // Un élément qu'on peut vraiment atteindre (pas dans un volet replié : un focus y serait sans effet — #145)
  const atteignable = el => !!el && !el.closest("details:not([open]) > :not(summary)") && !el.disabled;
  function rendrePartenaire(avant){
    const m = main();
    m.querySelectorAll("details.panel").forEach((d, i) => { if(i in avant.volets) d.open = avant.volets[i]; });
    window.scrollTo({ top: avant.y });
    const f = avant.focus;
    if(!f) return;
    let cible = null;
    if(f.carte){
      // La même carte dans la même liste ; partie (cochée, plus double), sa voisine au même rang
      const tuiles = [...(m.querySelector(`[data-liste="${f.liste}"]`)?.querySelectorAll("[data-open]") || [])];
      cible = tuiles.find(t => t.dataset.open === f.carte) || tuiles[Math.min(f.rang, tuiles.length - 1)] || null;
    } else if(f.sel) cible = m.querySelector(f.sel);
    else if(f.resume >= 0) cible = m.querySelectorAll("summary")[f.resume] || null;
    else if(f.href) cible = [...m.querySelectorAll("a[href]")].find(x => x.getAttribute("href") === f.href) || null;
    // Sinon (liste vidée…) : « Proposer un échange » s'il est actif, puis le titre de la page
    if(!atteignable(cible)) cible = [m.querySelector("#propose"), m.querySelector("h1")].find(atteignable) || null;
    if(cible && cible.tagName === "H1" && !cible.hasAttribute("tabindex")) cible.setAttribute("tabindex", "-1");
    cible?.focus({ preventScroll: true });
  }
  // La collection a changé sous la page d'un collectionneur (#p/, #u/) : ses listes, compteurs, « tu l'as » et le
  // bouton « Proposer un échange » suivent, EN PLACE ; fiche ou compositeur ouvert dessus → à sa fermeture (avocat)
  function majPartenaire(){
    const p = pagePartenaire;
    if(!p || perime(p.seq) || main().querySelector(".loader")) return;
    const dlg = fenetreOuverte();
    if(dlg){
      if(majPartenaireEnAttente) return;
      majPartenaireEnAttente = true;
      dlg.addEventListener("close", () => { majPartenaireEnAttente = false; majPartenaire(); }, { once: true });
      return;
    }
    const n = ++majPartenaireSeq;
    myWants().then(w => {
      // Une mise à jour plus récente, une autre page, ou une fenêtre ouverte pendant l'attente : on laisse faire
      if(n !== majPartenaireSeq || p !== pagePartenaire || perime(p.seq)) return;
      if(fenetreOuverte()){ majPartenaire(); return; }
      const avant = etatPartenaire();   // lu après l'attente
      dessinerListes(p.data, p.opts, w);
      rendrePartenaire(avant);
    }).catch(e => console.warn("Page du collectionneur non recalculée :", e));
  }
  async function reportUser(prof, tradeId){
    const reason = prompt(`Pourquoi signales-tu ${prof.pseudo || prof.partner_pseudo || "cet utilisateur"} ? (comportement, pseudo inapproprié, arnaque…)`);
    if(!reason || !reason.trim()) return;
    try{ await Cloud.api.report(prof.user_id, C.wellFormed(reason.trim().slice(0, 500)), tradeId); toast("Signalement envoyé. Merci."); }
    catch(e){ toast(Cloud.errText(e)); }
  }
  async function blockUser(prof){
    if(!confirm(`Bloquer ${prof.pseudo || "cet utilisateur"} ? Vous ne vous verrez plus et vos propositions en cours seront annulées.`)) return;
    try{ await Cloud.api.blockUser(prof.user_id); toast("Utilisateur bloqué"); location.hash = "echanges/partenaires"; }
    catch(e){ toast(Cloud.errText(e)); }
  }

  /* ================= Composer une proposition ================= */
  // Valeur d'une carte pour un échange : prix du marché (moyenne 30 j Cardmarket), décoté selon l'état.
  // Les prix perso ne comptent pas : les deux personnes doivent voir les mêmes valeurs.
  const valueOf = (id, cond) => C.cardValue(C.marketPrice(prices[id]), cond);

  // Sélection faite à la main, gardée pour la séance : fermer le compositeur (×, Annuler, Échap, retour) ne la
  // perd plus. Par compte, partenaire et contre-proposition ; ni stockage ni synchro (perdue au rechargement).
  // Écrite à chaque case touchée ; effacée par « Équilibrer automatiquement » et après un envoi réussi.
  const brouillons = new Map();
  let compSeq = 0;
  async function openComposer({ partner, iGive, iGet, token, parent, preselect, incomplet }){
    const dlg = $("#composer");
    const n = ++compSeq;   // un compositeur ouvert après celui-ci (autre partenaire) le remplace
    const cle = `${me() || ""}|${partner.user_id}|${parent || ""}`;
    dlg.dataset.cle = cle;   // quel échange la fenêtre montre (pour la fermer après un envoi, même rouverte)
    dlg.innerHTML = `<div class="compose">${loader("Calcul de la valeur des cartes…")}</div>`;
    if(!dlg.open) dlg.showModal();
    const give = iGive.map(c => ({ ...c, cond: items[c.card_id] ? C.tradeCond(items[c.card_id]) : (c.cond ?? "") }));
    const get = iGet.map(c => ({ ...c }));
    await priceQueue([...new Set([...give, ...get].map(c => c.card_id))], false);
    if(n !== compSeq || !dlg.open) return;   // fermé pendant le calcul, ou remplacé par un autre
    [...give, ...get].forEach(c => { c.value = valueOf(c.card_id, c.cond); });
    let tolerance = C.DEFAULT_TOLERANCE;
    const chosen = { give: new Set(), get: new Set() };
    function auto(){
      const p = C.proposeTrade(give, get, { tolerance });
      chosen.give = new Set(p ? p.give : []); chosen.get = new Set(p ? p.receive : []);
      return p;
    }
    const gardee = brouillons.get(cle), reprise = C.restoreSelection(gardee, give, get);
    if(reprise){
      chosen.give = new Set(reprise.give); chosen.get = new Set(reprise.receive);
      if(typeof gardee.tolerance === "number") tolerance = gardee.tolerance;
    }
    else if(preselect){ chosen.give = new Set(preselect.give); chosen.get = new Set(preselect.receive); }
    else auto();
    // Listes du partenaire illisibles (contre-proposition hors ligne) : les cartes gardées qui ne sont pas affichées
    // restent gardées, pour la prochaine ouverture où ses listes se liront
    const ici = (list, id) => list.some(c => c.card_id === id);
    const horsVue = incomplet && gardee ? { give: (gardee.give || []).filter(id => !ici(give, id)), receive: (gardee.receive || []).filter(id => !ici(get, id)) } : { give: [], receive: [] };
    const garder = () => brouillons.set(cle, { give: [...chosen.give, ...horsVue.give], receive: [...chosen.get, ...horsVue.receive], tolerance });

    const row = (c, side) => `<li><label>
        <input type="checkbox" data-side="${side}" value="${esc(c.card_id)}"${chosen[side].has(c.card_id) ? " checked" : ""}>
        <span class="th">${placeholderHTML(c.name, c.num)}${thumbHTML(c.card_id, safeImg(c.img), c.name)}</span>
        <span class="nm">${c.priority ? "★ " : ""}${esc(c.name || c.card_id)}<small>${esc(c.set_name || "")} · n° ${esc(c.num || "")}${c.cond ? " · " + esc(CONDS_SHORT[c.cond] || c.cond) : ""}</small></span>
        <span class="val">${c.value != null ? esc(fmtEur(c.value)) : `<span class="note">sans prix</span>`}</span></label></li>`;
    dlg.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
      <div class="compose">
        <h2>${parent ? "Contre-proposition" : "Proposer un échange"} à ${esc(partner.pseudo || partner.partner_pseudo || "")}</h2>
        <p class="note">Les valeurs viennent du prix du marché (moyenne 30 jours Cardmarket), réduit selon l'état de la carte (Excellent −15 %, Good −30 %, Light Played −40 %, Played −55 %, Poor −75 %). L'app choisit un échange équilibré ; tu peux cocher ou décocher des cartes.</p>
        <div class="trade-cols">
          <div><h4>Je donne (${give.length})</h4>${give.length ? `<ul class="pick">${give.map(c => row(c, "give")).join("")}</ul>` : `<p class="note">Aucun de tes doubles n'est dans sa liste.</p>`}</div>
          <div><h4>Je reçois (${get.length})</h4>${get.length ? `<ul class="pick">${get.map(c => row(c, "get")).join("")}</ul>` : `<p class="note">Aucun de ses doubles ne te manque.</p>`}</div>
        </div>
        <div class="balance" id="bal"></div>
        <div class="row">
          <label class="note">Écart accepté <select class="btn" id="tol">${[0.05, 0.1, 0.2, 0.3].map(t => `<option value="${t}"${t === tolerance ? " selected" : ""}>${t * 100} %</option>`).join("")}</select></label>
          <button class="btn" id="autoBtn">⚖ Équilibrer automatiquement</button>
        </div>
        <!-- Collée en bas de la fenêtre : sur téléphone, l'action principale était sous l'écran à l'ouverture -->
        <div class="row compose-act">
          <button class="btn" id="cancelBtn">Annuler</button>
          <button class="btn primary" id="sendBtn">Envoyer la proposition</button>
        </div>
        <p class="note" id="sendMsg" aria-live="polite"></p>
      </div>`;
    const pick = (list, side) => list.filter(c => chosen[side].has(c.card_id));
    function refresh(){
      const g = pick(give, "give"), r = pick(get, "get");
      const b = C.tradeBalance(g.map(c => c.value), r.map(c => c.value), tolerance);
      const unpriced = [...g, ...r].filter(c => c.value == null).length;
      const total = b.give + b.receive;
      dlg.querySelector("#bal").innerHTML = `
        <div class="line"><span>Je donne ${g.length} carte${g.length > 1 ? "s" : ""} : ${esc(fmtEur(b.give))}</span><span>Je reçois ${r.length} carte${r.length > 1 ? "s" : ""} : ${esc(fmtEur(b.receive))}</span></div>
        <div class="scale" aria-hidden="true"><i class="g" style="width:${total ? b.give / total * 100 : 50}%"></i><i class="r" style="width:${total ? b.receive / total * 100 : 50}%"></i></div>
        <div>${!g.length && !r.length ? `<span class="note">Choisis des cartes.</span>`
          : b.balanced ? `<span class="pill ok">Équilibré ✓</span> écart de ${esc(fmtEur(b.gap))} (${Math.round(b.gapPct * 100)} %)`
          : `<span class="pill warn">Écart de ${esc(fmtEur(b.gap))} (${Math.round(b.gapPct * 100)} %)</span> ${b.favours === "me" ? "en ta faveur" : "en sa faveur"} — au-delà de l'écart accepté`}
          ${unpriced ? ` · <span class="note">${unpriced} carte(s) sans prix comptée(s) 0 €</span>` : ""}</div>`;
      dlg.querySelector("#sendBtn").disabled = !g.length && !r.length;
    }
    refresh();
    dlg.querySelector(".close").onclick = dlg.querySelector("#cancelBtn").onclick = () => dlg.close();
    dlg.querySelectorAll("input[data-side]").forEach(x => x.onchange = () => {
      const s = chosen[x.dataset.side]; if(x.checked) s.add(x.value); else s.delete(x.value); refresh(); garder();
    });
    // Dit, pour que le choix repris ne passe pas pour celui de l'app ; et si des cartes ont disparu entre-temps
    // (sauf si ses listes n'ont pas pu être relues : on ne sait alors rien de leur disponibilité)
    // Court : sur téléphone il passe sur le bilan d'équilibre (« Équilibrer automatiquement » repart de zéro)
    if(reprise){
      const d = incomplet ? 0 : reprise.dropped;
      toast(`Ta sélection a été reprise${d ? ` (${d} carte${d > 1 ? "s ne sont" : " n'est"} plus disponible${d > 1 ? "s" : ""})` : ""}.`, 4000);
    }
    else if(gardee && !incomplet && (gardee.give?.length || gardee.receive?.length)){
      brouillons.delete(cle);
      toast("Les cartes que tu avais choisies ne sont plus disponibles : voici la proposition de l'app.", 4000);
    }
    const sync = () => dlg.querySelectorAll("input[data-side]").forEach(x => { x.checked = chosen[x.dataset.side].has(x.value); });
    dlg.querySelector("#tol").onchange = e => { tolerance = +e.target.value; refresh(); garder(); };   // un choix à la main aussi
    dlg.querySelector("#autoBtn").onclick = () => {
      brouillons.delete(cle);   // repartir de zéro : rien à reprendre ensuite
      const p = auto(); sync(); refresh();
      if(!p) toast("Il faut des cartes avec un prix des deux côtés");
      else if(!p.balanced) toast("Pas d'échange dans l'écart accepté : voici le plus proche");
    };
    dlg.querySelector("#sendBtn").onclick = async e => {
      const btn = e.currentTarget, msg = dlg.querySelector("#sendMsg");
      const strip = c => ({ card_id: c.card_id, name: c.name, set_name: c.set_name, set_id: c.set_id, num: c.num, img: safeImg(c.img), cond: c.cond || "", value: c.value });
      // Message sous le bouton : amené à l'écran (sur téléphone il tombait sous le bas de la fenêtre)
      const dire = t => { msg.textContent = t; msg.scrollIntoView({ block: "nearest" }); };
      btn.disabled = true; dire("Envoi…");
      try{
        await publishNow();          // mes doubles à jour côté serveur (il vérifie les cartes données)
        await Cloud.api.proposeTrade(partner.user_id, C.wellFormed(pick(give, "give").map(strip)), C.wellFormed(pick(get, "get").map(strip)), parent || null, token || null);
        const b = C.tradeBalance(pick(give, "give").map(c => c.value), pick(get, "get").map(c => c.value), tolerance);
        window.track?.("trade_proposed", { give: chosen.give.size, receive: chosen.get.size, gap_pct: Math.round(b.gapPct * 100),
          balanced: b.balanced, counter: !!parent, via_link: !!token, tolerance: Math.round(tolerance * 100) });
        brouillons.delete(cle);   // envoyée : plus rien à reprendre
        // Fermée et rouverte sur le MÊME échange pendant l'envoi : fermée aussi (sinon « Envoyer » restait actif,
        // et un second toucher créait la proposition en double) ; un autre partenaire reste ouvert
        if(n === compSeq || dlg.dataset.cle === cle) dlg.close();
        toast("Proposition envoyée ✓");
        await loadTrades().catch(() => {});
        location.hash = "echanges/propositions";
        if(Trade.tab === "propositions") renderProposals();
      }catch(err){ dire(Cloud.errText(err)); btn.disabled = false; }
    };
  }
  Trade.openComposer = openComposer;

  /* ================= Mes propositions ================= */
  const STATUS = {
    pending: t => t.recipient === me() ? ["Nouvelle proposition", "warn"] : ["En attente de réponse", ""],
    accepted: () => ["Acceptée — à faire", "ok"], completed: () => ["Terminée", "ok"],
    declined: () => ["Refusée", "bad"], cancelled: () => ["Annulée", "bad"], countered: () => ["Remplacée par une contre-proposition", ""],
  };
  const ACT_LABEL = { accept: "✓ Accepter", decline: "Refuser", counter: "Contre-proposer", cancel: "Annuler", done: "Échange fait", apply: "Mettre à jour ma collection" };
  // Vignettes d'une proposition : touchées (ou Entrée / Espace), elles ouvrent la fiche en grand — avant, rien :
  // impossible de vérifier une carte avant d'accepter (avocat). `data-name` : le nom même hors ligne.
  function minis(list){
    const nom = c => c.name || c.card_id;
    const label = c => `Voir ${nom(c)} en grand${c.cond ? ", " + (CONDS_SHORT[c.cond] || c.cond) : ""}, ${c.value != null ? fmtEur(c.value) : "sans prix"}`;
    return `<div class="mini">${list.map(c => `<figure data-open="${esc(c.card_id)}" data-name="${esc(nom(c))}" role="button" tabindex="0" aria-label="${esc(label(c))}" title="${esc(c.name || c.card_id)}${c.cond ? " · " + esc(CONDS_SHORT[c.cond] || c.cond) : ""}">
      <span class="pic">${placeholderHTML(c.name || c.card_id, c.num)}${thumbHTML(c.card_id, safeImg(c.img), c.name || c.card_id)}</span>
      ${esc((c.name || c.card_id).slice(0, 18))}<b>${c.value != null ? esc(fmtEur(c.value)) : "—"}</b></figure>`).join("") || `<span class="note">rien</span>`}</div>`;
  }
  function tradeHTML(t){
    const { give, receive } = C.tradeSides(t, me());
    const b = C.tradeBalance(give.map(c => c.value), receive.map(c => c.value));
    const [label, cls] = (STATUS[t.status] || (() => [t.status, ""]))(t);
    const acts = C.tradeActions(t, me());
    const iDone = t.proposer === me() ? t.proposer_done : t.recipient_done;
    const theyDone = t.proposer === me() ? t.recipient_done : t.proposer_done;
    const who = esc(t.partner_pseudo || "?");
    return `<article class="trade" data-trade="${esc(t.id)}">
      <div class="trade-head"><b>${t.proposer === me() ? `Toi → ${who}` : `${who} → toi`}</b><span class="pill ${cls}">${label}</span>
        <span class="note">${esc(new Date(t.updated_at || t.created_at).toLocaleDateString("fr-FR", { dateStyle: "medium" }))}</span>
        ${t.parent_id ? `<span class="note">contre-proposition</span>` : ""}</div>
      <div class="trade-cols"><div><h4>Tu donnes · ${esc(fmtEur(b.give))}</h4>${minis(give)}</div><div><h4>Tu reçois · ${esc(fmtEur(b.receive))}</h4>${minis(receive)}</div></div>
      <p class="note" style="margin:8px 0 0">Écart : ${esc(fmtEur(b.gap))} (${Math.round(b.gapPct * 100)} %)${b.gap ? (b.favours === "me" ? ", en ta faveur" : ", en sa faveur") : ""}</p>
      ${t.status === "accepted" ? `<p class="warnbox" style="margin-bottom:0">Remettez-vous les cartes, de préférence <b>en main propre</b>. Quand c'est fait de ton côté, clique « Échange fait ». Ta collection sera mise à jour automatiquement quand vous aurez confirmé tous les deux.
        ${iDone ? "<br>✓ Tu as confirmé." : ""}${theyDone ? `<br>✓ ${who} a confirmé.` : ""}</p>` : ""}
      <div class="trade-acts">${acts.map(a => `<button class="btn${a === "accept" || a === "done" ? " primary" : ""}" data-act="${a}">${ACT_LABEL[a]}</button>`).join("")}
        <span style="flex:1"></span><button class="btn" data-act="report">Signaler</button></div>
    </article>`;
  }

  async function renderProposals(){
    const seq = begin();
    const head = tabsHTML() + `<section class="sethead"><div style="min-width:0"><h1>Mes propositions d'échange</h1>
      <div class="sub">Réponds aux propositions reçues et suis tes échanges en cours.</div></div></section>`;
    if(!Cloud.ready){ main().innerHTML = head + loader("Connexion…"); await whenReady(); if(perime(seq)) return; }
    const gate = gateHTML();
    if(gate){ main().innerHTML = head + gate; return; }
    if(!tradesLoaded) main().innerHTML = head + loader("Chargement des propositions…");
    let err = "";
    try{ await loadTrades(); }catch(e){ err = Cloud.errText(e); }
    if(perime(seq)) return;
    const todo = trades.filter(needsMe);
    const waiting = trades.filter(t => !needsMe(t) && (t.status === "pending" || t.status === "accepted"));
    const past = trades.filter(t => !["pending", "accepted"].includes(t.status));
    const section = (title, list, empty) => `<h2 class="setgroup-head"><span>${title} (${list.length})</span></h2>${list.length ? list.map(tradeHTML).join("") : `<p class="note">${empty}</p>`}`;
    // Jamais lues (hors ligne, panne) : l'erreur seule — pas « Rien à faire » ni « Aucune proposition en cours »
    if(err && !tradesLoaded){ main().innerHTML = head + `<div class="error">${esc(err)}</div>`; return; }
    main().innerHTML = head + (err ? `<div class="error">${esc(err)}</div>` : "")
      + section("À traiter", todo, "Rien à faire pour l'instant.")
      + section("En cours", waiting, `Aucune proposition en cours. Va dans <a href="#echanges/partenaires">Partenaires</a> pour en faire une.`)
      + (past.length ? `<details class="panel"><summary><b>Historique (${past.length})</b></summary>${past.map(tradeHTML).join("")}</details>` : "");
    main().querySelectorAll(".trade [data-act]").forEach(b => b.onclick = () => onTradeAction(b.closest(".trade").dataset.trade, b.dataset.act, b));
  }

  async function onTradeAction(id, act, btn){
    const t = trades.find(x => x.id === id); if(!t) return;
    const ici = location.hash;   // page d'où part le geste : on ne redessine qu'elle
    const partner = { user_id: C.tradeSides(t, me()).partner, pseudo: t.partner_pseudo };
    if(act === "report") return reportUser(partner, id);
    if(act === "counter") return counter(t, partner);
    if(act === "cancel" && t.status === "accepted" && !confirm("Annuler cet échange accepté ?")) return;
    // Une proposition envoyée, encore en attente, partait d'un seul toucher — à recomposer carte par carte (avocat)
    if(act === "cancel" && t.status === "pending" && !confirm(`Retirer ta proposition envoyée à ${partner.pseudo || "ton partenaire"} ? Elle ne pourra pas être rétablie.`)) return;
    if(act === "decline" && !confirm("Refuser cette proposition ?")) return;
    btn.disabled = true;
    try{
      if(act === "apply"){
        if(!(await autoApply())) toast("Ta collection n'a pas pu être mise à jour depuis tes autres appareils : l'échange sera appliqué dès que la connexion reviendra.");
      }
      else{
        await Cloud.api.respondTrade(id, act === "done" ? "done" : act);
        window.track?.("trade_action", { action: act });
        toast({ accept: "Proposition acceptée ✓", decline: "Proposition refusée", cancel: t.status === "pending" ? "Proposition retirée" : "Échange annulé", done: "Merci ! Confirmation enregistrée ✓" }[act] || "OK");
      }
      await loadTrades();
    }catch(e){ toast(Cloud.errText(e)); }
    if(Trade.tab === "propositions" && location.hash === ici){
      await renderProposals();
      // Ses actions redessinées (ex. « Échange fait » après « Accepter ») restent sous les yeux
      main().querySelector(`.trade[data-trade="${CSS.escape(id)}"] .trade-acts`)?.scrollIntoView({ block: "nearest" });
    }
  }

  // Contre-proposition : on repart des listes actuelles du partenaire si elles sont visibles,
  // sinon des cartes de la proposition reçue.
  async function counter(t, partner){
    const { give, receive } = C.tradeSides(t, me());
    let theirs = null;
    try{ theirs = await Cloud.api.getUserLists(partner.user_id); }catch(e){}
    const mineOffers = C.computeOffers(collection());
    const myWantsList = await myWants();
    let iGive, iGet;
    if(theirs){
      const m = C.matchLists({ offers: mineOffers, wants: myWantsList }, theirs);
      iGive = m.iGive; iGet = m.iGet;
    } else { iGive = []; iGet = []; }   // listes illisibles : la sélection reprise n'annonce aucune carte disparue
    const add = (list, cards) => { const ids = new Set(list.map(c => c.card_id)); cards.forEach(c => { if(!ids.has(c.card_id)){ list.push(c); ids.add(c.card_id); } }); };
    add(iGive, give.filter(c => mineOffers.some(o => o.card_id === c.card_id)));
    add(iGet, receive);
    openComposer({ partner, iGive, iGet, parent: t.id, incomplet: !theirs,
      preselect: { give: give.map(c => c.card_id).filter(id => iGive.some(c => c.card_id === id)), receive: receive.map(c => c.card_id) } });
  }

  updateInbox();
  // Si la page a été ouverte directement sur une adresse d'échange avant le chargement de ce fichier
  // (extensions déjà en cache), on l'affiche maintenant.
  const h0 = decodeURIComponent(location.hash.slice(1));
  if(h0 !== "echanges" && /^(echanges\/|u\/|p\/)/.test(h0)) route(h0);
  else if(h0 === "echanges" && view === "trades") renderTrades();
})();
