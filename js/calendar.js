/* Cardfolio — calendrier des sorties des extensions Pokémon, en France et au Japon.
 *
 *  - Données : extensions (boosters) des blocs Écarlate et Violet et Méga-Évolution, dates de sortie
 *    vérifiées sur TCGdex et les annonces officielles ; les rumeurs sont marquées comme telles.
 *  - Logique pure (statut, compte à rebours, délai Japon → France, frise chronologique) : testée sous Node
 *    (tests/calendar.test.js).
 *  - Interface : page #calendrier (compte à rebours, frise à deux voies reliées Japon ↔ France).
 *
 * Fonctionne dans le navigateur (window.CardfolioCalendar) et sous Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioCalendar = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ============ Données ============
   * c     : pays ("jp" ou "fr")
   * code  : code imprimé sur les cartes          name : nom (japonais pour le Japon)
   * fr    : traduction / nom courant en français  date : sortie (AAAA-MM-JJ, heure locale)
   * cards : cartes numérotées (hors secrètes)    era  : "sv" | "mega" | "anniv" | "exstar"
   * set   : identifiant TCGdex (ouvre l'extension dans l'app)
   * from  : extensions japonaises dont l'extension française est adaptée
   * rumor : date non officielle (fuite, dépôt de marque…)
   */
  const UPDATED = "2026-12-19";
  const RELEASES = [
    // —— Japon : Écarlate et Violet ——
    { id: "SV1S", c: "jp", code: "SV1S", name: "スカーレットex", fr: "Scarlet ex", date: "2023-01-20", cards: 78, era: "sv" },
    { id: "SV1V", c: "jp", code: "SV1V", name: "バイオレットex", fr: "Violet ex", date: "2023-01-20", cards: 78, era: "sv" },
    { id: "SV1a", c: "jp", code: "SV1a", name: "トリプレットビート", fr: "Triplet Beat", date: "2023-03-10", cards: 73, era: "sv" },
    { id: "SV2P", c: "jp", code: "SV2P", name: "スノーハザード", fr: "Snow Hazard", date: "2023-04-14", cards: 71, era: "sv" },
    { id: "SV2D", c: "jp", code: "SV2D", name: "クレイバースト", fr: "Clay Burst", date: "2023-04-14", cards: 71, era: "sv" },
    { id: "SV2a", c: "jp", code: "SV2a", name: "ポケモンカード151", fr: "Pokémon Card 151", date: "2023-06-16", cards: 165, era: "sv" },
    { id: "SV3", c: "jp", code: "SV3", name: "黒炎の支配者", fr: "Le Souverain de la flamme noire", date: "2023-07-28", cards: 108, era: "sv" },
    { id: "SV3a", c: "jp", code: "SV3a", name: "レイジングサーフ", fr: "Raging Surf", date: "2023-09-22", cards: 62, era: "sv" },
    { id: "SV4K", c: "jp", code: "SV4K", name: "古代の咆哮", fr: "Le Rugissement ancien", date: "2023-10-27", cards: 66, era: "sv" },
    { id: "SV4M", c: "jp", code: "SV4M", name: "未来の一閃", fr: "L'Éclair du futur", date: "2023-10-27", cards: 66, era: "sv" },
    { id: "SV4a", c: "jp", code: "SV4a", name: "シャイニートレジャーex", fr: "Shiny Treasure ex", date: "2023-12-01", cards: 190, era: "sv" },
    { id: "SV5K", c: "jp", code: "SV5K", name: "ワイルドフォース", fr: "Wild Force", date: "2024-01-26", cards: 71, era: "sv" },
    { id: "SV5M", c: "jp", code: "SV5M", name: "サイバージャッジ", fr: "Cyber Judge", date: "2024-01-26", cards: 71, era: "sv" },
    { id: "SV5a", c: "jp", code: "SV5a", name: "クリムゾンヘイズ", fr: "Crimson Haze", date: "2024-03-22", cards: 66, era: "sv" },
    { id: "SV6", c: "jp", code: "SV6", name: "変幻の仮面", fr: "Le Masque changeant", date: "2024-04-26", cards: 101, era: "sv" },
    { id: "SV6a", c: "jp", code: "SV6a", name: "ナイトワンダラー", fr: "Night Wanderer", date: "2024-06-07", cards: 64, era: "sv" },
    { id: "SV7", c: "jp", code: "SV7", name: "ステラミラクル", fr: "Stellar Miracle", date: "2024-07-19", cards: 102, era: "sv" },
    { id: "SV7a", c: "jp", code: "SV7a", name: "楽園ドラゴーナ", fr: "Paradise Dragona", date: "2024-09-13", cards: 64, era: "sv" },
    { id: "SV8", c: "jp", code: "SV8", name: "超電ブレイカー", fr: "Super Electric Breaker", date: "2024-10-18", cards: 106, era: "sv" },
    { id: "SV8a", c: "jp", code: "SV8a", name: "テラスタルフェスex", fr: "Terastal Festival ex", date: "2024-12-06", cards: 187, era: "sv" },
    { id: "SV9", c: "jp", code: "SV9", name: "バトルパートナーズ", fr: "Battle Partners", date: "2025-01-24", cards: 100, era: "sv" },
    { id: "SV9a", c: "jp", code: "SV9a", name: "熱風のアリーナ", fr: "L'Arène du vent brûlant", date: "2025-03-14", cards: 63, era: "sv" },
    { id: "SV10", c: "jp", code: "SV10", name: "ロケット団の栄光", fr: "La Gloire de la Team Rocket", date: "2025-04-18", cards: 98, era: "sv" },
    { id: "SV11B", c: "jp", code: "SV11B", name: "ブラックボルト", fr: "Black Bolt", date: "2025-06-06", cards: 86, era: "sv" },
    { id: "SV11W", c: "jp", code: "SV11W", name: "ホワイトフレア", fr: "White Flare", date: "2025-06-06", cards: 86, era: "sv" },
    // —— Japon : Méga-Évolution ——
    { id: "M1L", c: "jp", code: "M1L", name: "メガブレイブ", fr: "Mega Brave", date: "2025-08-01", cards: 63, era: "mega" },
    { id: "M1S", c: "jp", code: "M1S", name: "メガシンフォニア", fr: "Mega Symphonia", date: "2025-08-01", cards: 63, era: "mega" },
    { id: "M2", c: "jp", code: "M2", name: "インフェルノX", fr: "Inferno X", date: "2025-09-26", cards: 80, era: "mega" },
    { id: "M2a", c: "jp", code: "M2a", name: "MEGAドリームex", fr: "MEGA Dream ex", date: "2025-11-28", cards: 193, era: "mega" },
    { id: "M3", c: "jp", code: "M3", name: "ムニキスゼロ", fr: "Nihil Zero", date: "2026-01-23", cards: 80, era: "mega" },
    { id: "M4", c: "jp", code: "M4", name: "ニンジャスピナー", fr: "Ninja Spinner", date: "2026-03-13", cards: 83, era: "mega" },
    { id: "M5", c: "jp", code: "M5", name: "アビスアイ", fr: "Abyss Eye", date: "2026-05-22", cards: 81, era: "mega" },
    { id: "M6", c: "jp", code: "M6", name: "ストームエメラルダ", fr: "Storm Emeralda", date: "2026-07-31", cards: 76, era: "mega" },
    { id: "M6a", c: "jp", code: "M6a", name: "30th CELEBRATION", fr: "30ᵉ anniversaire", date: "2026-09-16", cards: 103, era: "anniv" },
    { id: "M7", c: "jp", code: "M7", name: "ハドウシーカー", fr: "Aura Seeker", date: "2026-11-27", era: "mega" },
    { id: "MMP", c: "jp", code: "?", name: "MEGA×MEGAパレード", fr: "MEGA×MEGA Parade", date: "2027-02-19", era: "mega", rumor: true },
    { id: "EXS", c: "jp", code: "ex★", name: "ex★", fr: "Magma Heartbeat · Lightning Impact · Aurora Ripples", date: "2027-05-21", era: "exstar", rumor: true },

    // —— France : Écarlate et Violet ——
    { id: "sv01", c: "fr", code: "EV01", name: "Écarlate et Violet", date: "2023-03-31", cards: 198, era: "sv", set: "sv01", from: ["SV1S", "SV1V"] },
    { id: "sv02", c: "fr", code: "EV02", name: "Évolutions à Paldea", date: "2023-06-09", cards: 193, era: "sv", set: "sv02", from: ["SV1a", "SV2P", "SV2D"] },
    { id: "sv03", c: "fr", code: "EV03", name: "Flammes Obsidiennes", date: "2023-08-11", cards: 197, era: "sv", set: "sv03", from: ["SV3"] },
    { id: "sv03.5", c: "fr", code: "EV3.5", name: "Pokémon 151", date: "2023-09-22", cards: 165, era: "sv", set: "sv03.5", from: ["SV2a"] },
    { id: "sv04", c: "fr", code: "EV04", name: "Faille Paradoxe", date: "2023-11-03", cards: 182, era: "sv", set: "sv04", from: ["SV4K", "SV4M", "SV3a"] },
    { id: "sv04.5", c: "fr", code: "EV4.5", name: "Destinées de Paldea", date: "2024-01-26", cards: 91, era: "sv", set: "sv04.5", from: ["SV4a"] },
    { id: "sv05", c: "fr", code: "EV05", name: "Forces Temporelles", date: "2024-03-22", cards: 162, era: "sv", set: "sv05", from: ["SV5K", "SV5M"] },
    { id: "sv06", c: "fr", code: "EV06", name: "Mascarade Crépusculaire", date: "2024-05-24", cards: 167, era: "sv", set: "sv06", from: ["SV6", "SV5a"] },
    { id: "sv06.5", c: "fr", code: "EV6.5", name: "Fable Nébuleuse", date: "2024-08-02", cards: 64, era: "sv", set: "sv06.5", from: ["SV6a"] },
    { id: "sv07", c: "fr", code: "EV07", name: "Couronne Stellaire", date: "2024-09-13", cards: 142, era: "sv", set: "sv07", from: ["SV7"] },
    { id: "sv08", c: "fr", code: "EV08", name: "Étincelles Déferlantes", date: "2024-11-08", cards: 191, era: "sv", set: "sv08", from: ["SV8", "SV7a"] },
    { id: "sv08.5", c: "fr", code: "EV8.5", name: "Évolutions Prismatiques", date: "2025-01-17", cards: 131, era: "sv", set: "sv08.5", from: ["SV8a"] },
    { id: "sv09", c: "fr", code: "EV09", name: "Aventures Ensemble", date: "2025-03-28", cards: 159, era: "sv", set: "sv09", from: ["SV9"] },
    { id: "sv10", c: "fr", code: "EV10", name: "Rivalités Destinées", date: "2025-05-30", cards: 182, era: "sv", set: "sv10", from: ["SV10", "SV9a"] },
    { id: "sv10.5b", c: "fr", code: "BLK", name: "Foudre Noire", date: "2025-07-17", cards: 86, era: "sv", set: "sv10.5b", from: ["SV11B"] },
    { id: "sv10.5w", c: "fr", code: "WHT", name: "Flamme Blanche", date: "2025-07-17", cards: 86, era: "sv", set: "sv10.5w", from: ["SV11W"] },
    // —— France : Méga-Évolution ——
    { id: "me01", c: "fr", code: "ME01", name: "Méga-Évolution", date: "2025-09-26", cards: 132, era: "mega", set: "me01", from: ["M1L", "M1S"] },
    { id: "me02", c: "fr", code: "ME02", name: "Flammes Fantasmagoriques", date: "2025-11-14", cards: 94, era: "mega", set: "me02", from: ["M2"] },
    { id: "me02.5", c: "fr", code: "ME2.5", name: "Héros Transcendants", date: "2026-01-30", cards: 217, era: "mega", set: "me02.5", from: ["M2a"] },
    { id: "me03", c: "fr", code: "ME03", name: "Équilibre Parfait", date: "2026-03-27", cards: 88, era: "mega", set: "me03", from: ["M3"] },
    { id: "me04", c: "fr", code: "ME04", name: "Chaos Ascendant", date: "2026-05-22", cards: 86, era: "mega", set: "me04", from: ["M4"] },
    { id: "me05", c: "fr", code: "ME05", name: "Nuit Noire", date: "2026-07-17", cards: 84, era: "mega", set: "me05", from: ["M5"] },
    { id: "30th", c: "fr", code: "30C", name: "30ᵉ Anniversaire", date: "2026-09-16", cards: 128, era: "anniv", set: "30th", from: ["M6a"] },
    { id: "me06", c: "fr", code: "ME06", name: "Règne Delta", date: "2026-11-06", cards: 103, era: "mega", set: "me06", from: ["M6"] },
    { id: "me07", c: "fr", code: "ME07", name: "Flowing Fists", fr: "titre français à confirmer", date: "2027-02-06", era: "mega", from: ["M7"] },
  ];

  const ERAS = {
    sv: "Écarlate et Violet", mega: "Méga-Évolution", anniv: "30ᵉ anniversaire", exstar: "Série ex★",
  };
  const COUNTRIES = { jp: "Japon", fr: "France" };

  /* ============ Dates ============ */
  const DAY = 864e5;
  const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const pad = n => String(n).padStart(2, "0");
  // Jour local au format AAAA-MM-JJ
  function isoDay(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function validDay(s) {
    const m = ISO_RE.exec(s || "");
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }
  const utc = s => { const m = ISO_RE.exec(s); return Date.UTC(+m[1], +m[2] - 1, +m[3]); };
  // Nombre de jours de a à b (négatif si b est avant a)
  function daysBetween(a, b) { return Math.round((utc(b) - utc(a)) / DAY); }

  /* ============ Statut ============ */
  // "rumor" (date non officielle à venir), "today", "soon" (dans les 30 jours), "upcoming" ou "out"
  function status(entry, today) {
    const d = daysBetween(today, entry.date);
    if (d < 0) return "out";
    if (entry.rumor) return "rumor";
    if (d === 0) return "today";
    return d <= 30 ? "soon" : "upcoming";
  }

  // Prochaine sortie d'un pays : la première date officielle à venir (aujourd'hui compris) ;
  // à défaut, la première rumeur. null s'il n'y a rien.
  function nextRelease(list, country, today) {
    const ahead = list.filter(e => e.c === country && daysBetween(today, e.date) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    return ahead.find(e => !e.rumor) || ahead[0] || null;
  }

  // Compte à rebours jusqu'à minuit (heure locale) du jour de sortie
  function countdown(date, now) {
    const m = ISO_RE.exec(date);
    const ms = new Date(+m[1], +m[2] - 1, +m[3]).getTime() - now.getTime();
    if (ms <= 0) return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    const s = Math.floor(ms / 1000);
    return { done: false, days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24,
      minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
  }

  /* ============ Japon → France ============ */
  // Jours écoulés entre la première extension japonaise d'origine et la sortie française
  function delayDays(entry, byId) {
    const src = (entry.from || []).map(id => byId[id]).filter(Boolean);
    if (!src.length) return null;
    const first = src.map(e => e.date).sort()[0];
    return daysBetween(first, entry.date);
  }
  // Délai moyen (jours, arrondi) sur les extensions françaises officielles qui ont une origine japonaise
  function averageDelay(list) {
    const byId = indexById(list);
    const ds = list.filter(e => e.c === "fr" && !e.rumor).map(e => delayDays(e, byId)).filter(d => d != null);
    return ds.length ? Math.round(ds.reduce((a, b) => a + b, 0) / ds.length) : null;
  }
  // « 12 jours », « 1 mois », « ≈ 4 mois »
  function humanDelay(days) {
    if (days == null) return "";
    if (days < 45) return `${days} jour${days > 1 ? "s" : ""}`;
    const m = Math.round(days / 30.44);
    return `≈ ${m} mois`;
  }
  function indexById(list) { return Object.fromEntries(list.map(e => [e.id, e])); }

  /* ============ Frise ============ */
  const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.",
    "oct.", "nov.", "déc."];
  // Lignes de la frise, de la plus récente à la plus ancienne :
  //   { type: "year", year }                      — en-tête d'année
  //   { type: "month", key, label, jp: [], fr: [] } — un mois et ses sorties dans chaque pays
  //   { type: "today" }                            — repère « aujourd'hui » (entre le futur et le passé)
  // show : "both" | "jp" | "fr"
  function timeline(list, today, show = "both") {
    const items = list.filter(e => show === "both" || e.c === show)
      .slice().sort((a, b) => b.date.localeCompare(a.date) || a.c.localeCompare(b.c) || a.code.localeCompare(b.code));
    const rows = [];
    let year = null, month = null, todayDone = false;
    for (const e of items) {
      const future = daysBetween(today, e.date) > 0;
      if (!future && !todayDone) {
        todayDone = true;
        rows.push({ type: "today" });
        month = null;            // le mois en cours peut reprendre sous le repère
      }
      const y = e.date.slice(0, 4);
      if (y !== year) { year = y; month = null; rows.push({ type: "year", year: y }); }
      const key = e.date.slice(0, 7);
      if (!month || month.key !== key) {
        month = { type: "month", key, label: MONTHS[+key.slice(5) - 1], jp: [], fr: [] };
        rows.push(month);
      }
      month[e.c].push(e);
    }
    if (!todayDone) rows.unshift({ type: "today" });
    // Un repère placé juste avant un en-tête d'année du passé passe après lui, dans la bonne année
    const i = rows.findIndex(r => r.type === "today");
    if (rows[i + 1]?.type === "year" && rows[i + 1].year === today.slice(0, 4)) {
      rows.splice(i, 2, rows[i + 1], rows[i]);
    }
    return rows;
  }

  // Contrôle de cohérence des données (utilisé par les tests)
  function validate(list) {
    const errors = [];
    const byId = {};
    for (const e of list) {
      if (byId[e.id]) errors.push(`identifiant en double : ${e.id}`);
      byId[e.id] = e;
      if (!COUNTRIES[e.c]) errors.push(`${e.id} : pays inconnu`);
      if (!validDay(e.date)) errors.push(`${e.id} : date invalide`);
      if (!ERAS[e.era]) errors.push(`${e.id} : bloc inconnu`);
      if (!e.name || !e.code) errors.push(`${e.id} : nom ou code manquant`);
    }
    for (const e of list) {
      for (const s of e.from || []) {
        const src = byId[s];
        if (e.c !== "fr") errors.push(`${e.id} : seules les extensions françaises ont une origine`);
        else if (!src || src.c !== "jp") errors.push(`${e.id} : origine japonaise inconnue ${s}`);
        else if (validDay(src.date) && validDay(e.date) && src.date > e.date) errors.push(`${e.id} : sort avant ${s}`);
      }
    }
    return errors;
  }

  return {
    UPDATED, RELEASES, ERAS, COUNTRIES, MONTHS,
    isoDay, validDay, daysBetween, status, nextRelease, countdown,
    delayDays, averageDelay, humanDelay, indexById, timeline, validate,
  };
});

