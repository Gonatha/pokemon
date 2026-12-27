/* Cardfolio — scanner en continu : la caméra reste ouverte, chaque carte présentée est reconnue
 * toute seule, avec son prix et ses infos à l'écran et un petit « gling ». La séance peut être
 * filmée (image de la caméra + bandeau d'infos + son) et enregistrée sur l'appareil.
 *
 *  - Logique pure (choix du format vidéo, débit, nom du fichier, décision « carte reconnue »,
 *    anti-répétition, liste de la séance, géométrie et transparence du bandeau, notes du son) :
 *    aucune dépendance, testée sous Node (tests/live.test.js).
 *  - Interface (navigateur seulement) : branchée sur le scanner d'index.html (lecture OCR et
 *    recherche TCGdex inchangées). Tout se passe sur l'appareil : la vidéo n'est envoyée nulle part.
 *
 * Fonctionne dans le navigateur (window.CardfolioLive) et sous Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioLive = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ============ Enregistrement vidéo ============ */
  // Formats essayés dans l'ordre : MP4 (H.264) se lit partout — Windows, Mac, iPhone, Android,
  // logiciels de montage ; WebM (VP9, puis VP8) sinon (Firefox, anciens Chrome).
  const REC_TYPES = [
    "video/mp4;codecs=avc1.640028,mp4a.40.2",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  // isSupported : MediaRecorder.isTypeSupported. Renvoie {mime, ext} ou null (enregistrement impossible).
  function pickRecording(isSupported) {
    if (typeof isSupported !== "function") return null;
    for (const mime of REC_TYPES) {
      let ok = false;
      try { ok = !!isSupported(mime); } catch (e) { ok = false; }
      if (ok) return { mime, ext: mime.startsWith("video/mp4") ? "mp4" : "webm" };
    }
    return null;
  }
  // Débit vidéo pour une bonne qualité : ≈ 0,15 bit par pixel et par image (1080p à 30 i/s ≈ 9,3 Mb/s),
  // borné entre 3 et 20 Mb/s (assez pour les petits textes des cartes, sans fichiers démesurés).
  const MIN_BPS = 3e6, MAX_BPS = 20e6;
  function recordingBitrate(w, h, fps) {
    const px = Math.max(0, +w || 0) * Math.max(0, +h || 0);
    const f = Math.min(60, Math.max(15, +fps || 30));
    return Math.round(Math.min(MAX_BPS, Math.max(MIN_BPS, px * f * 0.15)));
  }
  // Au-delà, l'enregistrement s'arrête tout seul : la vidéo est gardée en mémoire jusqu'au téléchargement
  // (≈ 20 min en 1080p), et un téléphone qui manque de mémoire fermerait la page — tout serait perdu.
  const MAX_BYTES = 1.5e9;
  const pad2 = n => String(n).padStart(2, "0");
  // « pokeclat-scan-2026-12-21-14h05.mp4 » (heure locale)
  function recordingName(date, ext) {
    const d = date instanceof Date && !isNaN(date) ? date : new Date();
    const e = /^[a-z0-9]{2,4}$/.test(ext || "") ? ext : "webm";
    return `pokeclat-scan-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}-${pad2(d.getHours())}h${pad2(d.getMinutes())}.${e}`;
  }
  // Durée « 0:07 », « 12:34 », « 1:02:03 »
  function fmtClock(ms) {
    const s = Math.max(0, Math.floor((+ms || 0) / 1000));
    const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = s % 60;
    return h ? `${h}:${pad2(m)}:${pad2(r)}` : `${m}:${pad2(r)}`;
  }
  // Taille « 850 Ko », « 12,3 Mo », « 1,4 Go »
  function fmtSize(bytes) {
    const b = Math.max(0, +bytes || 0);
    const fr = (v, d) => v.toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d });
    if (b < 1e6) return `${b ? Math.max(1, Math.round(b / 1e3)) : 0} Ko`;
    if (b < 1e9) return `${fr(b / 1e6, b < 1e8 ? 1 : 0)} Mo`;
    return `${fr(b / 1e9, 1)} Go`;
  }

  /* ============ Reconnaissance en continu ============ */
  // cands : candidates de findCards (meilleure en premier, avec score) ; votes : {id: nombre d'images
  // où elle est arrivée en tête}. En continu, personne ne confirme chaque carte : on n'annonce que si
  // le résultat est net (une seule candidate, ou 30 points d'avance), ou la même carte en tête sur deux
  // images. Jamais « au bout de 4 essais » comme le scanner classique, qui, lui, demande confirmation.
  const CLEAR_GAP = 30;
  function verdict(cands, votes) {
    if (!Array.isArray(cands) || !cands.length || !cands[0]) return "none";
    const top = cands[0];
    if (cands.length < 2 || (top.score || 0) - (cands[1].score || 0) >= CLEAR_GAP) return "hit";
    return ((votes && votes[top.id]) || 0) >= 2 ? "hit" : "wait";
  }
  // Anti-répétition : une carte gardée devant la caméra est relue sans cesse — on ne l'annonce qu'une
  // fois. Elle redevient « nouvelle » si on ne l'a plus vue depuis `forget` ms (ex. un 2ᵉ exemplaire).
  // seen : {id: dernier instant vu}, mis à jour. Renvoie vrai s'il faut annoncer la carte.
  const FORGET_MS = 8000;
  function spot(seen, id, now, forget) {
    if (!seen || !id) return false;
    const f = forget == null ? FORGET_MS : forget;
    const last = Object.prototype.hasOwnProperty.call(seen, id) ? seen[id] : null;
    seen[id] = now;
    return last == null || now - last > f;
  }
  // Liste de la séance : la plus récente en tête, une ligne par carte (compteur `n` si revue), bornée.
  const MAX_LIST = 200;
  function addSeen(list, entry) {
    const out = (Array.isArray(list) ? list : []).filter(x => x && x.id !== entry.id);
    const prev = (list || []).find(x => x && x.id === entry.id);
    out.unshift({ ...(prev || {}), ...entry, n: ((prev && prev.n) || 0) + 1, added: !!(prev && prev.added) });
    return out.slice(0, MAX_LIST);
  }
  // Valeur des cartes vues (une fois chacune) : {sum, priced} — `priced` = nombre de cartes ayant un prix
  function seenValue(list) {
    let sum = 0, priced = 0;
    for (const x of list || []) if (x && typeof x.price === "number" && isFinite(x.price) && x.price > 0) { sum += x.price; priced++; }
    return { sum: Math.round(sum * 100) / 100, priced };
  }

  /* ============ Bandeau d'infos ============ */
  // Textes du bandeau. e : {name, set, num, total, rarity, price, owned (nombre d'exemplaires)}.
  // fmt : formatage du prix (fmtEur de l'app). Prix inconnu (undefined) = « … », sans prix (null) = « — ».
  function cardLines(e, fmt) {
    const f = typeof fmt === "function" ? fmt : v => String(v);
    const num = e.num ? `n° ${e.num}${e.total ? "/" + e.total : ""}` : "";
    return {
      title: String(e.name || ""),
      meta: [e.set, num, e.rarity].filter(Boolean).join(" · "),
      price: e.price === undefined ? "…" : typeof e.price === "number" && e.price > 0 ? f(e.price) : "—",
      badge: e.owned > 0 ? `Déjà dans ta collection ×${e.owned}` : "Nouvelle !",
      isNew: !(e.owned > 0),
    };
  }
  // Transparence du bandeau selon le temps écoulé depuis que la carte a été vue pour la dernière fois :
  // apparition rapide, reste affiché tant que la carte est devant la caméra, puis s'efface.
  const HUD_IN = 150, HUD_HOLD = 4000, HUD_OUT = 600;
  function hudAlpha(sinceShown, sinceSeen) {
    const a = Math.min(1, Math.max(0, sinceShown / HUD_IN));
    const s = Math.max(0, sinceSeen);
    const b = s <= HUD_HOLD ? 1 : Math.max(0, 1 - (s - HUD_HOLD) / HUD_OUT);
    return Math.round(Math.min(a, b) * 1000) / 1000;
  }
  // Géométrie du bandeau dessiné dans la vidéo enregistrée (en pixels de la vidéo) : en bas, sur toute la
  // largeur, proportionné au petit côté (lisible en paysage comme en portrait).
  function hudLayout(w, h) {
    const m = Math.max(1, Math.min(w, h));
    const pad = Math.round(m * 0.03);
    const band = Math.round(m * 0.22);
    const y = h - band - pad;
    const thumbH = band - 2 * pad, thumbW = Math.round(thumbH * 63 / 88);
    const textX = pad * 2 + thumbW + pad;
    return {
      band: { x: pad, y, w: w - 2 * pad, h: band, r: Math.round(pad * 0.8) },
      thumb: { x: pad * 2, y: y + pad, w: thumbW, h: thumbH },
      textX, textW: Math.max(0, w - pad - textX - pad),
      title: Math.round(band * 0.2), meta: Math.round(band * 0.12), price: Math.round(band * 0.24), badge: Math.round(band * 0.11),
      mark: { x: pad, y: pad, size: Math.round(m * 0.035) },
    };
  }
  // Le « gling » : deux notes claires (sol puis do aigus) et leurs harmoniques, qui s'éteignent vite.
  // {f: fréquence (Hz), at: départ (s), dur: durée (s), gain}
  function glingNotes() {
    return [
      { f: 1567.98, at: 0, dur: 0.45, gain: 0.22 },
      { f: 3135.96, at: 0, dur: 0.25, gain: 0.05 },
      { f: 2093.0, at: 0.085, dur: 0.7, gain: 0.26 },
      { f: 4186.01, at: 0.085, dur: 0.35, gain: 0.06 },
    ];
  }

  return {
    REC_TYPES, pickRecording, MIN_BPS, MAX_BPS, recordingBitrate, MAX_BYTES, recordingName, fmtClock, fmtSize,
    CLEAR_GAP, verdict, FORGET_MS, spot, MAX_LIST, addSeen, seenValue,
    cardLines, HUD_IN, HUD_HOLD, HUD_OUT, hudAlpha, hudLayout, glingNotes,
  };
});

