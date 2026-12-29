/* Cardfolio — mode administrateur : tableau de bord des indicateurs, modération, journal d'utilisation.
 *
 * Accessible à l'adresse #admin, uniquement pour les comptes déclarés dans la table admins
 * (le serveur refuse les données à tout autre compte). Chargé après js/cloud.js et js/trade.js.
 */
"use strict";
(function initAdmin(){
  const Cloud = window.Cloud || { enabled: false, on(){} };
  const btn = $("#adminBtn");
  let days = 30, seq = 0, last = null;

  const FEATURES = {
    set_open: "Extensions ouvertes", card_owned: "Cartes cochées", card_unowned: "Cartes décochées",
    scan_success: "Cartes scannées", scan_manual: "Recherches au scanner", signin: "Connexions",
    profile_created: "Profils créés", share_enabled: "Liens de partage activés", visibility_changed: "Changements de visibilité",
    wants_view: "Vues « Il me manque »", partners_view: "Vues « Partenaires »", partner_view: "Profils consultés",
    shared_view: "Pages partagées vues", trade_proposed: "Propositions envoyées", trade_action: "Réponses aux propositions",
    friend_request: "Demandes d'ami", export: "Exports", import: "Imports", backup_restored: "Restaurations", install: "Installations", print_missing: "Impressions des manquantes",
    app_open: "Ouvertures de l'app", error: "Erreurs",
  };

  function showButton(){ if(btn) btn.hidden = !Cloud.isAdmin; }
  Cloud.on(t => {
    if(t === "profile" || t === "auth" || t === "ready"){
      showButton();
      if(location.hash === "#admin") render();
    }
  });
  window.addEventListener("hashchange", () => { if(location.hash === "#admin") render(); });

  /* ================= Formats ================= */
  const nf = new Intl.NumberFormat("fr-FR");
  const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
  const num = v => v == null ? "—" : Math.abs(v) >= 10000 ? compact.format(v) : nf.format(v);
  const pct = v => v == null ? "—" : nf.format(v) + " %";
  // Jour « AAAA-MM-JJ » : ce jour-là quel que soit le fuseau (minuit UTC s'affichait la veille à l'ouest)
  const jour = d => window.CardfolioCore ? CardfolioCore.dateJour(d) : new Date(d);
  const day = d => jour(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const dt = d => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  function delta(cur, prev, label){
    if(prev == null || cur == null) return "";
    if(!prev) return cur ? `<span class="delta">nouveau ${esc(label)}</span>` : "";
    const d = Math.round((cur - prev) / prev * 100);
    if(!d) return `<span class="delta">= ${esc(label)}</span>`;
    return `<span class="delta ${d > 0 ? "up" : "down"}">${d > 0 ? "▲" : "▼"} ${d > 0 ? "+" : ""}${d} % ${esc(label)}</span>`;
  }
  const tile = (label, value, extra = "", hero = false) =>
    `<div class="stat${hero ? " hero" : ""}"><span class="lbl">${esc(label)}</span><b>${value}</b>${extra}</div>`;

  /* ================= Page ================= */
  async function render(){
    const my = ++seq;
    view = "admin"; current = null;
    renderSide();
    const main = $("#main");
    if(!Cloud.ready){ main.innerHTML = `<div class="loader"><span class="spin"></span>Connexion…</div>`; return; }
    if(!Cloud.isAdmin){
      main.innerHTML = `<div class="empty">Cette page est réservée aux administrateurs.${Cloud.user ? "" : ` <button class="btn primary" data-account>Se connecter</button>`}</div>`;
      return;
    }
    if(last && main.querySelector(".admin")) main.querySelector(".admin").style.opacity = .55;   // l'ancien rendu reste affiché pendant le rechargement
    else main.innerHTML = `<div class="loader"><span class="spin"></span>Calcul des indicateurs…</div>`;
    let d, reports, events;
    try{
      [d, reports, events] = await Promise.all([Cloud.api.adminDashboard(days), Cloud.api.adminReports("open"), Cloud.api.adminEvents(eventFilter, 100)]);
    }catch(e){ if(my === seq) main.innerHTML = `<div class="error">${esc(Cloud.errText(e))}</div>`; return; }
    if(my !== seq || location.hash !== "#admin") return;
    last = d;
    main.innerHTML = page(d, reports, events);
    bind(main);
    drawCharts(main, d);
  }

  let eventFilter = null;
  function page(d, reports, events){
    const a = d.active, ac = d.accounts, tr = d.trades, co = d.collections, li = d.lists;
    const per = `vs ${d.period.days} j précédents`;
    const feats = (d.features || []).filter(f => FEATURES[f.name]);
    return `<div class="admin viz-root">
      <section class="sethead"><div style="min-width:0"><h1>Tableau de bord</h1>
        <div class="sub">Mode administrateur · du ${esc(day(d.period.from))} au ${esc(day(d.period.to))} · statistiques anonymes</div></div></section>
      <div class="filters">
        <div class="seg" role="group" aria-label="Période">${[7, 30, 90].map(n => `<button type="button" data-days="${n}" aria-pressed="${days === n}">${n} jours</button>`).join("")}</div>
        <button class="btn" id="adRefresh">Actualiser</button>
        <span class="progress-note">calculé le ${esc(dt(d.period.to))}</span>
      </div>

      <h2 class="ad-h">Audience</h2>
      <div class="stats">
        ${tile("Appareils actifs", num(a.devices), delta(a.devices, a.devices_prev, per), true)}
        ${tile("Utilisateurs connectés actifs", num(a.users), delta(a.users, a.users_prev, per))}
        ${tile("Appareils actifs par jour (moyenne)", num(a.dau_avg))}
        ${tile("Fidélité d'une semaine à l'autre", pct(a.retention_w1), `<span class="delta">appareils de la semaine dernière revenus cette semaine</span>`)}
        ${tile("Nouveaux comptes", num(ac.new), delta(ac.new, ac.new_prev, per))}
        ${tile("Comptes au total", num(ac.total))}
      </div>
      <div class="chart-card"><div class="chart-head"><h3>Activité par jour</h3>
          <div class="legend"><span><i class="key s1"></i>Appareils actifs</span><span><i class="key s2"></i>Utilisateurs connectés</span></div>
          <button class="btn small" data-table="tDaily">Voir les données</button></div>
        <div class="chart" id="cDaily" role="img" aria-label="Appareils actifs et utilisateurs connectés par jour"></div>
        <div class="tview" id="tDaily" hidden>${table(["Jour", "Appareils actifs", "Utilisateurs connectés"], d.daily.map(x => [day(x.day), num(x.devices), num(x.users)]))}</div>
      </div>

      <h2 class="ad-h">Échanges</h2>
      <div class="stats">
        ${tile("Propositions envoyées", num(tr.proposed), delta(tr.proposed, tr.proposed_prev, per), true)}
        ${tile("Taux d'acceptation", pct(tr.accept_rate), `<span class="delta">acceptées parmi les propositions qui ont reçu une réponse</span>`)}
        ${tile("Taux de finalisation", pct(tr.completion_rate), `<span class="delta">terminées parmi les acceptées</span>`)}
        ${tile("Délai médian jusqu'à l'échange", tr.median_hours == null ? "—" : tr.median_hours < 48 ? nf.format(tr.median_hours) + " h" : nf.format(Math.round(tr.median_hours / 24)) + " j")}
        ${tile("Valeur échangée", fmtEur(Number(tr.value)), `<span class="delta">${num(tr.cards)} cartes ont changé de main</span>`)}
        ${tile("Propositions en attente", num(tr.pending_now), `<span class="delta">en ce moment</span>`)}
      </div>
      <div class="grid2">
        <div class="chart-card"><div class="chart-head"><h3>Parcours d'une proposition</h3><button class="btn small" data-table="tFunnel">Voir les données</button></div>
          <div id="cFunnel"></div>
          <p class="note">Sur la période : ${num(tr.declined)} refusées, ${num(tr.countered)} contre-proposées, ${num(tr.cancelled)} annulées.</p>
          <div class="tview" id="tFunnel" hidden>${table(["Étape", "Propositions"], [["Envoyées", num(tr.proposed)], ["Acceptées", num(tr.accepted)], ["Terminées", num(tr.completed)], ["Refusées", num(tr.declined)], ["Contre-proposées", num(tr.countered)], ["Annulées", num(tr.cancelled)]])}</div>
        </div>
        <div class="chart-card"><div class="chart-head"><h3>Qui partage ses listes</h3><button class="btn small" data-table="tVis">Voir les données</button></div>
          <div id="cVis"></div>
          <div class="stats mini-stats">
            ${tile("Profils d'échange", num(ac.profiles))}${tile("Liens de partage actifs", num(ac.share_enabled))}${tile("Amitiés", num(ac.friendships))}
            ${tile("Collectionneurs avec des doubles", num(li.traders))}${tile("Doubles proposés", num(li.offers))}${tile("Cartes recherchées", num(li.wants))}
          </div>
          <div class="tview" id="tVis" hidden>${table(["Visibilité", "Profils"], [["Privé", num(ac.private)], ["Amis", num(ac.friends)], ["Public", num(ac.public)]])}</div>
        </div>
      </div>

      <h2 class="ad-h">Utilisation</h2>
      <div class="stats">
        ${tile("Collections sauvegardées", num(co.count), "", true)}${tile("Cartes suivies", num(co.cards))}${tile("Cartes par collection (moyenne)", num(Number(co.avg_cards)))}
      </div>
      <div class="grid2">
        <div class="chart-card"><div class="chart-head"><h3>Fonctions utilisées</h3><button class="btn small" data-table="tFeat">Voir les données</button></div>
          <div id="cFeat"></div>
          <div class="tview" id="tFeat" hidden>${table(["Fonction", "Utilisations", "Appareils"], feats.map(f => [FEATURES[f.name], num(f.count), num(f.devices)]))}</div>
        </div>
        <div class="chart-card"><div class="chart-head"><h3>Extensions les plus ouvertes</h3><button class="btn small" data-table="tSets">Voir les données</button></div>
          <div id="cSets"></div>
          <div class="tview" id="tSets" hidden>${table(["Extension", "Ouvertures"], (d.top_sets || []).map(s => [s.name || s.set, num(s.opens)]))}</div>
        </div>
      </div>

      <h2 class="ad-h">Qualité et modération</h2>
      <div class="stats">
        ${tile("Erreurs dans l'app", num(d.errors.count), "", true)}${tile("Signalements à traiter", num(d.moderation.reports_open))}${tile("Blocages entre utilisateurs", num(d.moderation.blocks))}
      </div>
      <div class="grid2">
        <div class="chart-card"><h3>Erreurs les plus fréquentes</h3>
          ${d.errors.top.length ? table(["Message", "Nombre", "Dernière"], d.errors.top.map(e => [e.message || "?", num(e.count), dt(e.last)])) : `<p class="note">Aucune erreur sur la période 🎉</p>`}</div>
        <div class="chart-card"><h3>Signalements à traiter</h3>
          ${reports.length ? `<ul class="people">${reports.map(r => `<li data-report="${esc(r.id)}"><span class="who">${esc(r.reported || "compte supprimé")} <small>signalé par ${esc(r.reporter || "?")} · ${esc(dt(r.created_at))}${r.trade_id ? " · lors d'un échange" : ""}</small><small>« ${esc(r.reason)} »</small></span>
              <button class="btn" data-resolve="resolved">Traité</button><button class="btn" data-resolve="dismissed">Rejeter</button></li>`).join("")}</ul>` : `<p class="note">Aucun signalement en attente.</p>`}
          <p class="note">Pour suspendre un compte : tableau de bord Supabase → Authentication → Users.</p></div>
      </div>

      <h2 class="ad-h">Journal d'utilisation</h2>
      <div class="chart-card" id="adLog">
        <div class="filters" style="margin:0 0 10px"><label class="note">Événement <select class="btn" id="adEvent"><option value="">Tous</option>${Object.entries(FEATURES).map(([k, l]) => `<option value="${k}"${eventFilter === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
          <span class="progress-note">100 derniers · appareil = 6 premiers caractères de l'identifiant anonyme</span></div>
        ${events.length ? table(["Date", "Événement", "Appareil", "Utilisateur", "Détails", "Version"], events.map(e => [dt(e.created_at), FEATURES[e.name] || e.name, e.device, e.pseudo || "—",
          Object.entries(e.props || {}).map(([k, v]) => `${k}: ${v}`).join(" · "), e.app_version || ""])) : `<p class="note">Aucun événement.</p>`}
      </div>
    </div>`;
  }
  function table(head, rows){
    return `<div class="tscroll"><table class="dtable"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i ? "" : ` class="first"`}>${esc(c)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${head.length}" class="note">Aucune donnée</td></tr>`}</tbody></table></div>`;
  }
  function bind(main){
    main.querySelectorAll("[data-days]").forEach(b => b.onclick = () => { days = +b.dataset.days; render(); });
    main.querySelector("#adRefresh").onclick = render;
    main.querySelector("#adEvent").onchange = e => { eventFilter = e.target.value || null; render(); };
    main.querySelectorAll("[data-table]").forEach(b => b.onclick = () => {
      const t = main.querySelector("#" + b.dataset.table); t.hidden = !t.hidden;
      b.textContent = t.hidden ? "Voir les données" : "Masquer les données";
    });
    main.querySelectorAll("[data-resolve]").forEach(b => b.onclick = async () => {
      const id = +b.closest("[data-report]").dataset.report;
      try{ await Cloud.api.adminResolveReport(id, b.dataset.resolve); toast(b.dataset.resolve === "resolved" ? "Signalement traité" : "Signalement rejeté"); render(); }
      catch(e){ toast(Cloud.errText(e)); }
    });
  }

  /* ================= Graphiques (SVG) ================= */
  const tip = document.createElement("div");
  tip.className = "vtip viz-root"; tip.hidden = true; document.body.appendChild(tip);
  // Infobulle : la valeur d'abord, le nom ensuite (textContent : les noms viennent des données)
  function showTip(x, y, rows, title){
    tip.replaceChildren();
    if(title){ const h = document.createElement("div"); h.className = "vtip-t"; h.textContent = title; tip.appendChild(h); }
    for(const r of rows){
      const line = document.createElement("div"); line.className = "vtip-r";
      if(r.cls){ const k = document.createElement("i"); k.className = "key " + r.cls; line.appendChild(k); }
      const b = document.createElement("b"); b.textContent = r.value; line.appendChild(b);
      const s = document.createElement("span"); s.textContent = r.label; line.appendChild(s);
      tip.appendChild(line);
    }
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x + 14)) + "px";
    tip.style.top = Math.max(8, y - h - 10) + "px";
  }
  const hideTip = () => { tip.hidden = true; };
  window.addEventListener("scroll", hideTip, { passive: true });

  function niceMax(v){
    if(v <= 4) return 4;
    const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }
  const svgEl = (tag, attrs, text) => {
    const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for(const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if(text != null) e.textContent = text;
    return e;
  };

  // Courbes : deux séries, une seule échelle, réticule qui suit le pointeur
  function lineChart(box, data){
    box.replaceChildren();
    const W = Math.max(280, box.clientWidth), H = 230, m = { l: 40, r: 64, t: 12, b: 28 };
    const iw = W - m.l - m.r, ih = H - m.t - m.b;
    const max = niceMax(Math.max(1, ...data.map(d => d.devices), ...data.map(d => d.users)));
    const x = i => m.l + (data.length <= 1 ? iw / 2 : i * iw / (data.length - 1));
    const y = v => m.t + ih - v / max * ih;
    const svg = svgEl("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "vsvg" });
    for(let k = 0; k <= 4; k++){
      const v = max * k / 4, yy = y(v);
      svg.appendChild(svgEl("line", { x1: m.l, x2: W - m.r, y1: yy, y2: yy, class: k ? "grid" : "axis" }));
      svg.appendChild(svgEl("text", { x: m.l - 6, y: yy + 4, class: "tick", "text-anchor": "end" }, num(v)));
    }
    const step = Math.max(1, Math.ceil(data.length / Math.max(2, Math.floor(iw / 70))));
    data.forEach((d, i) => { if(i % step === 0 || i === data.length - 1) svg.appendChild(svgEl("text", { x: x(i), y: H - 8, class: "tick", "text-anchor": "middle" }, day(d.day))); });
    const series = [["devices", "s1", "Appareils actifs"], ["users", "s2", "Utilisateurs connectés"]];
    for(const [k, cls] of series){
      svg.appendChild(svgEl("path", { d: data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(""), class: "vline " + cls }));
      const lx = x(data.length - 1), ly = y(data[data.length - 1][k]);
      svg.appendChild(svgEl("circle", { cx: lx, cy: ly, r: 4, class: "vdot " + cls }));
    }
    // Étiquettes de fin : seulement si elles ne se chevauchent pas (sinon légende + infobulle)
    const e1 = y(data[data.length - 1].devices), e2 = y(data[data.length - 1].users);
    if(Math.abs(e1 - e2) >= 14){
      svg.appendChild(svgEl("text", { x: W - m.r + 8, y: e1 + 4, class: "endlbl" }, num(data[data.length - 1].devices)));
      svg.appendChild(svgEl("text", { x: W - m.r + 8, y: e2 + 4, class: "endlbl" }, num(data[data.length - 1].users)));
    }
    const cross = svgEl("line", { y1: m.t, y2: m.t + ih, class: "cross", visibility: "hidden" });
    svg.appendChild(cross);
    const hit = svgEl("rect", { x: m.l, y: m.t, width: iw, height: ih, fill: "transparent", tabindex: 0, "aria-label": "Survoler pour voir les valeurs" });
    svg.appendChild(hit);
    let focusI = data.length - 1;
    const at = (i, cx, cy) => {
      const d = data[i]; cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible");
      showTip(cx, cy, [{ cls: "s1", value: num(d.devices), label: "appareils actifs" }, { cls: "s2", value: num(d.users), label: "utilisateurs connectés" }],
        jour(d.day).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
    };
    hit.addEventListener("pointermove", e => {
      const r = svg.getBoundingClientRect();
      const i = Math.round((e.clientX - r.left - m.l) / (iw / Math.max(1, data.length - 1)));
      focusI = Math.max(0, Math.min(data.length - 1, i)); at(focusI, e.clientX, e.clientY);
    });
    hit.addEventListener("pointerleave", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
    hit.addEventListener("focus", () => { const r = svg.getBoundingClientRect(); at(focusI, r.left + x(focusI), r.top + m.t); });
    hit.addEventListener("blur", () => { cross.setAttribute("visibility", "hidden"); hideTip(); });
    hit.addEventListener("keydown", e => {
      if(e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault(); focusI = Math.max(0, Math.min(data.length - 1, focusI + (e.key === "ArrowRight" ? 1 : -1)));
      const r = svg.getBoundingClientRect(); at(focusI, r.left + x(focusI), r.top + m.t);
    });
    box.appendChild(svg);
  }

  // Barres horizontales : une couleur (ou un dégradé ordonné pour un parcours), valeur au bout de la barre
  function hbars(box, rows, opts = {}){
    box.replaceChildren();
    if(!rows.length){ const p = document.createElement("p"); p.className = "note"; p.textContent = "Pas encore de données sur la période."; box.appendChild(p); return; }
    const max = Math.max(1, ...rows.map(r => r.value));
    const list = document.createElement("div"); list.className = "hbars";
    rows.forEach((r, i) => {
      const row = document.createElement("div"); row.className = "hbar"; row.tabIndex = 0;
      const lbl = document.createElement("span"); lbl.className = "hlbl"; lbl.textContent = r.label;
      const track = document.createElement("span"); track.className = "htrack";
      const bar = document.createElement("i"); bar.className = opts.ordinal ? "o" + (i + 1) : "s1";
      bar.style.width = (r.value ? Math.max(1.5, r.value / max * 100) : 0) + "%";
      const val = document.createElement("b"); val.textContent = num(r.value);
      track.append(bar, val); row.append(lbl, track); list.appendChild(row);
      const show = (cx, cy) => showTip(cx, cy, [{ value: num(r.value), label: opts.unit || "" }, ...(r.extra ? [{ value: num(r.extra), label: opts.extraUnit }] : [])], r.label);
      row.addEventListener("pointermove", e => show(e.clientX, e.clientY));
      row.addEventListener("pointerleave", hideTip);
      row.addEventListener("focus", () => { const b = row.getBoundingClientRect(); show(b.left + b.width / 2, b.top); });
      row.addEventListener("blur", hideTip);
    });
    box.appendChild(list);
  }

  // Barre segmentée (une part du tout) : privé / amis / public
  function segbar(box, parts){
    box.replaceChildren();
    const total = parts.reduce((s, p) => s + p.value, 0);
    const bar = document.createElement("div"); bar.className = "segbar"; bar.setAttribute("role", "img");
    bar.setAttribute("aria-label", parts.map(p => `${p.label} : ${p.value}`).join(", "));
    if(!total){ const p = document.createElement("p"); p.className = "note"; p.textContent = "Aucun profil pour l'instant."; box.appendChild(p); return; }
    for(const p of parts){
      if(!p.value) continue;
      const seg = document.createElement("span"); seg.className = "seg " + p.cls; seg.style.flexGrow = p.value; seg.tabIndex = 0;
      const share = Math.round(p.value / total * 100);
      seg.textContent = share >= 12 ? share + " %" : "";
      const show = (cx, cy) => showTip(cx, cy, [{ cls: p.cls, value: `${num(p.value)} (${share} %)`, label: "profils" }], p.label);
      seg.addEventListener("pointermove", e => show(e.clientX, e.clientY));
      seg.addEventListener("pointerleave", hideTip);
      seg.addEventListener("focus", () => { const b = seg.getBoundingClientRect(); show(b.left + b.width / 2, b.top); });
      seg.addEventListener("blur", hideTip);
      bar.appendChild(seg);
    }
    const legend = document.createElement("div"); legend.className = "legend";
    for(const p of parts){ const s = document.createElement("span"); const k = document.createElement("i"); k.className = "key box " + p.cls; s.append(k, document.createTextNode(p.label)); legend.appendChild(s); }
    box.append(bar, legend);
  }

  function drawCharts(main, d){
    const draw = () => {
      if(!main.querySelector("#cDaily")) return;
      lineChart(main.querySelector("#cDaily"), d.daily);
    };
    draw();
    hbars(main.querySelector("#cFunnel"), [
      { label: "Envoyées", value: d.trades.proposed }, { label: "Acceptées", value: d.trades.accepted }, { label: "Terminées", value: d.trades.completed },
    ], { ordinal: true, unit: "propositions" });
    segbar(main.querySelector("#cVis"), [
      { label: "Privé", value: d.accounts.private, cls: "s1" }, { label: "Amis", value: d.accounts.friends, cls: "s2" }, { label: "Public", value: d.accounts.public, cls: "s3" },
    ]);
    hbars(main.querySelector("#cFeat"), (d.features || []).filter(f => FEATURES[f.name]).slice(0, 12)
      .map(f => ({ label: FEATURES[f.name], value: f.count, extra: f.devices })), { unit: "utilisations", extraUnit: "appareils" });
    hbars(main.querySelector("#cSets"), (d.top_sets || []).map(s => ({ label: s.name || s.set, value: s.opens })), { unit: "ouvertures" });
    clearTimeout(drawCharts._r);
    window.onresize = () => { clearTimeout(drawCharts._r); drawCharts._r = setTimeout(draw, 150); };
  }

  showButton();
  if(location.hash === "#admin") render();
  window.Admin = { render };
})();