/* ================= Interface (navigateur uniquement) ================= */
(function initCalendarUI(){
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined" || !window.CardfolioCalendar) return;
  const K = window.CardfolioCalendar;
  const byId = K.indexById(K.RELEASES);
  const enc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const LSget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const LSset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué */ } };
  let show = ["both", "jp", "fr"].includes(LSget("pk.calShow", "both")) ? LSget("pk.calShow", "both") : "both";
  let timer = null, observer = null;

  injectStyles();
  window.addEventListener("hashchange", () => { if (location.hash === "#calendrier") render(); });
  if (location.hash === "#calendrier") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", render, { once: true });
    else render();
  }

  /* ---------- Formats ---------- */
  const dateOf = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const longDate = s => dateOf(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortDate = s => dateOf(s).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const flag = c => `<span class="cal-flag ${c}" role="img" aria-label="${K.COUNTRIES[c]}"></span>`;
  const ownedIn = setId => {
    try { return Object.keys(typeof owned === "object" && owned ? owned : {}).filter(k => k.startsWith(setId + "-")).length; }
    catch (e) { return 0; }
  };
  function logoHTML(e) {
    if (e.c !== "fr" || !e.set || typeof setLogo !== "function") return "";
    try { return `<div class="cal-logo">${setLogo({ id: e.set }, { id: e.set.startsWith("sv") ? "sv" : "me" })}</div>`; }
    catch (err) { return ""; }
  }

  /* ---------- Page ---------- */
  function render() {
    const main = document.getElementById("main");
    if (!main) return;
    try { view = "calendar"; current = null; } catch (e) { /* globales absentes (tests) */ }
    document.body.classList.remove("drawer");
    try { if (typeof renderSide === "function") renderSide(); } catch (e) { /* barre latérale pas prête */ }
    const today = K.isoDay(new Date());
    const nJp = K.RELEASES.filter(e => e.c === "jp" && !e.rumor).length;
    const nFr = K.RELEASES.filter(e => e.c === "fr" && !e.rumor).length;
    const avg = K.averageDelay(K.RELEASES);
    main.innerHTML = `<div class="cal" data-show="${show}">
      <section class="cal-hero">
        <div class="cal-sky" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="cal-hero-in">
          <p class="cal-kicker">${flag("jp")} Japon <span aria-hidden="true">→</span> ${flag("fr")} France</p>
          <h1>Calendrier des sorties</h1>
          <p class="cal-lead">Chaque extension naît au Japon puis traverse le monde. Suis les sorties des deux côtés,
            et le chemin de chaque extension jusqu'en France.</p>
          <div class="cal-ticks">${ticket("jp", today)}${ticket("fr", today)}</div>
          <dl class="cal-stats">
            <div><dt>Extensions au Japon</dt><dd>${nJp}</dd></div>
            <div><dt>Extensions en France</dt><dd>${nFr}</dd></div>
            <div><dt>Délai moyen Japon → France</dt><dd>${avg == null ? "—" : `${avg}<small> jours</small>`}</dd></div>
          </dl>
        </div>
      </section>
      <div class="cal-bar">
        <div class="cal-seg" role="group" aria-label="Pays affichés">
          ${[["both", "Les deux"], ["jp", `${flag("jp")}Japon`], ["fr", `${flag("fr")}France`]].map(([v, l]) =>
            `<button type="button" data-cal-show="${v}" aria-pressed="${show === v}">${l}</button>`).join("")}
        </div>
        <div class="cal-years">${years().map(y => `<button type="button" data-cal-year="${y}">${y}</button>`).join("")}
          <button type="button" class="cal-now" data-cal-today>Aujourd'hui</button></div>
      </div>
      <div class="cal-heads" aria-hidden="true"><span>${flag("jp")}Japon</span><span>${flag("fr")}France</span></div>
      <div class="cal-line">
        <svg class="cal-bridges" aria-hidden="true"><defs>
          <linearGradient id="calBridge" x1="0" x2="1"><stop offset="0" stop-color="#ff4d6d"/><stop offset="1" stop-color="#4d8bff"/></linearGradient>
        </defs></svg>
        ${K.timeline(K.RELEASES, today, show).map(r => row(r, today)).join("")}
      </div>
      <p class="cal-note">Dates de sortie officielles en France et au Japon (boosters), d'après TCGdex et les annonces de
        The Pokémon Company. Les dates marquées « rumeur » ne sont pas confirmées. Données à jour au ${shortDate(K.UPDATED)}.</p>
    </div>`;
    bind(main.querySelector(".cal"));
    startTicking();
    window.scrollTo({ top: 0 });
  }

  function years() {
    return [...new Set(K.RELEASES.filter(e => show === "both" || e.c === show).map(e => e.date.slice(0, 4)))].sort().reverse();
  }

  function ticket(c, today) {
    const e = K.nextRelease(K.RELEASES, c, today);
    if (!e) return `<article class="cal-tick ${c}"><header>${flag(c)}Prochaine sortie · ${K.COUNTRIES[c]}</header>
      <p class="cal-tick-name">Aucune date annoncée</p><p class="cal-tick-date">Reviens bientôt !</p></article>`;
    const title = e.c === "jp" && e.name !== e.fr ? `<span lang="ja">${enc(e.name)}</span><small>${enc(e.fr)}</small>` : enc(e.name);
    return `<article class="cal-tick ${c}${e.rumor ? " rumor" : ""}" data-date="${e.date}">
      <header>${flag(c)}Prochaine sortie · ${K.COUNTRIES[c]}${e.rumor ? `<b class="cal-chip rumor">Rumeur</b>` : ""}</header>
      <button type="button" class="cal-tick-name" data-cal-goto="${enc(e.id)}">${title}</button>
      <p class="cal-tick-date">${e.code === "?" ? "" : `<span class="cal-code">${enc(e.code)}</span>`}${longDate(e.date)}</p>
      <div class="cal-clock" aria-live="off">${clock(e.date)}</div>
    </article>`;
  }
  function clock(date) {
    const t = K.countdown(date, new Date());
    if (t.done) return `<p class="cal-out">C'est aujourd'hui !</p>`;
    const cell = (v, l) => `<span><b>${v}</b><small>${l}</small></span>`;
    return cell(t.days, t.days > 1 ? "jours" : "jour") + cell(String(t.hours).padStart(2, "0"), "h")
      + cell(String(t.minutes).padStart(2, "0"), "min") + cell(String(t.seconds).padStart(2, "0"), "s");
  }
  function startTicking() {
    clearInterval(timer);
    timer = setInterval(() => {
      const cal = document.querySelector(".cal");
      if (!cal) { clearInterval(timer); timer = null; observer?.disconnect(); return; }
      cal.querySelectorAll(".cal-tick[data-date]").forEach(t => { t.querySelector(".cal-clock").innerHTML = clock(t.dataset.date); });
    }, 1000);
  }

  function row(r, today) {
    if (r.type === "year") return `<h2 class="cal-year" id="cal-y${r.year}"><span>${r.year}</span></h2>`;
    if (r.type === "today") return `<div class="cal-today" id="cal-today"><span>Aujourd'hui · ${shortDate(today)}</span></div>`;
    return `<div class="cal-row">
      <div class="cal-side jp">${r.jp.map(e => card(e, today)).join("")}</div>
      <div class="cal-spine"><span class="cal-month">${r.label}</span></div>
      <div class="cal-side fr">${r.fr.map(e => card(e, today)).join("")}</div>
    </div>`;
  }

  function card(e, today) {
    const st = K.status(e, today);
    const d = K.daysBetween(today, e.date);
    const chip = st === "out" ? `<b class="cal-chip out">Sortie</b>`
      : st === "rumor" ? `<b class="cal-chip rumor">Rumeur</b>`
      : st === "today" ? `<b class="cal-chip today">Aujourd'hui</b>`
      : `<b class="cal-chip soon">J-${d}</b>`;
    const head = e.c === "jp"
      ? `<p class="cal-ja" lang="ja">${enc(e.name)}</p>${e.fr && e.fr !== e.name ? `<h3>${enc(e.fr)}</h3>` : ""}`
      : `${logoHTML(e)}<h3>${enc(e.name)}</h3>${e.fr ? `<p class="cal-sub">${enc(e.fr)}</p>` : ""}`;
    const meta = [e.cards ? `${e.cards} cartes` : "", K.ERAS[e.era]].filter(Boolean).join(" · ");
    let extra = "";
    if (e.c === "fr" && e.from?.length) {
      const delay = K.delayDays(e, byId);
      extra += `<p class="cal-from">${flag("jp")}<span>D'après ${e.from.map(id =>
        `<button type="button" data-cal-goto="${enc(id)}">${enc(byId[id]?.code || id)}</button>`).join(" + ")}${
        delay === 0 ? " · <b>le même jour</b> qu'au Japon" : delay != null ? ` · <b>${K.humanDelay(delay)}</b> après le Japon` : ""}</span></p>`;
    }
    if (e.c === "jp") {
      const kids = K.RELEASES.filter(f => (f.from || []).includes(e.id));
      if (kids.length) extra += `<p class="cal-from">${flag("fr")}<span>En France : ${kids.map(f =>
        `<button type="button" data-cal-goto="${enc(f.id)}">${enc(f.name)}</button>`).join(", ")}</span></p>`;
    }
    if (e.c === "fr" && e.set && st === "out") {
      const n = ownedIn(e.set);
      extra += `<a class="cal-open" href="#set-${encodeURIComponent(e.set)}">Ouvrir l'extension${n ? ` · <b>${n}</b> carte${n > 1 ? "s" : ""} à moi` : ""} <span aria-hidden="true">→</span></a>`;
    }
    return `<article class="cal-set ${e.c} era-${e.era} st-${st}" id="cal-${enc(e.id)}" data-cal="${enc(e.id)}"
        data-links="${enc([...(e.from || []), ...K.RELEASES.filter(f => (f.from || []).includes(e.id)).map(f => f.id)].join(" "))}">
      <i class="cal-dot" aria-hidden="true"></i>
      <div class="cal-top">${flag(e.c)}<span class="cal-code">${enc(e.code)}</span>${chip}</div>
      ${head}
      <p class="cal-date"><time datetime="${e.date}">${longDate(e.date)}</time></p>
      <p class="cal-meta">${enc(meta)}</p>
      ${extra}
    </article>`;
  }

  /* ---------- Interactions ---------- */
  function bind(cal) {
    cal.addEventListener("click", ev => {
      const s = ev.target.closest("[data-cal-show]");
      if (s) { show = s.dataset.calShow; LSset("pk.calShow", show); render(); return; }
      const y = ev.target.closest("[data-cal-year]");
      if (y) { document.getElementById("cal-y" + y.dataset.calYear)?.scrollIntoView({ behavior: smooth(), block: "start" }); return; }
      if (ev.target.closest("[data-cal-today]")) { document.getElementById("cal-today")?.scrollIntoView({ behavior: smooth(), block: "center" }); return; }
      const g = ev.target.closest("[data-cal-goto]");
      if (g) goTo(g.dataset.calGoto);
    });
    const hl = (el, on) => {
      cal.querySelectorAll(".hl").forEach(x => x.classList.remove("hl"));
      if (!on || !el) { cal.classList.remove("focusing"); return; }
      const ids = [el.dataset.cal, ...(el.dataset.links ? el.dataset.links.split(" ") : [])];
      cal.classList.add("focusing");
      ids.forEach(id => document.getElementById("cal-" + id)?.classList.add("hl"));
      cal.querySelectorAll(".cal-bridges path").forEach(p => { if (ids.includes(p.dataset.a) && ids.includes(p.dataset.b)) p.classList.add("hl"); });
    };
    cal.addEventListener("pointerover", ev => { if (ev.pointerType !== "mouse") return; const c = ev.target.closest(".cal-set"); if (c) hl(c, true); });
    cal.addEventListener("pointerleave", () => hl(null, false));
    cal.addEventListener("focusin", ev => { const c = ev.target.closest(".cal-set"); hl(c, !!c); });
    const line = cal.querySelector(".cal-line");
    observer?.disconnect();
    if (typeof ResizeObserver === "function") { observer = new ResizeObserver(() => drawBridges(cal)); observer.observe(line); }
    drawBridges(cal);
    cal.querySelectorAll(".cal-logo img").forEach(img => img.addEventListener("load", () => drawBridges(cal), { once: true }));
  }
  const smooth = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  function goTo(id) {
    let el = document.getElementById("cal-" + id);
    if (!el && show !== "both") { show = "both"; LSset("pk.calShow", show); render(); el = document.getElementById("cal-" + id); }
    if (!el) return;
    el.scrollIntoView({ behavior: smooth(), block: "center" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }

  // Ponts Japon → France : une courbe relie chaque extension française à ses origines japonaises
  function drawBridges(cal) {
    const svg = cal.querySelector(".cal-bridges"), line = cal.querySelector(".cal-line");
    if (!svg || !line) return;
    svg.querySelectorAll("path").forEach(p => p.remove());
    if (show !== "both" || getComputedStyle(svg).display === "none") return;
    const box = line.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    svg.setAttribute("width", box.width); svg.setAttribute("height", box.height);
    const ns = "http://www.w3.org/2000/svg";
    for (const e of K.RELEASES) {
      if (e.c !== "fr") continue;
      const b = document.getElementById("cal-" + e.id);
      if (!b) continue;
      for (const id of e.from || []) {
        const a = document.getElementById("cal-" + id);
        if (!a) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const x1 = ra.right - box.left, y1 = ra.top + ra.height / 2 - box.top;
        const x2 = rb.left - box.left, y2 = rb.top + rb.height / 2 - box.top;
        const k = Math.max(40, (x2 - x1) * .55);
        const p = document.createElementNS(ns, "path");
        p.setAttribute("d", `M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`);
        p.dataset.a = id; p.dataset.b = e.id;
        if (e.rumor || byId[id]?.rumor || K.status(e, K.isoDay(new Date())) !== "out") p.classList.add("future");
        svg.appendChild(p);
      }
    }
  }

  /* ---------- Styles ---------- */
  function injectStyles() {
    if (document.getElementById("cal-css")) return;
    const st = document.createElement("style");
    st.id = "cal-css";
    st.textContent = `
.cal{--n0:#060a1d;--n1:#0c1233;--n2:#161a4a;--ink:#eef1ff;--dim:#a9b1d6;--jp:#ff4d6d;--fr:#4d8bff;--gold:#ffd36b;
  --glass:#ffffff0d;--edge:#ffffff1c;color:var(--ink);background:linear-gradient(180deg,var(--n1),var(--n0) 340px);
  border-radius:28px;padding:0 0 28px;overflow:hidden;box-shadow:0 30px 80px #0a0f2e55;isolation:isolate}
body:has(.cal) .overview{display:none}
.cal button{font:inherit;color:inherit;cursor:pointer}
.cal-flag{display:inline-block;width:20px;height:14px;border-radius:3px;flex:none;vertical-align:-2px;margin-right:7px;
  box-shadow:0 0 0 1px #0003,0 2px 6px #0004}
.cal-flag.jp{background:radial-gradient(circle at 50% 50%,#d7002c 0 27%,transparent 29%),#fff}
.cal-flag.fr{background:linear-gradient(90deg,#1450b4 0 33.3%,#fff 33.3% 66.6%,#e8293b 66.6%)}
/* —— En-tête —— */
.cal-hero{position:relative;padding:52px 40px 34px;overflow:hidden}
.cal-sky{position:absolute;inset:0;z-index:-1;pointer-events:none;
  background:radial-gradient(60% 70% at 8% 0%,#ff2d5a40,transparent 70%),radial-gradient(60% 70% at 95% 5%,#2f6bff4d,transparent 70%),
  radial-gradient(70% 60% at 50% 120%,#8a4dff33,transparent 70%)}
.cal-sky::before,.cal-sky::after{content:"";position:absolute;inset:0;
  background-image:radial-gradient(1.4px 1.4px at 12% 22%,#fff,transparent),radial-gradient(1px 1px at 28% 68%,#fffc,transparent),
  radial-gradient(1.6px 1.6px at 47% 14%,#fff,transparent),radial-gradient(1px 1px at 63% 48%,#fffa,transparent),
  radial-gradient(1.3px 1.3px at 81% 26%,#fff,transparent),radial-gradient(1px 1px at 91% 72%,#fffb,transparent),
  radial-gradient(1.2px 1.2px at 6% 82%,#fff,transparent),radial-gradient(1px 1px at 37% 90%,#fff9,transparent),
  radial-gradient(1.5px 1.5px at 72% 86%,#fff,transparent),radial-gradient(1px 1px at 55% 62%,#fff8,transparent);
  background-size:520px 320px;animation:cal-twinkle 5s ease-in-out infinite alternate}
.cal-sky::after{background-size:330px 230px;background-position:120px 60px;animation-delay:-2.5s;opacity:.7}
.cal-sky i{position:absolute;width:420px;height:420px;border-radius:50%;filter:blur(70px);opacity:.42;animation:cal-drift 18s ease-in-out infinite alternate}
.cal-sky i:nth-child(1){background:#ff2d5a;left:-140px;top:-180px}
.cal-sky i:nth-child(2){background:#2f6bff;right:-160px;top:-120px;animation-duration:22s}
.cal-sky i:nth-child(3){background:#9b5cff;left:35%;bottom:-300px;animation-duration:26s;opacity:.3}
@keyframes cal-twinkle{from{opacity:.45}to{opacity:1}}
@keyframes cal-drift{to{transform:translate(60px,40px) scale(1.15)}}
.cal-kicker{display:flex;align-items:center;gap:4px;margin:0 0 12px;font:600 13px/1 var(--f-body);letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}
.cal-kicker>span{margin:0 8px}
.cal-hero h1{margin:0;font:800 clamp(36px,6vw,68px)/.95 var(--f-display);letter-spacing:-.045em;
  background:linear-gradient(100deg,#fff 20%,#ffc2cf 45%,#c3d4ff 70%,#fff);background-size:200% 100%;
  -webkit-background-clip:text;background-clip:text;color:transparent;animation:cal-sheen 9s linear infinite}
@keyframes cal-sheen{to{background-position:-200% 0}}
.cal-lead{max-width:620px;margin:16px 0 30px;color:var(--dim);font-size:16px;line-height:1.55}
.cal-ticks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.cal-tick{position:relative;padding:20px 22px 18px;border-radius:22px;background:linear-gradient(160deg,#ffffff14,#ffffff05);
  border:1px solid var(--edge);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);overflow:hidden}
.cal-tick::before{content:"";position:absolute;inset:0 0 auto;height:3px;background:var(--jp)}
.cal-tick.fr::before{background:linear-gradient(90deg,#1450b4 0 33.3%,#fff 33.3% 66.6%,#e8293b 66.6%)}
.cal-tick.jp::after{content:"";position:absolute;right:-60px;top:-60px;width:180px;height:180px;border-radius:50%;
  background:radial-gradient(circle,#ff2d5a55,transparent 70%)}
.cal-tick.fr::after{content:"";position:absolute;right:-60px;top:-60px;width:180px;height:180px;border-radius:50%;
  background:radial-gradient(circle,#2f6bff55,transparent 70%)}
.cal-tick header{display:flex;align-items:center;gap:0;font:600 12px var(--f-body);letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.cal-tick header .cal-chip{margin-left:auto}
.cal .cal-tick-name{display:block;margin:12px 0 4px;padding:0;border:0;background:none;text-align:left;
  font:800 clamp(21px,2.4vw,28px)/1.1 var(--f-display);letter-spacing:-.03em}
.cal .cal-tick-name small{display:block;margin-top:4px;font:500 14px var(--f-body);letter-spacing:0;color:var(--dim)}
.cal-tick-name:hover{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px}
.cal-tick-date{margin:0 0 16px;color:var(--dim);font-size:14px;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.cal-clock{display:flex;gap:10px;min-height:64px}
.cal-clock span{flex:1;display:grid;place-items:center;padding:9px 4px 7px;border-radius:14px;background:#0008;border:1px solid #ffffff14}
.cal-clock b{font:700 clamp(22px,2.6vw,32px)/1 var(--f-mono,ui-monospace,monospace);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.cal-clock small{margin-top:5px;font-size:11px;color:var(--dim);text-transform:uppercase;letter-spacing:.12em}
.cal-tick.rumor .cal-clock span{border-style:dashed}
.cal-out{margin:0;font:800 24px var(--f-display);color:var(--gold)}
.cal-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:22px 0 0}
.cal-stats div{padding:14px 16px;border-radius:16px;background:var(--glass);border:1px solid var(--edge)}
.cal-stats dt{font-size:12px;color:var(--dim)}
.cal-stats dd{margin:4px 0 0;font:800 28px/1 var(--f-display);letter-spacing:-.03em}
.cal-stats dd small{font:500 14px var(--f-body);color:var(--dim)}
/* —— Barre —— */
.cal-bar{position:sticky;top:76px;z-index:5;display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;justify-content:space-between;
  padding:12px 40px;background:#0b1030e6;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border-block:1px solid var(--edge)}
.cal-seg{display:flex;padding:4px;border-radius:999px;background:#0007;border:1px solid var(--edge)}
.cal-seg button{display:flex;align-items:center;border:0;background:none;padding:8px 16px;border-radius:999px;font-weight:600;font-size:14px;color:var(--dim);min-height:40px}
.cal-seg button[aria-pressed=true]{background:linear-gradient(135deg,#ff4d6d,#8a5cff 55%,#4d8bff);color:#fff;box-shadow:0 6px 20px #6a4dff55}
.cal-years{display:flex;flex-wrap:wrap;gap:6px}
.cal-years button{border:1px solid var(--edge);background:var(--glass);border-radius:999px;padding:7px 13px;font:600 13px var(--f-mono,monospace);color:var(--dim);min-height:36px}
.cal-years button:hover{color:#fff;border-color:#fff5}
.cal-years .cal-now{color:var(--gold);border-color:#ffd36b66}
.cal-heads{display:grid;grid-template-columns:1fr 88px 1fr;padding:26px 40px 4px;font:700 13px var(--f-body);letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}
.cal-heads span:first-child{text-align:right}
.cal-heads span:last-child{grid-column:3}
.cal[data-show=jp] .cal-heads,.cal[data-show=fr] .cal-heads{display:none}
/* —— Frise —— */
.cal-line{position:relative;padding:8px 40px 10px}
.cal-line::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;
  background:linear-gradient(180deg,transparent,#ff4d6d 6%,#9b5cff 50%,#4d8bff 94%,transparent);opacity:.6}
.cal-bridges{position:absolute;left:0;top:0;pointer-events:none;overflow:visible;z-index:0}
.cal-bridges path{fill:none;stroke:url(#calBridge);stroke-width:1.4;opacity:.22;transition:opacity .25s,stroke-width .25s}
.cal-bridges path.future{stroke-dasharray:5 6}
.cal-bridges path.hl{opacity:1;stroke-width:2.6;stroke-dasharray:8 7;animation:cal-flow 1s linear infinite;filter:drop-shadow(0 0 6px #9b7bff)}
@keyframes cal-flow{to{stroke-dashoffset:-15}}
.cal-year{position:relative;z-index:1;margin:34px 0 14px;text-align:center;font:800 clamp(56px,9vw,110px)/1 var(--f-display);letter-spacing:-.06em;scroll-margin-top:150px}
.cal-year span{background:linear-gradient(180deg,#ffffff38,#ffffff08);-webkit-background-clip:text;background-clip:text;color:transparent;
  -webkit-text-stroke:1px #ffffff40;padding:0 22px;background-color:transparent}
.cal-row{position:relative;z-index:1;display:grid;grid-template-columns:1fr 88px 1fr;align-items:start;margin:10px 0}
.cal-side{display:grid;gap:12px}
.cal-side.jp{grid-column:1}.cal-side.fr{grid-column:3}
.cal-spine{grid-column:2;display:flex;justify-content:center;padding-top:16px}
.cal-month{padding:5px 11px;border-radius:999px;background:var(--n1);border:1px solid #ffffff30;font:600 12px var(--f-body);
  letter-spacing:.06em;text-transform:uppercase;color:#dfe4ff;box-shadow:0 0 0 5px var(--n0)}
.cal-set{--era:linear-gradient(135deg,#ff4d6d,#9b5cff);position:relative;padding:16px 18px 15px;border-radius:20px;
  background:linear-gradient(160deg,#ffffff12,#ffffff06);border:1px solid var(--edge);
  transition:transform .25s,box-shadow .25s,opacity .25s,border-color .25s;scroll-margin:140px}
.cal-set.era-mega{--era:linear-gradient(135deg,#ffcf5a,#ff7a3d 45%,#c44dff)}
.cal-set.era-anniv{--era:linear-gradient(135deg,#fff1b8,#ffcf5a 40%,#e3a73a)}
.cal-set.era-exstar{--era:linear-gradient(135deg,#5ef3ff,#7b6dff 50%,#ff6df0)}
.cal-set::before{content:"";position:absolute;inset:14px auto 14px -1px;width:3px;border-radius:3px;background:var(--era)}
.cal-side.jp .cal-set::before{left:auto;right:-1px}
.cal-dot{position:absolute;top:22px;width:11px;height:11px;border-radius:50%;background:var(--era);box-shadow:0 0 0 3px var(--n0),0 0 14px #b48cff;z-index:1}
.cal-side.jp .cal-dot{right:-6px}.cal-side.fr .cal-dot{left:-6px}
.cal-set:hover{transform:translateY(-2px);border-color:#ffffff40;box-shadow:0 18px 40px #0007}
.cal.focusing .cal-set:not(.hl){opacity:.45}
.cal-set.hl{border-color:#ffffff66;box-shadow:0 0 0 1px #ffffff2a,0 20px 50px #5a3dff40}
.cal-set.flash{animation:cal-flash 1.6s ease-out}
@keyframes cal-flash{0%,30%{box-shadow:0 0 0 3px var(--gold),0 0 40px #ffd36b99}100%{box-shadow:0 0 0 0 transparent}}
.cal-set.st-soon,.cal-set.st-upcoming,.cal-set.st-today{border-color:transparent;
  background:linear-gradient(160deg,#1a1f52,#10143a) padding-box,conic-gradient(from var(--cal-a,0deg),#ff4d6d,#ffd36b,#4d8bff,#9b5cff,#ff4d6d) border-box;
  animation:cal-spin 6s linear infinite}
@property --cal-a{syntax:"<angle>";inherits:false;initial-value:0deg}
@keyframes cal-spin{to{--cal-a:360deg}}
.cal-set.st-rumor{border-style:dashed;border-color:#ffffff40;background:repeating-linear-gradient(135deg,#ffffff07 0 10px,#ffffff02 10px 20px)}
.cal-top{display:flex;align-items:center;gap:0;margin-bottom:8px}
.cal-top .cal-chip{margin-left:auto}
.cal-code{font:700 12px var(--f-mono,monospace);padding:3px 8px;border-radius:7px;background:#ffffff14;color:#fff;letter-spacing:.04em}
.cal-chip{font:700 11px/1 var(--f-body);letter-spacing:.08em;text-transform:uppercase;padding:5px 9px;border-radius:999px;white-space:nowrap}
.cal-chip.out{background:#ffffff12;color:var(--dim)}
.cal-chip.soon{background:linear-gradient(135deg,#ffd36b,#ff8a5c);color:#2a1300}
.cal-chip.today{background:var(--gold);color:#2a1300;animation:cal-pulse 1.4s ease-in-out infinite}
.cal-chip.rumor{background:#7b6dff2e;color:#cfc8ff;border:1px dashed #a99bff}
@keyframes cal-pulse{50%{box-shadow:0 0 0 6px #ffd36b33}}
.cal-ja{margin:2px 0 2px;font:800 21px/1.2 "Hiragino Sans","Yu Gothic","Noto Sans JP",var(--f-display),sans-serif;letter-spacing:.01em}
.cal-set h3{margin:0;font:700 17px/1.25 var(--f-display);letter-spacing:-.02em}
.cal-set.jp h3{font:500 14px/1.35 var(--f-body);color:var(--dim)}
.cal-sub{margin:2px 0 0;font-size:13px;color:var(--dim);font-style:italic}
.cal-logo{height:54px;margin:2px 0 8px;display:flex;align-items:center}
.cal-logo img.logo{max-height:54px;max-width:190px;object-fit:contain;filter:drop-shadow(0 4px 12px #0008)}
.cal-logo .set-code{display:none}
.cal-logo:not(:has(img)){display:none}
.cal-date{margin:8px 0 0;font-size:14px;color:#dfe4ff}
.cal-date time::first-letter{text-transform:uppercase}
.cal-meta{margin:2px 0 0;font-size:12.5px;color:var(--dim)}
.cal-from{display:flex;align-items:flex-start;margin:11px 0 0;padding-top:10px;border-top:1px solid #ffffff14;font-size:13px;color:var(--dim);line-height:1.5}
.cal-from .cal-flag{margin-top:3px}
.cal-from b{color:#fff}
.cal-from button{border:0;background:none;padding:0;color:#c8d4ff;font-weight:600;text-decoration:underline;text-decoration-color:#c8d4ff66;text-underline-offset:3px}
.cal-from button:hover{color:#fff}
.cal-open{display:inline-flex;gap:6px;margin-top:10px;font-size:13px;font-weight:600;color:var(--gold);text-decoration:none}
.cal-open:hover{text-decoration:underline}
.cal-today{position:relative;z-index:2;display:flex;justify-content:center;margin:26px -40px;scroll-margin:200px}
.cal-today::before{content:"";position:absolute;left:0;right:0;top:50%;height:2px;
  background:linear-gradient(90deg,transparent,var(--gold) 20%,var(--gold) 80%,transparent);box-shadow:0 0 18px var(--gold)}
.cal-today span{position:relative;padding:8px 18px;border-radius:999px;background:var(--gold);color:#2a1300;
  font:800 13px var(--f-body);letter-spacing:.08em;text-transform:uppercase;box-shadow:0 0 0 6px var(--n0),0 0 30px #ffd36b88}
.cal-note{margin:26px 40px 0;font-size:12.5px;color:var(--dim);line-height:1.6;max-width:760px}
/* Un seul pays : frise à une voie */
.cal[data-show=jp] .cal-line::before,.cal[data-show=fr] .cal-line::before{left:84px}
.cal[data-show=jp] .cal-row,.cal[data-show=fr] .cal-row{grid-template-columns:88px 1fr}
.cal[data-show=jp] .cal-spine,.cal[data-show=fr] .cal-spine{grid-column:1;grid-row:1}
.cal[data-show=jp] .cal-side,.cal[data-show=fr] .cal-side{grid-column:2;grid-row:1}
.cal[data-show=jp] .cal-side:empty,.cal[data-show=fr] .cal-side:empty{display:none}
.cal[data-show=jp] .cal-side .cal-dot,.cal[data-show=fr] .cal-side .cal-dot{left:-6px;right:auto}
.cal[data-show=jp] .cal-side.jp .cal-set::before{left:-1px;right:auto}
.cal[data-show=jp] .cal-side,.cal[data-show=fr] .cal-side{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
.cal[data-show=jp] .cal-year,.cal[data-show=fr] .cal-year{text-align:left;padding-left:60px}
@media(max-width:860px){
  .cal{border-radius:22px;margin:0 -4px}
  .cal-hero{padding:34px 20px 24px}
  .cal-ticks,.cal-stats{grid-template-columns:minmax(0,1fr)}
  .cal-stats{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
  .cal-stats div{padding:10px}
  .cal-stats dt{font-size:11px}
  .cal-stats dd{font-size:22px}
  .cal-bar{top:0;padding:10px 14px}
  .cal-seg{flex:1}.cal-seg button{flex:1;justify-content:center;padding:8px 8px}
  .cal-years{overflow-x:auto;flex-wrap:nowrap;max-width:100%;scrollbar-width:none}
  .cal-heads{display:none}
  .cal-line{padding:6px 14px 6px}
  .cal-line::before,.cal[data-show=jp] .cal-line::before,.cal[data-show=fr] .cal-line::before{left:36px}
  .cal-bridges{display:none}
  .cal-row,.cal[data-show=jp] .cal-row,.cal[data-show=fr] .cal-row{grid-template-columns:44px minmax(0,1fr)}
  .cal-spine,.cal[data-show] .cal-spine{grid-column:1;grid-row:1 / span 2;padding-top:12px}
  .cal-month{writing-mode:vertical-rl;transform:rotate(180deg);padding:10px 4px;font-size:11px}
  .cal-side,.cal[data-show] .cal-side{grid-column:2;grid-template-columns:minmax(0,1fr)}
  .cal-side.jp{grid-row:1}.cal-side.fr{grid-row:2}
  .cal-side:empty{display:none}
  .cal-row:has(.cal-side.jp:not(:empty)):has(.cal-side.fr:not(:empty)) .cal-side.fr{margin-top:12px}
  .cal-side .cal-dot,.cal[data-show] .cal-side .cal-dot{left:-6px;right:auto;width:10px;height:10px}
  .cal-side.jp .cal-set::before{left:-1px;right:auto}
  .cal-year,.cal[data-show] .cal-year{text-align:left;padding-left:30px;margin:24px 0 8px}
  .cal-today{margin:20px -14px}
  .cal-note{margin:20px 18px 0}
}
@media(prefers-reduced-motion:reduce){
  .cal *,.cal *::before,.cal *::after{animation:none!important;transition:none!important}
}`;
    document.head.appendChild(st);
  }

  window.CalendarUI = { render };
})();