/* ============ Interface (navigateur seulement) ============ */
// S'appuie sur le scanner d'index.html (variables globales du script principal : sdlg, scan, scanStatus,
// resumeScan, markScanned, fetchPrice, refPrice, briefSet, imgOf, owned, qty, LS, toast, fmtEur…).
(function () {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined" || !window.CardfolioLive) return;
  const L = window.CardfolioLive;
  const enc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = v => (typeof fmtEur === "function" ? fmtEur(v) : v.toFixed(2) + " €");
  const now = () => performance.now();
  const ICO = {
    live: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h3l2-2h4l2 2h3a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.5"/></svg>`,
    rec: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="currentColor" stroke="none"/></svg>`,
    stop: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/></svg>`,
    bell: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/></svg>`,
    down: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>`,
    share: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>`,
  };

  // État de la séance (remis à zéro à chaque ouverture du scanner)
  const st = { on: false, seen: {}, list: [], hud: null, audio: null, wake: null };
  // Enregistrement en cours ou terminé
  const rec = { mr: null, chunks: [], bytes: 0, t0: 0, timer: 0, type: null, canvas: null, raf: 0, dest: null, blob: null, name: "", dur: 0, saved: false };
  const $s = sel => sdlg.querySelector(sel);

  /* --- Son --- */
  function audioCtx() {
    if (!st.audio) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { st.audio = new AC(); } catch (e) { return null; }
    }
    if (st.audio.state === "suspended") st.audio.resume().catch(() => {});
    return st.audio;
  }
  const soundOn = () => LS.get("pk.liveSound", true) !== false;
  function gling() {
    if (!soundOn()) return;
    const ctx = audioCtx(); if (!ctx) return;
    const t = ctx.currentTime + 0.01;
    for (const n of L.glingNotes()) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = n.f;
      g.gain.setValueAtTime(0.0001, t + n.at);
      g.gain.exponentialRampToValueAtTime(n.gain, t + n.at + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.dur);
      o.connect(g); g.connect(ctx.destination);
      if (rec.dest) g.connect(rec.dest);   // le son est aussi dans la vidéo
      o.start(t + n.at); o.stop(t + n.at + n.dur + 0.05);
    }
  }

  /* --- Écran allumé pendant la séance --- */
  async function keepAwake(on) {
    try {
      if (on && !st.wake && navigator.wakeLock) st.wake = await navigator.wakeLock.request("screen");
      if (!on && st.wake) { const w = st.wake; st.wake = null; await w.release(); }
    } catch (e) { st.wake = null; }
  }
  document.addEventListener("visibilitychange", () => { if (st.on && document.visibilityState === "visible") { st.wake = null; keepAwake(true); } });

  /* --- Fiche d'une carte reconnue --- */
  function setLabel(c) {
    const b = briefSet(c.setId);
    return (typeof SUBSETS !== "undefined" && SUBSETS[c.setId]?.name) || b?.name || c.setId;
  }
  function entryOf(c) {
    const total = briefSet(c.setId)?.cardCount?.official;
    const im = imgOf(c.id, c.image);
    const p = typeof priceFresh === "function" && priceFresh(c.id) ? refPrice(c.id) : undefined;
    return { id: c.id, name: c.name, set: setLabel(c), setId: c.setId, num: c.localId, total: total || null,
      image: c.image || null, en: !!c.en, thumb: im?.s || "", big: im?.l || "", rarity: prices[c.id]?.r || null,
      price: p, owned: owned[c.id] ? qty(c.id) : 0, card: c };
  }
  const lines = e => L.cardLines({ ...e, owned: owned[e.id] ? qty(e.id) : 0 }, eur);

  // Image de la carte pour le bandeau filmé : demandée en CORS, sinon le canevas serait « sali »
  // et la vidéo enregistrée inutilisable. Une image refusée est simplement omise.
  const imgCache = new Map();
  function corsImg(url) {
    if (!url) return null;
    if (!imgCache.has(url)) {
      const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
      const box = { im, ok: false };
      im.onload = () => { box.ok = true; }; im.onerror = () => { box.ok = false; };
      im.src = url; imgCache.set(url, box);
      if (imgCache.size > 60) imgCache.delete(imgCache.keys().next().value);
    }
    return imgCache.get(url);
  }

  /* --- Carte reconnue (appelé par scanTick d'index.html) --- */
  function hit(c) {
    const t = now();
    if (!L.spot(st.seen, c.id, Date.now())) {
      if (st.hud && st.hud.e.id === c.id) {   // toujours devant la caméra : le bandeau reste (ou revient)
        st.hud.seen = t;
        if ($s(".live-hud")?.hidden) { st.hud.shown = t; renderHud(); }
      }
      // Retirée de la liste (souvent une erreur de lecture) : pas réannoncée tant qu'elle reste devant
      // la caméra, sinon elle reviendrait aussitôt ; on dit comment la scanner à nouveau.
      scanStatus(st.list.some(x => x.id === c.id) ? `${c.name} déjà reconnue — présente la carte suivante`
        : `${c.name} retirée de la liste — éloigne-la quelques secondes pour la scanner à nouveau`);
      return false;
    }
    const fr = $s(".scan-frame");
    if (fr) { fr.classList.add("hit"); setTimeout(() => fr.classList.remove("hit"), 700); }
    const e = entryOf(c);
    st.list = L.addSeen(st.list, e);
    st.hud = { e: st.list[0], shown: t, seen: t };
    corsImg(e.thumb);
    gling();
    if (navigator.vibrate) try { navigator.vibrate(40); } catch (err) {}
    renderHud(); renderList();
    scanStatus(`${e.name} reconnue — présente la carte suivante`);
    if (e.price === undefined) {
      fetchPrice(c.id).then(() => {
        const v = refPrice(c.id);
        st.list = st.list.map(x => x.id === c.id ? { ...x, price: v ?? null, rarity: prices[c.id]?.r || x.rarity } : x);
        if (st.hud && st.hud.e.id === c.id) st.hud.e = st.list.find(x => x.id === c.id) || st.hud.e;
        renderHud(); renderList();
      }).catch(() => {
        st.list = st.list.map(x => x.id === c.id && x.price === undefined ? { ...x, price: null } : x);
        if (st.hud && st.hud.e.id === c.id) st.hud.e = st.list.find(x => x.id === c.id) || st.hud.e;
        renderHud(); renderList();
      });
    }
    return true;
  }

  /* --- Bandeau à l'écran --- */
  let hudTimer = 0;
  function renderHud() {
    const box = $s(".live-hud"); if (!box) return;
    cancelAnimationFrame(hudTimer);
    if (!st.hud) { box.hidden = true; return; }
    const e = st.hud.e, l = lines(e);
    box.hidden = false;
    box.innerHTML = `${e.thumb ? `<img src="${enc(e.thumb)}" alt="" onerror="this.style.visibility='hidden'">` : ""}
      <div class="lh-txt"><b class="lh-name">${enc(l.title)}${e.en ? ` <span class="en-tag">EN</span>` : ""}</b>
      <span class="lh-meta">${enc(l.meta)}</span>
      <span class="lh-badge${l.isNew ? " new" : ""}">${enc(l.badge)}</span></div>
      <b class="lh-price">${enc(l.price)}</b>`;
    const fade = () => {
      if (!st.hud || !box.isConnected) return;
      const a = L.hudAlpha(now() - st.hud.shown, now() - st.hud.seen);
      box.style.opacity = a;
      if (a > 0) hudTimer = requestAnimationFrame(fade); else box.hidden = true;
    };
    fade();
  }

  /* --- Liste de la séance --- */
  function renderList() {
    const box = $s(".live-seen"); if (!box) return;
    if (!st.list.length) { box.innerHTML = `<p class="sub">Les cartes reconnues s'affichent ici, avec leur prix. Rien n'est ajouté à ta collection sans ton accord.</p>`; return; }
    const v = L.seenValue(st.list), todo = st.list.filter(x => !x.added).length;
    box.innerHTML = `<div class="ls-head"><p><b>${st.list.length} carte${st.list.length > 1 ? "s" : ""} reconnue${st.list.length > 1 ? "s" : ""}</b>${v.priced ? ` · valeur ${enc(eur(v.sum))}` : ""}</p>
      ${todo > 1 ? `<button type="button" class="btn" data-live-all>Tout ajouter (${todo})</button>` : ""}</div>
      <ul class="ls-list">${st.list.map(x => {
        const l = lines(x);
        return `<li><img src="${enc(x.thumb)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
          <div class="ls-txt"><b>${enc(l.title)}${x.n > 1 ? ` <span class="ls-n">vue ×${x.n}</span>` : ""}</b><span>${enc(l.meta)}</span></div>
          <b class="ls-price">${enc(l.price)}</b>
          ${x.added ? `<span class="ls-ok">✓ Ajoutée</span>` : `<button type="button" class="btn" data-live-add="${enc(x.id)}" aria-label="Ajouter ${enc(x.name)} à ma collection">＋ Je l'ai</button>`}
          <button type="button" class="ls-del" data-live-del="${enc(x.id)}" aria-label="Retirer ${enc(x.name)} de la liste" title="Pas la bonne carte ? Retirer">×</button></li>`;
      }).join("")}</ul>`;
  }
  function addOne(id) {
    const x = st.list.find(y => y.id === id); if (!x || x.added) return;
    markScanned(x.card); scan.added++;
    window.track?.("scan_success", { set: x.setId, live: true });
    st.list = st.list.map(y => y.id === id ? { ...y, added: true } : y);
  }

  /* --- Enregistrement --- */
  const canRecord = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && L.pickRecording(t => MediaRecorder.isTypeSupported(t)));
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function fit(g, text, max) {
    let s = String(text);
    if (g.measureText(s).width <= max) return s;
    while (s.length > 1 && g.measureText(s + "…").width > max) s = s.slice(0, -1);
    return s + "…";
  }
  // Une image de la vidéo : la caméra en pleine résolution, puis le bandeau de la dernière carte reconnue
  function drawFrame(g, video, w, h) {
    g.drawImage(video, 0, 0, w, h);
    const k = L.hudLayout(w, h);
    g.save();
    g.font = `800 ${k.mark.size}px system-ui, sans-serif`; g.textBaseline = "top";
    g.fillStyle = "rgba(0,0,0,.45)"; g.fillText("Pokéclat", k.mark.x + 2, k.mark.y + 2);
    g.fillStyle = "rgba(255,255,255,.9)"; g.fillText("Pokéclat", k.mark.x, k.mark.y);
    g.restore();
    if (!st.hud) return;
    const a = L.hudAlpha(now() - st.hud.shown, now() - st.hud.seen);
    if (a <= 0) return;
    const e = st.hud.e, l = lines(e);
    g.save(); g.globalAlpha = a;
    roundRect(g, k.band.x, k.band.y, k.band.w, k.band.h, k.band.r);
    g.fillStyle = "rgba(12,18,15,.78)"; g.fill();
    const im = corsImg(e.thumb);
    if (im && im.ok) {
      try { g.drawImage(im.im, k.thumb.x, k.thumb.y, k.thumb.w, k.thumb.h); } catch (err) {}
    }
    const priceTxt = l.price;
    g.textBaseline = "alphabetic"; g.fillStyle = "#fff";
    g.font = `800 ${k.price}px system-ui, sans-serif`;
    const pw = g.measureText(priceTxt).width;
    const textMax = Math.max(10, k.textW - pw - k.band.r * 2);
    const y0 = k.band.y + k.band.h * 0.36;
    g.font = `800 ${k.title}px system-ui, sans-serif`; g.fillText(fit(g, l.title, textMax), k.textX, y0);
    g.fillStyle = "rgba(255,255,255,.78)";
    g.font = `500 ${k.meta}px system-ui, sans-serif`; g.fillText(fit(g, l.meta, textMax), k.textX, y0 + k.meta * 1.55);
    g.fillStyle = l.isNew ? "#ffd35c" : "#8fe3b0";
    g.font = `700 ${k.badge}px system-ui, sans-serif`; g.fillText(fit(g, l.badge, textMax), k.textX, y0 + k.meta * 1.55 + k.badge * 1.7);
    g.fillStyle = "#ffd35c"; g.font = `800 ${k.price}px system-ui, sans-serif`;
    g.textAlign = "right"; g.fillText(priceTxt, k.band.x + k.band.w - k.band.r * 1.5, k.band.y + k.band.h * 0.6);
    g.restore();
  }
  async function startRec() {
    const video = $s("video");
    if (!scan.stream || !video || !video.videoWidth) { toast("La caméra n'est pas encore prête."); return; }
    const type = L.pickRecording(t => MediaRecorder.isTypeSupported(t));
    if (!type) return;
    discardVideo();
    const w = video.videoWidth, h = video.videoHeight;
    const fps = Math.round(scan.stream.getVideoTracks()[0]?.getSettings?.().frameRate || 30);
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const g = cv.getContext("2d");
    drawFrame(g, video, w, h);
    const vs = cv.captureStream(Math.min(60, Math.max(15, fps)));
    const tracks = [...vs.getVideoTracks()];
    const ctx = audioCtx();
    if (ctx && ctx.createMediaStreamDestination) { rec.dest = ctx.createMediaStreamDestination(); tracks.push(...rec.dest.stream.getAudioTracks()); }
    let mr;
    try {
      mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type.mime, videoBitsPerSecond: L.recordingBitrate(w, h, fps), audioBitsPerSecond: 128000 });
    } catch (e) {
      try { mr = new MediaRecorder(new MediaStream(tracks), { mimeType: type.mime }); }
      catch (e2) { tracks.forEach(t => t.stop()); rec.dest = null; renderRec(); toast("Enregistrement impossible sur cet appareil."); return; }
    }
    Object.assign(rec, { mr, chunks: [], bytes: 0, t0: now(), type, canvas: cv, w, h });
    mr.ondataavailable = ev => {
      if (rec.mr !== mr || !ev.data || !ev.data.size) return;   // enregistrement abandonné (scanner fermé)
      rec.chunks.push(ev.data); rec.bytes += ev.data.size;
      if (rec.bytes >= L.MAX_BYTES && mr.state === "recording") { stopRec(); toast("Vidéo très longue : enregistrement arrêté pour ne pas saturer la mémoire."); }
    };
    mr.onstop = () => finishRec(mr);
    // Dessin à chaque nouvelle image de la caméra (ou à chaque rafraîchissement d'écran à défaut)
    const loop = () => {
      if (rec.mr !== mr || mr.state === "inactive") return;
      if (video.videoWidth) drawFrame(g, video, w, h);
      rec.raf = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    };
    try { mr.start(1000); }   // avant la boucle : elle s'arrête dès que l'enregistreur est inactif
    catch (e) {   // sinon rec.mr resterait posé et la fenêtre ne se fermerait plus
      rec.mr = null; rec.dest = null; tracks.forEach(t => t.stop()); renderRec();
      toast("Enregistrement impossible sur cet appareil."); return;
    }
    loop();
    rec.timer = setInterval(tickRec, 500);
    tickRec(); renderRec();
  }
  function tickRec() {
    const el = $s(".live-rec-time"); if (!el || !rec.mr) return;
    el.textContent = `${L.fmtClock(now() - rec.t0)} · ${L.fmtSize(rec.bytes)}`;
  }
  function stopRec() {
    if (!rec.mr || rec.mr.state === "inactive") return;
    rec.dur = now() - rec.t0;
    try { rec.mr.requestData(); } catch (e) {}
    rec.mr.stop();
  }
  function finishRec(mr) {
    if (rec.mr !== mr) return;
    clearInterval(rec.timer);
    mr.stream.getTracks().forEach(t => t.stop());
    rec.dest = null; rec.mr = null; rec.canvas = null;
    const mime = rec.type.mime.split(";")[0];
    rec.blob = rec.chunks.length ? new Blob(rec.chunks, { type: mime }) : null;
    rec.chunks = []; rec.saved = false;
    rec.name = L.recordingName(new Date(), rec.type.ext);
    renderRec();
    if (rec.blob) $s("[data-live-dl]")?.focus();
  }
  const REVOKE_MS = 60000;
  function discardVideo() {
    // Révocation différée : un téléchargement lancé juste avant (gros fichier, Safari) n'est pas coupé
    if (rec.url) { const u = rec.url; setTimeout(() => URL.revokeObjectURL(u), REVOKE_MS); }
    rec.blob = null; rec.url = ""; rec.saved = false;
    warn.close = warn.rec = 0;   // la vidéo suivante aura droit à ses propres avertissements
  }
  // Avertissements avant de perdre une vidéo pas enregistrée : heure de l'avertissement (0 = pas encore averti).
  // Le geste suivant confirme, sauf s'il arrive moins de DOUBLE_MS après : c'est le 2ᵉ toucher d'un double
  // toucher, pas une décision (#73) — ignoré.
  const DOUBLE_MS = 400;
  const warn = { close: 0, rec: 0 };
  function newVideo() {
    if (rec.blob && !rec.saved) {
      if (!warn.rec) {
        warn.rec = now();
        toast("Ta vidéo précédente n'est pas enregistrée : télécharge-la, ou appuie encore pour l'abandonner.");
        $s("[data-live-dl]")?.focus();
        return;
      }
      if (now() - warn.rec <= DOUBLE_MS) return;
    }
    startRec();
  }
  function download() {
    if (!rec.blob) return;
    if (!rec.url) rec.url = URL.createObjectURL(rec.blob);
    const a = document.createElement("a");
    a.href = rec.url; a.download = rec.name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    rec.saved = true; renderRec();
  }
  async function share() {
    if (!rec.blob) return;
    const file = new File([rec.blob], rec.name, { type: rec.blob.type });
    try { await navigator.share({ files: [file], title: "Mon scan Pokéclat" }); rec.saved = true; renderRec(); }
    catch (e) { if (e && e.name !== "AbortError") download(); }
  }
  const canShareFile = () => {
    try { return !!(rec.blob && navigator.canShare && navigator.canShare({ files: [new File([rec.blob], rec.name, { type: rec.blob.type })] })); }
    catch (e) { return false; }
  };
  function renderRec() {
    const box = $s(".live-rec"); if (!box) return;
    const view = $s(".scan-view");
    view?.classList.toggle("recording", !!rec.mr);
    if (rec.mr) {
      box.innerHTML = `<button type="button" class="btn danger" data-live-stop>${ICO.stop}Arrêter l'enregistrement</button>
        <span class="live-rec-time" role="timer" aria-label="Durée et taille de la vidéo">0:00</span>`;
      tickRec(); return;
    }
    if (rec.blob) {
      box.innerHTML = `<div class="live-ready" role="status"><p><b>${rec.saved ? "Vidéo enregistrée ✓" : "Ta vidéo est prête"}</b> · ${enc(L.fmtClock(rec.dur))} · ${enc(L.fmtSize(rec.blob.size))} · ${enc(rec.type.ext.toUpperCase())}</p>
        <div class="live-ready-acts"><button type="button" class="btn primary" data-live-dl>${ICO.down}Télécharger</button>
        ${canShareFile() ? `<button type="button" class="btn" data-live-share>${ICO.share}Partager ou enregistrer dans Photos</button>` : ""}
        <button type="button" class="btn" data-live-rec>${ICO.rec}Nouvelle vidéo</button></div></div>`;
      return;
    }
    box.innerHTML = canRecord()
      ? `<button type="button" class="btn" data-live-rec>${ICO.rec}Filmer la séance</button>
         <span class="sub">Vidéo en haute qualité avec les infos des cartes, gardée sur ton appareil.</span>`
      : `<span class="sub">Filmer n'est pas possible avec ce navigateur (essaie Chrome, Edge, Firefox ou Safari récent).</span>`;
  }

  /* --- Entrée / sortie du mode continu --- */
  function panelHTML() {
    return `<div class="live-panel">
      <div class="live-ctrl">
        <button type="button" class="btn" data-live-sound aria-pressed="${soundOn()}">${ICO.bell}Son ${soundOn() ? "activé" : "coupé"}</button>
        <button type="button" class="btn" data-live-off>Quitter le mode continu</button>
      </div>
      <div class="live-rec"></div>
      <div class="live-seen" aria-live="polite"></div>
    </div>`;
  }
  function start() {
    if (st.on) return;
    if (!scan.stream && $s(".scan-view")?.hidden) { toast("Le mode continu a besoin de la caméra."); return; }
    st.on = true; scan.live = true;
    audioCtx();   // créé pendant le geste de l'utilisateur : le son est autorisé
    const root = $s(".scan"); if (!root) return;
    root.classList.add("live");
    $s(".scan h2").textContent = "Scanner en continu";
    $s(".scan .sub").textContent = "Présente les cartes une à une devant la caméra : chacune est reconnue toute seule, avec son prix. Tu choisis ensuite celles à ajouter.";
    if (!$s(".live-hud")) $s(".scan-view")?.insertAdjacentHTML("beforeend", `<div class="live-hud" hidden></div>`);
    $s(".scan-out").innerHTML = "";
    $s(".scan-tools").insertAdjacentHTML("beforebegin", panelHTML());
    renderRec(); renderList(); keepAwake(true);
    resumeScan();
    if (scan.stream) scanStatus("Mode continu : présente une carte…");
  }
  function stop() {
    if (!st.on) return;
    if (beforeClose()) return;   // vidéo en cours ou pas encore enregistrée : on prévient d'abord
    st.on = false; scan.live = false; st.hud = null;
    keepAwake(false);
    $s(".scan")?.classList.remove("live");
    $s(".live-panel")?.remove(); $s(".live-hud")?.remove();
    $s(".scan h2").textContent = "Scanner une carte";
    $s(".scan .sub").textContent = "Remplis le cadre avec la carte, à plat et bien éclairée. Tu confirmes avant l'ajout.";
    $s(".scan-view")?.classList.remove("recording");
    discardVideo();
    resumeScan();
  }
  // À l'ouverture du scanner : bouton d'entrée et remise à zéro de la séance
  function attach() {
    st.on = false; st.seen = {}; st.list = []; st.hud = null; scan.live = false;
    discardVideo();
    const tools = $s(".scan-tools"); if (!tools) return;
    tools.insertAdjacentHTML("afterbegin", `<button type="button" class="btn" id="scanLive" title="La caméra reste ouverte et reconnaît les cartes à la suite">${ICO.live}Mode continu</button>`);
  }
  // Fermeture demandée (×, Échap, clic à côté). Renvoie vrai si on la retient : un enregistrement en
  // cours est d'abord arrêté, et une vidéo pas encore enregistrée n'est pas perdue sans prévenir.
  function beforeClose() {
    if (rec.mr) { stopRec(); warn.close = now(); toast("Enregistrement arrêté : télécharge ta vidéo, sinon elle sera perdue en quittant."); return true; }
    if (rec.blob && !rec.saved) {
      if (!warn.close) { warn.close = now(); toast("Ta vidéo n'est pas enregistrée : télécharge-la, ou recommence pour la supprimer."); $s("[data-live-dl]")?.focus(); return true; }
      if (now() - warn.close <= DOUBLE_MS) return true;   // double toucher : pas une confirmation
    }
    warn.close = 0;
    return false;
  }
  function closed() {
    warn.close = warn.rec = 0;
    if (rec.mr) { const mr = rec.mr; rec.mr = null; clearInterval(rec.timer); try { mr.stop(); } catch (e) {} mr.stream.getTracks().forEach(t => t.stop()); }
    rec.dest = null; rec.chunks = [];
    discardVideo();
    st.on = false; st.hud = null; scan.live = false;
    if (st.audio) { const a = st.audio; st.audio = null; a.close().catch(() => {}); }
    keepAwake(false);
  }

  sdlg.addEventListener("click", e => {
    const t = e.target;
    if (t.closest("#scanLive")) { start(); return; }
    if (t.closest("[data-live-off]")) { stop(); $s("#scanLive")?.focus(); return; }
    const snd = t.closest("[data-live-sound]");
    if (snd) {
      LS.set("pk.liveSound", !soundOn());
      snd.setAttribute("aria-pressed", soundOn());
      snd.innerHTML = `${ICO.bell}Son ${soundOn() ? "activé" : "coupé"}`;
      if (soundOn()) gling();
      return;
    }
    if (t.closest("[data-live-rec]")) { newVideo(); return; }
    if (t.closest("[data-live-stop]")) { stopRec(); return; }
    if (t.closest("[data-live-dl]")) { download(); return; }
    if (t.closest("[data-live-share]")) { share(); return; }
    const add = t.closest("[data-live-add]");
    if (add) {
      const x = st.list.find(y => y.id === add.dataset.liveAdd);
      addOne(add.dataset.liveAdd); renderList(); renderHud();
      if (x) toast(`${x.name} ajoutée à ta collection ✓`);
      return;
    }
    if (t.closest("[data-live-all]")) {
      const todo = st.list.filter(x => !x.added);
      todo.forEach(x => addOne(x.id));
      renderList(); renderHud();
      toast(`${todo.length} carte${todo.length > 1 ? "s" : ""} ajoutée${todo.length > 1 ? "s" : ""} à ta collection ✓`);
      return;
    }
    const del = t.closest("[data-live-del]");
    if (del) {
      st.list = st.list.filter(x => x.id !== del.dataset.liveDel);
      if (st.hud && st.hud.e.id === del.dataset.liveDel) { st.hud = null; renderHud(); }
      renderList();
    }
  });

  // Styles, ajoutés une seule fois
  if (!document.getElementById("live-css")) {
    const css = document.createElement("style");
    css.id = "live-css";
    css.textContent = `
#scanLive{flex:1 1 100%}
.scan-view[hidden]~.scan-tools #scanLive{display:none}
.scan.live .scan-manual,.scan.live #scanPhoto,.scan.live #scanLive{display:none}
.scan.live .scan-tools{display:none}
.scan.live .scan-view{max-height:52vh}
.scan-view.recording{box-shadow:0 0 0 3px #e5484d}
.scan.live .scan-msg{top:8px;bottom:auto}
.scan-view.recording .scan-msg{right:74px}
.scan-view.recording::after{content:"● REC";position:absolute;top:10px;right:10px;color:#fff;background:#e5484d;border-radius:6px;padding:2px 7px;font:700 12px/1.4 system-ui,sans-serif}
.live-hud{position:absolute;left:8px;right:8px;bottom:8px;z-index:2;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;
  background:rgba(12,18,15,.86);color:#fff;border-radius:12px;padding:8px 12px 8px 8px;pointer-events:none}
.live-hud img{width:52px;aspect-ratio:63/88;object-fit:cover;border-radius:5px;display:block;background:#333}
.lh-txt{display:flex;flex-direction:column;gap:1px;min-width:0}
.lh-name{font:800 16px/1.2 var(--f-display);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lh-meta{font-size:12px;opacity:.85;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.lh-badge{font-size:12px;font-weight:700;color:#8fe3b0}
.lh-badge.new{color:#ffd35c}
.lh-price{font:800 20px/1 var(--f-display);color:#ffd35c;white-space:nowrap}
.live-panel{display:flex;flex-direction:column;gap:10px}
.live-ctrl{display:flex;gap:8px;flex-wrap:wrap}
.live-ctrl .btn{flex:1 1 auto}
.live-rec{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.live-rec .sub{font-size:12px}
.live-rec-time{font:700 14px/1 ui-monospace,monospace;color:#e5484d}
.btn.danger{background:#e5484d;color:#fff;border-color:#e5484d}
.live-ready{width:100%;background:var(--surface-2);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
.live-ready p{margin:0 0 8px;font-size:13px}
.live-ready-acts{display:flex;gap:8px;flex-wrap:wrap}
.live-ready-acts .btn{flex:1 1 auto}
.ls-head{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.ls-head p{margin:0;font-size:14px}
.ls-list{list-style:none;margin:8px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.ls-list li{display:grid;grid-template-columns:40px minmax(0,1fr) auto auto 44px;gap:8px;align-items:center;background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:6px}
.ls-list img{width:40px;aspect-ratio:63/88;object-fit:cover;border-radius:4px;display:block;background:var(--slot)}
.ls-txt{display:flex;flex-direction:column;min-width:0;font-size:13px}
.ls-txt b,.ls-txt span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ls-txt span{color:var(--muted);font-size:12px}
.ls-n{font-weight:500;color:var(--muted);font-size:11px}
.ls-price{font-size:14px;white-space:nowrap}
.ls-ok{font-size:12px;color:var(--ok);font-weight:700;white-space:nowrap}
.ls-list .btn{padding-inline:10px;min-height:44px}
.ls-del{width:44px;height:44px;border:0;background:none;color:var(--muted);font-size:22px;border-radius:8px;cursor:pointer}
.ls-del:hover{background:var(--line)}
@media(max-width:480px){.ls-list li{grid-template-columns:36px minmax(0,1fr) auto 44px}.ls-price{grid-column:2;grid-row:2;font-size:13px}.ls-list li>.btn,.ls-ok{grid-column:3;grid-row:1/3}.ls-del{grid-column:4;grid-row:1/3}.ls-list img{grid-row:1/3}}`;
    document.head.appendChild(css);
  }

  window.LiveScan = { attach, start, stop, hit, beforeClose, closed, get on() { return st.on; } };
})();
