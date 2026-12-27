/* Cardfolio — « Prix en direct » : on passe la caméra au-dessus de ses cartes (une carte, une page de
 * classeur, une table) et le prix de chacune s'affiche dessus et la suit.
 *
 *  - Logique pure (texte d'une étiquette, carte la plus chère, valeur de la séance, passage des coordonnées
 *    de la vidéo à l'écran) : testée sous Node (tests/direct.test.js).
 *  - Interface : branchée sur le scanner d'index.html (même caméra, même fenêtre). La reconnaissance se fait
 *    à l'image, dans un Web Worker (js/vision.js) ; seuls les prix viennent de TCGdex. Aucune image n'est envoyée.
 */
"use strict";
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioDirect = api;
})(typeof self !== "undefined" ? self : this, function () {
  const known = (v) => typeof v === "number" && isFinite(v) && v > 0;
  // Étiquette d'une carte : {text, short (posée sur l'image, plus courte), value, range}. prices : prix de chaque réédition possible, la plus probable en premier
  // (undefined = pas encore reçu, null = pas de prix). Même illustration, prix différents : on donne la
  // fourchette au lieu d'un chiffre peut-être faux.
  function priceTag(prices, fmt) {
    const l = prices || [];
    if (!l.length || l.some((p) => p === undefined)) return { text: "…", short: "…", value: null, range: false };
    const ok = l.filter(known);
    if (!ok.length) return { text: "—", short: "—", value: null, range: false };
    const lo = Math.min(...ok), hi = Math.max(...ok);
    // écart négligeable (moins de 20 centimes, ou de 15 %) : une seule valeur, la plus prudente
    if (hi - lo < 0.2 || hi / lo < 1.15) return { text: fmt(lo), short: fmt(lo), value: lo, range: false };
    return { text: `${fmt(lo).replace(/\s*€$/, "")} – ${fmt(hi)}`, short: `dès ${fmt(lo)}`, value: lo, range: true };
  }
  // Clé de la carte la plus chère à l'écran (mise en valeur), s'il y en a au moins deux avec un prix
  function topKey(items) {
    const l = (items || []).filter((x) => known(x.value));
    if (l.length < 2) return null;
    const m = l.reduce((a, b) => (b.value > a.value ? b : a));
    return l.filter((x) => x.value === m.value).length > 1 ? null : m.key;
  }
  // « 9 cartes · 12,40 € » ; « dès » si une carte au moins n'a qu'une fourchette
  function summary(items, fmt) {
    const n = (items || []).length;
    if (!n) return "";
    const p = items.filter((x) => known(x.value)), sum = Math.round(p.reduce((a, x) => a + x.value, 0) * 100) / 100;
    return `${n} carte${n > 1 ? "s" : ""}${p.length ? ` · ${items.some((x) => x.range) ? "dès " : ""}${fmt(sum)}` : ""}`;
  }
  // La vidéo (vw × vh) remplit la vue (w × h) en « cover » : échelle et décalage
  function cover(vw, vh, w, h) {
    const k = Math.max(w / vw, h / vh);
    return { k, x: (w - vw * k) / 2, y: (h - vh * k) / 2 };
  }
  // Centre d'une étiquette de largeur w, ramené dans la vue (0..max) : coupée au bord, « 0,75 € » se lirait « 75 € »
  function keepIn(x, w, max) { return Math.max(w / 2 + 2, Math.min(max - w / 2 - 2, x)); }
  // Cartes vues pendant la séance : une ligne par carte, dans l'ordre d'arrivée (rien ne bouge sous le doigt).
  // Ligne : {n, id, ids (éditions encore possibles), all (celles
  // entre lesquelles l'utilisateur a choisi ; une lecture abandonnée n'y reste pas), picked (tranché par
  // l'utilisateur : choix d'édition ou ajout, l'image n'y change plus rien), added}.
  function session() {
    let rows = [], next = 1;
    const track = new Map(), removed = new Set();      // piste du suivi -> ligne ; cartes écartées par « × »
    const meet = (a, b) => a.some((x) => b.includes(x));
    // Deux lignes devenues la même carte n'en font plus qu'une ; celle qui est tranchée l'emporte
    function join(r, open) {
      if (r.ids.length > 1) return r;
      const o = rows.find((x) => x !== r && x.ids.length === 1 && x.id === r.id); if (!o) return r;
      const rank = (x) => (x.added ? 4 : 0) + (x.picked ? 2 : 0) + (x === open ? 1 : 0);
      const keep = rank(o) > rank(r) || (rank(o) === rank(r) && o.n < r.n) ? o : r, out = keep === o ? r : o;
      keep.added = keep.added || out.added; keep.picked = keep.picked || out.picked;
      out.all.forEach((x) => keep.all.add(x));
      for (const [k, x] of track) if (x === out) track.set(k, keep);
      rows = rows.filter((x) => x !== out); out.into = keep;      // une fiche ouverte sur `out` suit `keep`
      return keep;
    }
    return {
      rows: () => rows,
      row: (key) => track.get(key) || null,
      get: (n) => rows.find((x) => x.n === n) || null,
      // Carte suivie t {key, id, ids} ; open : ligne dont la fiche est ouverte ; live : pistes à l'écran.
      // Renvoie vrai si la liste change.
      note(t, open, live) {
        let r = track.get(t.key);
        const shared = (x) => [...track].some(([k, y]) => y === x && k !== t.key && live && live.has(k));
        if (!r) {
          const near = rows.filter((x) => meet(x.ids, t.ids));
          // carte tranchée, sortie du champ puis revue : même si l'image hésite autrement, le choix tient
          r = near.find((x) => x.picked) || near[0] || rows.find((x) => x.picked && meet([...x.all], t.ids) && !shared(x));
          if (!r) { r = { n: next++, id: t.id, ids: t.ids.slice(), all: new Set(t.ids), picked: false, added: false }; rows.push(r); track.set(t.key, r); return true; }
          track.set(t.key, r);
        }
        if (r.picked) return false;
        // fiche ouverte (ou deux exemplaires à l'écran) : un doute s'ajoute, l'identité affichée ne change jamais seule
        const wide = r === open || shared(r), ids = wide ? r.ids.concat(t.ids.filter((x) => !r.ids.includes(x))) : t.ids.slice();
        const id = wide ? r.id : t.id;
        if (id === r.id && ids.length === r.ids.length && ids.every((x) => r.ids.includes(x))) return false;
        r.id = id; r.ids = ids; r.all = new Set(ids); join(r, open);
        return true;
      },
      // Édition choisie : renvoie la ligne qui reste (fusionnée si la carte était déjà dans la liste)
      pick(r, id) { r.all = new Set(r.ids.concat(id)); r.id = id; r.ids = [id]; r.picked = true; return join(r, r); },
      // Mauvaise édition choisie : on repose la question
      unpick(r) { r.picked = false; r.ids = [...r.all]; },
      // Mauvaise reconnaissance : ni cette carte ni ses rééditions ne reviennent. Renvoie les pistes à oublier
      drop(r) {
        r.all.forEach((x) => removed.add(x)); rows = rows.filter((x) => x !== r);
        const keys = [...track].filter(([, x]) => x === r).map(([k]) => k); keys.forEach((k) => track.delete(k));
        return keys;
      },
      refused: (f) => removed.has(f.id) || (f.alts || []).some((a) => removed.has(a.id)),
      keys: (r) => [...track].filter(([, x]) => x === r).map(([k]) => k),
      clear() { rows = []; track.clear(); removed.clear(); },
    };
  }
  // « Tout ajouter » : seulement les cartes sûres et nouvelles. Édition à choisir : pas devinée. Déjà possédée :
  // la revoir en feuilletant son classeur n'est pas en avoir une de plus (l'ajout d'un double reste un geste à part).
  function toAdd(list, isOwned) { const vus = new Set();
    return (list || []).filter((x) => !x.added && x.ids.length === 1 && !isOwned(x.id) && !vus.has(x.id) && vus.add(x.id)); }
  return { priceTag, topKey, summary, cover, keepIn, session, toAdd };
});

/* ================= Partie navigateur ================= */
(function () {
  if (typeof document === "undefined" || !window.CardfolioDirect || !window.CardfolioVision) return;
  const D = window.CardfolioDirect, V = window.CardfolioVision;
  const MAX_SIDE = 640, SMALL = 160, BUDGET = 260;
  const INDEX_URL = new URL("data/card-prints.bin", document.baseURI).href;
  const st = { on: false, worker: null, ready: false, busy: false, failed: "", trk: V.tracker(), prev: null, moves: [], job: 0, sent: null,
    cancel: null, disp: new Map(), info: new Map(), ses: D.session(), open: null, W: 0, H: 0, key: "" };
  const $s = (q) => sdlg.querySelector(q);
  const ICO = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.8" cy="7.8" r="1.3"/></svg>`;

  /* --- Reconnaissance en tâche de fond --- */
  function boot() {
    if (st.worker) return;
    st.failed = ""; st.ready = false;
    try { st.worker = new Worker("js/vision.js"); }
    catch (e) { fail(); return; }
    st.worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { st.ready = true; status(); }
      else if (m.type === "error") fail();
      else if (m.type === "found") result(m);
    };
    st.worker.onerror = fail;
    st.worker.postMessage({ type: "init", url: INDEX_URL });
  }
  function fail() {
    st.worker?.terminate(); st.worker = null; st.ready = false; st.busy = false;
    st.failed = "Catalogue des cartes non chargé : vérifie ta connexion, puis rouvre « Prix en direct ».";
    status();
  }
  function result(m) {
    st.busy = false;
    if (!st.on || !st.sent || m.id !== st.sent.id) return;      // séance quittée ou image coupée entre-temps
    // L'image analysée a quelques dixièmes de seconde : on lui applique le mouvement de caméra depuis
    const found = m.found.filter((f) => !st.ses.refused(f)).map((f) => ({ ...f, q: st.moves.reduce((q, mv) => V.shiftQuad(q, mv, st.W, st.H), f.q) }));
    st.trk.merge(found, st.W, st.H, st.sent.known, performance.now());
    st.sent = null;
  }

  /* --- À chaque image de la caméra --- */
  const big = document.createElement("canvas"), mini = document.createElement("canvas");
  function frame() {
    if (!st.on) return;
    const video = $s("video");
    if (video && video.videoWidth && video.readyState >= 2 && !document.hidden) {
      const vw = video.videoWidth, vh = video.videoHeight, k = Math.min(1, MAX_SIDE / Math.max(vw, vh));
      const W = Math.round(vw * k), H = Math.round(vh * k), sh = Math.round(SMALL * H / W);
      if (W !== st.W || H !== st.H) {      // téléphone tourné : on repart de zéro
        st.W = W; st.H = H; reset();
        big.width = W; big.height = H; mini.width = SMALL; mini.height = sh;
      }
      const g = mini.getContext("2d", { willReadFrequently: true });
      g.drawImage(video, 0, 0, SMALL, sh);
      const L = V.levels(V.small(g.getImageData(0, 0, SMALL, sh), SMALL));
      if (st.prev) {
        const mv = V.motion(st.prev, L, box());
        if (mv) {
          st.trk.move(mv, W, H); if (st.sent) st.moves.push(mv);
          for (const [key, q] of st.disp) st.disp.set(key, V.shiftQuad(q, mv, W, H));
        } else reset();
      }
      st.prev = L;
      if (st.ready && !st.busy) {
        const b = big.getContext("2d", { willReadFrequently: true });
        b.drawImage(video, 0, 0, W, H);
        const im = b.getImageData(0, 0, W, H), known = st.trk.known(performance.now());
        st.busy = true; st.moves = []; st.sent = { id: ++st.job, known };
        st.worker.postMessage({ type: "frame", id: st.job, w: W, h: H, known, budget: BUDGET, data: im.data.buffer }, [im.data.buffer]);
      }
      draw();
    }
    next();
  }
  function next() {
    const v = $s("video");
    // une image de caméra = un calcul ; à défaut (Firefox ancien), à chaque rafraîchissement de l'écran
    if (v && v.requestVideoFrameCallback && !v.paused) { const k = v.requestVideoFrameCallback(frame); st.cancel = () => v.cancelVideoFrameCallback(k); }
    else { const k = requestAnimationFrame(frame); st.cancel = () => cancelAnimationFrame(k); }
  }
  function reset() { st.trk.clear(); st.sent = null; st.moves = []; st.prev = null; st.disp.clear(); }
  // Zone des cartes suivies : le décor autour (main, table) peut bouger autrement
  function box() {
    const l = st.trk.all(); if (!l.length) return null;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const t of l) for (const p of t.q) { x0 = Math.min(x0, p[0] / st.W); x1 = Math.max(x1, p[0] / st.W); y0 = Math.min(y0, p[1] / st.H); y1 = Math.max(y1, p[1] / st.H); }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(1, x1); y1 = Math.min(1, y1);
    return x1 - x0 < 0.12 || y1 - y0 < 0.12 ? null : { x0, y0, x1, y1 };
  }

  /* --- Fiche et prix (TCGdex), une seule demande par carte --- */
  const queue = []; let running = 0;
  function need(id) {
    const x = st.info.get(id);
    if (x && !(x.error && Date.now() - x.t > 8000)) return x;
    const m = ownedMeta[id], n = { id, name: x?.name || m?.name || "", card: null, price: priceFresh(id) || (owned[id] && prices[id]) ? refPrice(id) : x?.price, t: Date.now() };
    st.info.set(id, n); queue.push(n); pump();
    return n;
  }
  function pump() {
    while (running < 6 && queue.length) { running++; load(queue.shift()).finally(() => { running--; renderList(); renderCard(); pump(); }); }
  }
  async function load(x) {
    try {
      const c = await getCard(x.id);
      x.card = { ...c, setId: idSet(x.id) }; x.name = c.name;
      if (!priceFresh(x.id)) await priceFromCard(c, x.id);
      x.price = refPrice(x.id);
    } catch (e) { x.error = true; x.t = Date.now(); if (x.price === undefined) x.price = refPrice(x.id); }   // null : « — », nouvel essai dans 8 s
  }
  const setLabel = (id) => (typeof SUBSETS !== "undefined" && SUBSETS[idSet(id)]?.name) || briefSet(idSet(id))?.name || idSet(id);
  const pricesOf = (ids) => ids.map((id) => need(id).price);

  /* --- Contours et étiquettes posés sur l'image --- */
  function draw() {
    const layer = $s(".dx-layer"), view = $s(".scan-view"); if (!layer || !view) return;
    const c = D.cover(st.W, st.H, view.clientWidth, view.clientHeight);
    const seenIn = (q) => { const m = V.centre(q), x = m[0] * c.k + c.x, y = m[1] * c.k + c.y; return x > 0 && y > 0 && x < view.clientWidth && y < view.clientHeight; };
    // une carte filmée mais hors du cadre visible n'a pas d'étiquette et ne compte pas
    const on = st.trk.cards().filter((t) => seenIn(t.q)), keys = new Set(on.map((t) => t.key));
    let news = false;
    const cards = on.map((t) => {
      news = st.ses.note({ key: t.key, id: t.id, ids: t.picked ? [t.id] : t.alts }, st.open, keys) || news;
      const row = st.ses.row(t.key);
      if (row.picked && !(t.picked && t.id === row.id)) { st.trk.pick(t.key, row.id); t = { ...t, id: row.id, picked: true }; }
      const ids = t.picked ? [t.id] : t.alts;
      return { ...t, ids, name: need(t.id).name, ...D.priceTag(pricesOf(ids), fmtEur) };
    });
    while (st.open?.into) st.open = st.open.into;
    if (news) { renderList(); renderCard(); }
    const top = D.topKey(cards), live = new Set();
    for (const t of cards) {
      live.add(t.key);
      const old = st.disp.get(t.key);      // les petites corrections de cadrage se font en douceur
      const q = old ? t.q.map((p, i) => [old[i][0] + (p[0] - old[i][0]) * 0.35, old[i][1] + (p[1] - old[i][1]) * 0.35]) : t.q;
      st.disp.set(t.key, q);
      let el = layer.querySelector(`[data-dx="${t.key}"]`), pg = layer.querySelector(`[data-dxq="${t.key}"]`);
      if (!el) {
        el = document.createElement("button"); el.type = "button"; el.className = "dx-tag"; el.dataset.dx = t.key;
        layer.appendChild(el);
        pg = document.createElementNS("http://www.w3.org/2000/svg", "polygon"); pg.setAttribute("data-dxq", t.key);
        layer.querySelector("svg").appendChild(pg);
      }
      const best = t.key === top;
      if (el.textContent !== t.short || el.classList.contains("top") !== best || !el._w) { el.textContent = t.short; el.classList.toggle("top", best); el._w = el.offsetWidth; el._h = el.offsetHeight; }
      const label = `${t.name || "Carte reconnue"} : ${t.text === "…" ? "prix en cours" : t.text === "—" ? "pas de prix" : t.text}`;
      if (el.getAttribute("aria-label") !== label) el.setAttribute("aria-label", label);
      pg.classList.toggle("top", best);
      const pts = q.map((p) => [p[0] * c.k + c.x, p[1] * c.k + c.y]), m = V.centre(pts);
      pg.setAttribute("points", pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "));
      el.style.transform = `translate(-50%,-50%) translate(${D.keepIn(m[0], el._w, view.clientWidth).toFixed(1)}px,${D.keepIn(m[1], el._h, view.clientHeight).toFixed(1)}px)`;
    }
    layer.querySelectorAll("[data-dx],[data-dxq]").forEach((n) => { if (!live.has(+(n.dataset.dx || n.getAttribute("data-dxq")))) n.remove(); });
    for (const k of st.disp.keys()) if (!live.has(k)) st.disp.delete(k);
    st.shown = cards; status();
  }
  function status() {
    if (!st.on) return;
    const msg = st.failed || (!st.ready ? "Chargement du catalogue des cartes…"
      : D.summary(st.shown, fmtEur) || "Passe la caméra au-dessus de tes cartes");
    if ($s(".scan-msg")?.textContent !== msg) scanStatus(msg);
  }

  /* --- Cartes vues pendant la séance --- */
  const rows = () => st.ses.rows().map((x) => ({ ...x, ...D.priceTag(pricesOf(x.ids), fmtEur) }));
  // Réécrit un bloc seulement s'il change (un toucher en cours ne perd pas son bouton) et rend le focus au même bouton,
  // sinon à sa ligne : jamais à un autre bouton, qu'une 2e pression sur Entrée déclencherait (« × » après « Je l'ai »)
  function put(el, html) {
    if (el._html === html) return;
    const a = el.contains(document.activeElement) ? document.activeElement : null, n = a?.closest("[data-n]")?.dataset.n;
    const attr = a && [...a.attributes].find((x) => x.name.startsWith("data-dx"));
    el._html = html; el.innerHTML = html;
    if (!a) return;
    const zone = (n && el.querySelector(`[data-n="${n}"]`)) || el;
    ((attr && [...zone.querySelectorAll(`[${attr.name}]`)].find((x) => !x.disabled && x.getAttribute(attr.name) === attr.value)) || zone).focus({ preventScroll: true });
  }
  const thumb = (id) => imgOf(id, need(id).card?.image)?.s || "";
  let sched = 0;
  function renderList() { if (!sched) sched = requestAnimationFrame(() => { sched = 0; paintList(); }); }
  function paintList() {
    const el = $s(".dx-seen"); if (!el || !st.on) return;
    const l = rows();
    if (!l.length) { put(el, `<p class="sub">Les cartes reconnues s'affichent ici. Tu choisis ensuite celles à ajouter à ta collection.</p>`); return; }
    const k = ready().length;      // bouton toujours présent : son apparition décalerait la liste sous le doigt
    put(el, `<p class="dx-sum">Vu pendant la séance : <b>${esc(D.summary(l, fmtEur))}</b></p>
      <button type="button" class="btn primary" data-dx-all ${k ? "" : "disabled"}>${k > 1 ? `＋ Ajouter les ${k} nouvelles cartes` : k ? "＋ Ajouter la nouvelle carte" : "Aucune nouvelle carte à ajouter"}</button>
      <ul class="ls-list">${l.map((x) => { const i = need(x.id); return `<li data-n="${x.n}" tabindex="-1"><img src="${esc(thumb(x.id))}" alt="" onerror="this.style.visibility='hidden'">
        <div class="ls-txt"><b>${esc(i.name || "…")}</b><span>${x.ids.length > 1 ? "Plusieurs éditions possibles" : i.error && !i.card ? "Fiche non chargée : vérifie ta connexion" : `${owned[x.id] && !x.added ? `Déjà ×${qty(x.id)} · ` : ""}${esc(setLabel(x.id))} · n° ${esc(i.card?.localId || x.id.split("-").pop())}`}</span></div>
        <b class="ls-price">${esc(x.text)}</b>
        ${x.added ? `<span class="ls-ok">✓ Ajoutée</span>` : x.ids.length === 1 && !owned[x.id] && i.card
          ? `<button type="button" class="btn" data-dx-quick="${esc(x.id)}" aria-label="Ajouter ${esc(i.name)} à ma collection">＋ Je l'ai</button>`
          : `<button type="button" class="btn" data-dx-see="${esc(x.id)}" aria-label="${x.ids.length > 1 ? "Choisir l'édition de" : "Voir"} ${esc(i.name || "la carte")}">${x.ids.length > 1 ? "Choisir" : "Voir"}</button>`}
        <button type="button" class="ls-del" data-dx-del="${esc(x.id)}" aria-label="Retirer ${esc(i.name || "la carte")} de la liste" title="Pas la bonne carte ? Retirer">×</button></li>`; }).join("")}</ul>`);
  }

  const ready = () => D.toAdd(st.ses.rows(), (id) => !!owned[id] || !need(id).card);
  function addSeen(x) {
    const c = need(x.id).card; if (!c || x.added || x.ids.length > 1) return null;   // édition à choisir : jamais devinée
    markScanned(c); scan.added++; x.added = true; x.picked = true;
    window.track?.("scan_success", { set: c.setId, live: true });
    return c;
  }

  /* --- Une carte touchée : détail, choix de l'édition, ajout --- */
  function openRow(x, focus) { st.open = x; renderCard(); const b = $s(".dx-card"); b?.scrollIntoView({ block: "nearest" }); if (focus) b?.focus({ preventScroll: true }); }
  function renderCard() {
    const el = $s(".dx-card"); if (!el) return;
    const x = st.open; if (!x) { el.hidden = true; el.innerHTML = el._html = ""; return; }
    const id = x.id, i = need(id), many = x.ids.length > 1, p = D.priceTag([i.price], fmtEur), n = owned[id] ? qty(id) : 0;
    el.hidden = false;
    put(el, `${many ? `<p class="dx-ask"><b>Quelle édition ?</b> L'illustration est la même : regarde le numéro en bas de ta carte.</p>
      <div class="dx-alts">${x.ids.map((a) => { const j = need(a); return `<button type="button" data-dx-pick="${esc(a)}">${thumb(a) ? `<img src="${esc(thumb(a))}" alt="" onerror="this.style.visibility='hidden'">` : ""}<b>${esc(D.priceTag([j.price], fmtEur).text)}</b><span>${esc(setLabel(a))}<br>n° ${esc(j.card?.localId || a.split("-").pop())}</span></button>`; }).join("")}</div>`
      : `<div class="dx-one"><img src="${esc(thumb(id))}" alt="" onerror="this.style.visibility='hidden'"><div><h3>${esc(i.name || "…")}</h3>
        <p class="sub">${esc(setLabel(id))} · n° ${esc(i.card?.localId || id.split("-").pop())}</p><b class="dx-price">${esc(p.text)}</b>
        <p class="sub">${n ? `Déjà dans ta collection ×${n}` : "Pas encore dans ta collection"}</p></div></div>`}
      <div class="dx-acts">${many ? "" : x.added ? `<span class="ls-ok">✓ Ajoutée</span>` : `<button type="button" class="btn primary" data-dx-add="${esc(id)}" ${i.card ? "" : "disabled"}>＋ ${n ? "Ajouter un exemplaire" : "Je l'ai"}</button>`}
      ${!many && !x.added && x.picked && x.all.size > 1 ? `<button type="button" class="btn" data-dx-change>Changer d'édition</button>` : ""}
      <button type="button" class="btn" data-dx-shut>Fermer la fiche</button></div>`);
  }

  /* --- Entrée / sortie --- */
  function start() {
    if (st.on) return;
    if (!scan.stream) { toast("« Prix en direct » a besoin de la caméra."); return; }
    st.on = true; scan.paused = true; clearTimeout(scan.timer);
    st.W = st.H = 0; reset(); st.ses.clear(); st.open = null; st.shown = [];
    $s(".scan").classList.add("direct"); $s(".scan-out").innerHTML = "";
    $s(".scan h2").textContent = "Prix en direct";
    $s(".scan .sub").textContent = "Une carte, une page de classeur, une table : le prix s'affiche sur chaque carte.";
    $s(".scan-view").insertAdjacentHTML("beforeend", `<div class="dx-layer"><svg aria-hidden="true"></svg></div>`);
    $s(".scan-view").insertAdjacentHTML("afterend", `<div class="dx-panel"><div class="dx-card" tabindex="-1" role="group" aria-label="Fiche de la carte" hidden></div><div class="dx-seen" tabindex="-1"></div>
      <button type="button" class="btn" data-dx-off>Quitter les prix en direct</button></div>`);
    boot(); renderList(); status(); awake(true); next();
  }
  function stop() {
    if (!st.on) return;
    halt();
    $s(".scan")?.classList.remove("direct"); $s(".dx-layer")?.remove(); $s(".dx-panel")?.remove();
    $s(".scan h2").textContent = "Scanner une carte";
    $s(".scan .sub").textContent = "Remplis le cadre avec la carte, à plat et bien éclairée. Tu confirmes avant l'ajout.";
    resumeScan(); $s("#scanDirect")?.focus();
  }
  function halt() {
    st.on = false; st.cancel?.(); st.cancel = null;
    awake(false); reset();
  }
  // Fenêtre fermée : le catalogue (≈ 8 Mo en mémoire) est libéré
  function closed() { if (st.on) halt(); st.worker?.terminate(); st.worker = null; st.ready = st.busy = false; queue.length = 0; st.info.clear(); st.ses.clear(); st.open = null; }
  function attach() {
    if (typeof Worker === "undefined") return;
    $s(".scan-tools")?.insertAdjacentHTML("afterbegin", `<button type="button" class="btn primary" id="scanDirect" title="Le prix s'affiche sur chaque carte filmée">${ICO}Prix en direct</button>`);
  }
  let lock = null;
  async function awake(on) {
    try {
      if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); if (!st.on) awake(false); }
      else if (!on && lock) { const l = lock; lock = null; await l.release(); }
    } catch (e) { lock = null; }
  }
  document.addEventListener("visibilitychange", () => { if (st.on && !document.hidden) { lock = null; awake(true); st.prev = null; } });

  sdlg.addEventListener("click", (e) => {
    const t = e.target, li = t.closest(".dx-seen [data-n]"), line = li && st.ses.get(+li.dataset.n);
    if (t.closest("#scanDirect")) { start(); return; }
    if (!st.on) return;
    if (t.closest("[data-dx-off]")) { stop(); return; }
    const tag = t.closest("[data-dx]");
    if (tag) { const x = st.ses.row(+tag.dataset.dx); if (x) openRow(x); return; }
    if (t.closest("[data-dx-see]")) { if (line) openRow(line, true); return; }
    const pk = t.closest("[data-dx-pick]");
    if (pk && st.open) { const x = st.open = st.ses.pick(st.open, pk.dataset.dxPick); for (const k of st.ses.keys(x)) st.trk.pick(k, x.id); renderCard(); renderList(); $s(".dx-card")?.focus({ preventScroll: true }); return; }
    if (t.closest("[data-dx-change]") && st.open) { for (const k of st.ses.keys(st.open)) st.trk.pick(k, null); st.ses.unpick(st.open); renderCard(); renderList(); $s(".dx-card")?.focus({ preventScroll: true }); return; }
    const add = t.closest("[data-dx-add]");
    if (add && st.open) {
      const x = st.open, c = x.id === add.dataset.dxAdd && addSeen(x);
      // la carte affichée, et elle seule
      if (!c) return;
      const n = qty(x.id);
      toast(n > 1 ? `${c.name} : exemplaire ajouté, tu en as ${n} ✓` : `${c.name} ajoutée à ta collection ✓`);
      renderCard(); renderList(); $s("[data-dx-shut]")?.focus(); return;
    }
    const quick = t.closest("[data-dx-quick]");
    if (quick) {
      const c = line && line.id === quick.dataset.dxQuick && addSeen(line); if (!c) return;
      toast(`${c.name} ajoutée à ta collection ✓`); renderCard(); renderList(); return;
    }
    if (t.closest("[data-dx-all]")) {
      const n = ready().filter((x) => addSeen(x)).length, reste = st.ses.rows().filter((x) => !x.added && x.ids.length > 1).length;
      toast(`${n} carte${n > 1 ? "s" : ""} ajoutée${n > 1 ? "s" : ""} à ta collection ✓${reste ? ` Il reste ${reste} édition${reste > 1 ? "s" : ""} à choisir.` : ""}`, 3500);
      renderCard(); renderList(); return;
    }
    if (t.closest("[data-dx-shut]")) { st.open = null; renderCard(); return; }
    if (t.closest("[data-dx-del]") && line) {      // mauvaise reconnaissance : elle ne revient pas pendant cette séance
      for (const k of st.ses.drop(line)) st.trk.drop(k);
      if (st.open === line) { st.open = null; renderCard(); }
      renderList();
    }
  });
  sdlg.addEventListener("close", closed);

  const css = document.createElement("style");
  css.textContent = `
#scanDirect{flex:1 1 100%;display:inline-flex;align-items:center;justify-content:center;gap:8px}
.scan-view[hidden]~.scan-tools #scanDirect,.scan.live #scanDirect{display:none}
.scan.direct .scan-tools,.scan.direct .scan-manual,.scan.direct .scan-frame,.scan.direct .scan-out{display:none}
.scan.direct .scan-view{max-height:66vh}
.scan.direct .scan-msg{font-weight:700;z-index:3;pointer-events:none}
.dx-layer{position:absolute;inset:0;overflow:hidden}
.dx-layer svg{position:absolute;inset:0;width:100%;height:100%}
.dx-layer polygon{fill:none;stroke:rgba(255,255,255,.9);stroke-width:2;stroke-linejoin:round}
.dx-layer polygon.top{stroke:#2fe06d;stroke-width:4}
.dx-tag{position:absolute;left:0;top:0;border:0;border-radius:9px;padding:5px 9px;background:rgba(12,16,20,.9);color:#fff;font:800 14px/1.2 var(--f-display);white-space:nowrap;cursor:pointer;will-change:transform}
.dx-tag::before{content:"";position:absolute;inset:-10px -6px}
.dx-tag.top{background:#2fe06d;color:#06200f;font-size:17px;padding:7px 12px;border-radius:999px;z-index:2}
.dx-panel [tabindex="-1"]:focus{outline:none}.dx-panel [tabindex="-1"]:focus-visible{outline:2px solid var(--gold)}
.dx-panel{display:flex;flex-direction:column;gap:10px}
.dx-sum{margin:0;font-size:14px}
.dx-card{background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:12px}
.dx-one{display:grid;grid-template-columns:84px minmax(0,1fr);gap:12px}
.dx-one img{width:100%;aspect-ratio:63/88;object-fit:cover;border-radius:6px;background:var(--slot)}
.dx-one h3{margin:0;font:800 17px/1.2 var(--f-display)}
.dx-price{display:block;font:800 22px/1.3 var(--f-display)}
.dx-ask{margin:0 0 8px;font-size:13px}
.dx-alts{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.dx-alts button{flex:none;width:96px;border:1px solid var(--line);background:var(--surface);color:inherit;border-radius:8px;padding:5px;font-size:12px;line-height:1.25;cursor:pointer}
.dx-alts img{width:100%;aspect-ratio:63/88;object-fit:cover;border-radius:5px;display:block;background:var(--slot);margin-bottom:4px}
.dx-alts b{display:block;font-size:14px}
.dx-acts{display:flex;gap:8px;margin-top:10px;align-items:center;flex-wrap:wrap}
.dx-acts .btn{flex:1 1 auto}`;
  document.head.appendChild(css);

  window.DirectPrices = { attach, start, stop, get on() { return st.on; } };
})();
