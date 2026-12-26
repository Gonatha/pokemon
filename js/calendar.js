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
   * code  : code imprimé sur les cartes          name : nom en français (traduit pour le Japon)
   * note  : précision éventuelle sur le nom       date : sortie (AAAA-MM-JJ, heure locale)
   * cards : cartes numérotées (hors secrètes)    era  : "sv" | "mega" | "anniv" | "exstar"
   * set   : identifiant TCGdex (ouvre l'extension dans l'app)
   * from  : extensions japonaises dont l'extension française est adaptée
   * rumor : date non officielle (fuite, dépôt de marque…)
   */
  const UPDATED = "2026-12-19";
  const RELEASES = [
    // —— Japon : Écarlate et Violet ——
    { id: "SV1S", c: "jp", code: "SV1S", name: "Écarlate ex", date: "2023-01-20", cards: 78, era: "sv" },
    { id: "SV1V", c: "jp", code: "SV1V", name: "Violet ex", date: "2023-01-20", cards: 78, era: "sv" },
    { id: "SV1a", c: "jp", code: "SV1a", name: "Triple Rythme", date: "2023-03-10", cards: 73, era: "sv" },
    { id: "SV2P", c: "jp", code: "SV2P", name: "Péril des Neiges", date: "2023-04-14", cards: 71, era: "sv" },
    { id: "SV2D", c: "jp", code: "SV2D", name: "Explosion d'Argile", date: "2023-04-14", cards: 71, era: "sv" },
    { id: "SV2a", c: "jp", code: "SV2a", name: "Pokémon 151", date: "2023-06-16", cards: 165, era: "sv" },
    { id: "SV3", c: "jp", code: "SV3", name: "Le Souverain de la Flamme Noire", date: "2023-07-28", cards: 108, era: "sv" },
    { id: "SV3a", c: "jp", code: "SV3a", name: "Vague Déchaînée", date: "2023-09-22", cards: 62, era: "sv" },
    { id: "SV4K", c: "jp", code: "SV4K", name: "Le Rugissement Ancien", date: "2023-10-27", cards: 66, era: "sv" },
    { id: "SV4M", c: "jp", code: "SV4M", name: "L'Éclair du Futur", date: "2023-10-27", cards: 66, era: "sv" },
    { id: "SV4a", c: "jp", code: "SV4a", name: "Trésor Chromatique ex", date: "2023-12-01", cards: 190, era: "sv" },
    { id: "SV5K", c: "jp", code: "SV5K", name: "Force Sauvage", date: "2024-01-26", cards: 71, era: "sv" },
    { id: "SV5M", c: "jp", code: "SV5M", name: "Cyber-Juge", date: "2024-01-26", cards: 71, era: "sv" },
    { id: "SV5a", c: "jp", code: "SV5a", name: "Brume Pourpre", date: "2024-03-22", cards: 66, era: "sv" },
    { id: "SV6", c: "jp", code: "SV6", name: "Le Masque Changeant", date: "2024-04-26", cards: 101, era: "sv" },
    { id: "SV6a", c: "jp", code: "SV6a", name: "Vagabond de la Nuit", date: "2024-06-07", cards: 64, era: "sv" },
    { id: "SV7", c: "jp", code: "SV7", name: "Miracle Stellaire", date: "2024-07-19", cards: 102, era: "sv" },
    { id: "SV7a", c: "jp", code: "SV7a", name: "Paradis Dragona", date: "2024-09-13", cards: 64, era: "sv" },
    { id: "SV8", c: "jp", code: "SV8", name: "Briseur Électrique", date: "2024-10-18", cards: 106, era: "sv" },
    { id: "SV8a", c: "jp", code: "SV8a", name: "Festival Téracristal ex", date: "2024-12-06", cards: 187, era: "sv" },
    { id: "SV9", c: "jp", code: "SV9", name: "Partenaires de Combat", date: "2025-01-24", cards: 100, era: "sv" },
    { id: "SV9a", c: "jp", code: "SV9a", name: "L'Arène du Vent Brûlant", date: "2025-03-14", cards: 63, era: "sv" },
    { id: "SV10", c: "jp", code: "SV10", name: "La Gloire de la Team Rocket", date: "2025-04-18", cards: 98, era: "sv" },
    { id: "SV11B", c: "jp", code: "SV11B", name: "Foudre Noire", date: "2025-06-06", cards: 86, era: "sv" },
    { id: "SV11W", c: "jp", code: "SV11W", name: "Flamme Blanche", date: "2025-06-06", cards: 86, era: "sv" },
    // —— Japon : Méga-Évolution ——
    { id: "M1L", c: "jp", code: "M1L", name: "Méga Bravoure", date: "2025-08-01", cards: 63, era: "mega" },
    { id: "M1S", c: "jp", code: "M1S", name: "Méga Symphonie", date: "2025-08-01", cards: 63, era: "mega" },
    { id: "M2", c: "jp", code: "M2", name: "Inferno X", date: "2025-09-26", cards: 80, era: "mega" },
    { id: "M2a", c: "jp", code: "M2a", name: "Méga Rêve ex", date: "2025-11-28", cards: 193, era: "mega" },
    { id: "M3", c: "jp", code: "M3", name: "Néant Zéro", date: "2026-01-23", cards: 80, era: "mega" },
    { id: "M4", c: "jp", code: "M4", name: "Toupie Ninja", date: "2026-03-13", cards: 83, era: "mega" },
    { id: "M5", c: "jp", code: "M5", name: "Œil des Abysses", date: "2026-05-22", cards: 81, era: "mega" },
    { id: "M6", c: "jp", code: "M6", name: "Tempête Émeraude", date: "2026-07-31", cards: 76, era: "mega" },
    { id: "M6a", c: "jp", code: "M6a", name: "Célébration des 30 ans", date: "2026-09-16", cards: 103, era: "anniv" },
    { id: "M7", c: "jp", code: "M7", name: "Chercheur d'Aura", date: "2026-11-27", era: "mega" },
    { id: "MMP", c: "jp", code: "?", name: "Parade Méga × Méga", date: "2027-02-19", era: "mega", rumor: true },
    { id: "EXS", c: "jp", code: "ex★", name: "Battement de Magma, Impact Foudroyant, Ondes Aurorales", date: "2027-05-21", era: "exstar", rumor: true },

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
    { id: "me07", c: "fr", code: "ME07", name: "Poings Fluides", note: "titre français provisoire", date: "2027-02-06", era: "mega", from: ["M7"] },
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

  // Jours de CALENDRIER jusqu'à la sortie (0 = aujourd'hui, 1 = demain, négatif = passée), comme la frise (J-13).
  // Le compte à rebours arrondissait une durée : quand un changement d'heure tombait avant la sortie (une
  // journée de 25 h), il disait « dans 14 jours » quand la frise disait J-13 (architecte, Europe/Paris).
  function daysUntil(date, now) { return daysBetween(isoDay(now), date); }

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
    isoDay, validDay, daysBetween, status, nextRelease, daysUntil,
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
  let timer = null, observer = null, jour = null;   // jour : la date avec laquelle la page a été dessinée

  injectStyles();
  // Position de lecture dans la frise, rendue à chaque arrivée sur le calendrier pendant la séance (Précédent
  // après « Ouvrir l'extension », ou le menu « Plus ») : avant, on retombait tout en haut et il fallait
  // redescendre chercher la suivante (avocat). Relevée en continu (la page suivante remonte déjà en haut avant
  // qu'on sache qu'on est parti), sous forme d'une CARTE REPÈRE et de sa hauteur à l'écran, pas d'un scrollY :
  // des logos introuvables disparaissent après coup et décalaient tout (jusqu'à 782 px, testeur).
  let lu = null, releve = 0;
  // Carte repère : la première visible, et sa hauteur à l'écran
  function relever(cal) {
    const repere = [...cal.querySelectorAll(".cal-set[id]")].find(x => x.getBoundingClientRect().bottom > 0);
    return { y: window.scrollY, id: repere?.id || null, top: repere ? repere.getBoundingClientRect().top : 0 };
  }
  window.addEventListener("scroll", () => {
    if (releve) return;
    releve = requestAnimationFrame(() => {
      releve = 0;
      const cal = document.querySelector("#main > .cal");
      if (location.hash !== "#calendrier" || !cal) return;
      lu = relever(cal);
    });
  }, { passive: true });
  // Ramène la carte repère à sa hauteur d'avant ; recommence tant que la page change de hauteur (logos qui
  // tombent) pendant 3 s, sauf si l'utilisateur touche, défile ou tape entre-temps
  function rendrePosition(m, cal) {
    let ro = null;
    const caler = () => {
      // Page quittée pendant le recalage (Précédent rapide) : surtout ne pas défiler la page suivante (relecteur)
      if (!cal.isConnected || location.hash !== "#calendrier") { fin(); return; }
      const el = m.id && document.getElementById(m.id);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - m.top); else window.scrollTo({ top: m.y });
    };
    const fin = () => { ro?.disconnect(); for (const ev of GESTES) removeEventListener(ev, fin); };
    caler();
    if (typeof ResizeObserver !== "function") return;
    ro = new ResizeObserver(caler);
    ro.observe(cal);
    for (const ev of GESTES) addEventListener(ev, fin, { once: true, passive: true });
    setTimeout(fin, 3000);
  }
  const GESTES = ["wheel", "touchstart", "keydown", "pointerdown"];
  window.addEventListener("hashchange", () => { if (location.hash === "#calendrier") render(lu); });
  if (location.hash === "#calendrier") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => render(), { once: true });
    else render();
  }

  /* ---------- Formats ---------- */
  const dateOf = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const longDate = s => dateOf(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const shortDate = s => dateOf(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const flag = c => `<span class="cal-flag ${c}" role="img" aria-label="${K.COUNTRIES[c]}"></span>`;
  const code = e => e.code === "?" ? "" : `<span class="cal-code">${enc(e.code)}</span>`;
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
  // m : position à rendre (arrivée sur la page) ; sans elle, en haut (1re visite, autre pays affiché)
  function render(m) {
    const main = document.getElementById("main");
    if (!main) return;
    try { view = "calendar"; current = null; } catch (e) { /* globales absentes */ }
    try { if (typeof renderSide === "function") renderSide(); } catch (e) { /* barre latérale pas prête */ }
    const today = jour = K.isoDay(new Date());
    const nJp = K.RELEASES.filter(e => e.c === "jp" && !e.rumor).length;
    const nFr = K.RELEASES.filter(e => e.c === "fr" && !e.rumor).length;
    const avg = K.averageDelay(K.RELEASES);
    main.innerHTML = `<div class="cal" data-show="${show}">
      <header class="cal-head">
        <h1>Calendrier des sorties</h1>
        <p class="cal-lead">Les extensions sortent d'abord au Japon, puis arrivent en France quelques mois plus tard.
          Retrouve ici les dates des deux pays, et d'où vient chaque extension française.</p>
      </header>
      <div class="cal-next">${ticket("fr", today)}${ticket("jp", today)}</div>
      <p class="cal-facts"><span><b>${nJp}</b> extensions au Japon</span><span><b>${nFr}</b> en France</span>${
        avg == null ? "" : `<span>En moyenne, <b>${K.humanDelay(avg)}</b> d'écart</span>`}</p>
      <div class="cal-bar">
        <div class="cal-seg" role="group" aria-label="Pays affichés">
          ${[["both", "Les deux"], ["fr", `${flag("fr")}France`], ["jp", `${flag("jp")}Japon`]].map(([v, l]) =>
            `<button type="button" data-cal-show="${v}" aria-pressed="${show === v}">${l}</button>`).join("")}
        </div>
        <nav class="cal-years" aria-label="Aller à l'année"><button type="button" class="cal-now" data-cal-today>Aujourd'hui</button>${years().map(y => `<button type="button" data-cal-year="${y}">${y}</button>`).join("")}</nav>
      </div>
      <div class="cal-cols" aria-hidden="true"><span>${flag("jp")}Japon</span><span>${flag("fr")}France</span></div>
      <div class="cal-line">
        <svg class="cal-bridges" aria-hidden="true"></svg>
        ${K.timeline(K.RELEASES, today, show).map(r => row(r, today)).join("")}
      </div>
      <p class="cal-note">Dates de sortie des boosters en France et au Japon, d'après TCGdex et les annonces de
        The Pokémon Company. Les noms japonais sont traduits en français. Les dates marquées « rumeur » ne sont pas
        confirmées. Données à jour au ${shortDate(K.UPDATED)}.</p>
    </div>`;
    bind(main.querySelector(".cal"));
    startTicking();
    if (m) rendrePosition(m, main.querySelector(".cal")); else window.scrollTo({ top: 0 });
  }

  function years() {
    return [...new Set(K.RELEASES.filter(e => show === "both" || e.c === show).map(e => e.date.slice(0, 4)))].sort().reverse();
  }

  function ticket(c, today) {
    const e = K.nextRelease(K.RELEASES, c, today);
    const label = `<p class="cal-next-lbl">${flag(c)}Prochaine sortie ${c === "fr" ? "en France" : "au Japon"}</p>`;
    if (!e) return `<article class="cal-next-card">${label}<p class="cal-next-name">Pas encore de date annoncée</p></article>`;
    return `<article class="cal-next-card${e.rumor ? " rumor" : ""}" data-date="${e.date}">
      ${label}
      <div class="cal-count">${count(e.date)}</div>
      <button type="button" class="cal-next-name" data-cal-goto="${enc(e.id)}">${enc(e.name)}</button>
      <p class="cal-next-date">${code(e)}${longDate(e.date)}${e.rumor ? ` <span class="cal-tag rumor">Rumeur</span>` : ""}</p>
    </article>`;
  }
  function count(date) {
    const d = K.daysUntil(date, new Date());   // même compte que la frise (J-…)
    if (d <= 0) return `<b>Aujourd'hui</b>`;
    if (d === 1) return `<b>Demain</b>`;
    return `<span class="cal-in">dans</span><b>${d}</b><span>jours</span>`;
  }
  // Chaque minute, et au retour de l'app au premier plan : un nouveau jour redessine toute la page (frise,
  // repère « Aujourd'hui », étiquettes J-n, prochaine sortie) à la même position de lecture. Avant, seuls les
  // comptes à rebours suivaient : laissé ouvert la veille, le calendrier disait « Aujourd'hui » pour une sortie
  // passée (testeur, architecte).
  function tick() {
    const cal = document.querySelector("#main > .cal");
    if (!cal || location.hash !== "#calendrier") { clearInterval(timer); timer = null; observer?.disconnect(); return; }
    if (document.hidden) return;   // onglet caché : le retour au premier plan (visibilitychange) s'en charge
    if (K.isoDay(new Date()) !== jour) {
      // Tout en haut : on y reste (la carte repère, en bas d'écran, ferait défiler si les prochaines sorties
      // changent de hauteur — testeur). Le focus clavier revient sur le même bouton ou la même carte.
      const f = document.activeElement, cle = f && cal.contains(f) ? focusCle(f) : null;
      render(window.scrollY > 0 ? relever(cal) : null);
      const neuf = document.querySelector("#main > .cal");
      if (cle && neuf) cle(neuf)?.focus({ preventScroll: true });
      return;
    }
    cal.querySelectorAll(".cal-next-card[data-date]").forEach(t => { t.querySelector(".cal-count").innerHTML = count(t.dataset.date); });
  }
  // Retrouve, après un redessin, l'élément qui avait le focus : bouton du calendrier (par son attribut), ou le
  // même lien/bouton de la même carte (par son rang dans la carte)
  function focusCle(el) {
    for (const k of ["calShow", "calYear", "calGoto", "calToday"]) {
      if (!(k in el.dataset)) continue;
      const attr = "data-" + k.replace(/[A-Z]/g, c => "-" + c.toLowerCase()), v = el.dataset[k];
      return cal => [...cal.querySelectorAll(`[${attr}]`)].find(x => x.getAttribute(attr) === v);
    }
    const carte = el.closest(".cal-set[id]");
    if (!carte) return null;
    const rang = [...carte.querySelectorAll("a, button")].indexOf(el);
    return rang < 0 ? null : cal => cal.querySelector(`[id="${carte.id}"]`)?.querySelectorAll("a, button")[rang];
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && timer) tick(); });
  function startTicking() {
    clearInterval(timer);
    timer = setInterval(tick, 60000);
  }

  function row(r, today) {
    if (r.type === "year") return `<h2 class="cal-year" id="cal-y${r.year}">${r.year}</h2>`;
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
    const tag = st === "rumor" ? `<span class="cal-tag rumor">Rumeur</span>`
      : st === "today" ? `<span class="cal-tag soon">Aujourd'hui</span>`
      : st === "out" ? "" : `<span class="cal-tag soon">J-${d}</span>`;
    const kids = K.RELEASES.filter(f => (f.from || []).includes(e.id));
    const meta = [e.cards ? `${e.cards} cartes` : "", K.ERAS[e.era]].filter(Boolean).join(" · ");
    let extra = "";
    if (e.c === "fr" && e.from?.length) {
      const delay = K.delayDays(e, byId);
      extra += `<p class="cal-link">Adaptée de ${e.from.map(id =>
        `<button type="button" data-cal-goto="${enc(id)}">${enc(byId[id]?.name || id)}</button>`).join(", ")}${
        delay === 0 ? ", sortie le même jour" : delay != null ? `, ${K.humanDelay(delay)} plus tard` : ""}</p>`;
    }
    if (kids.length) extra += `<p class="cal-link">En France : ${kids.map(f =>
      `<button type="button" data-cal-goto="${enc(f.id)}">${enc(f.name)}</button>`).join(", ")}</p>`;
    if (e.c === "fr" && e.set && st === "out") {
      const n = ownedIn(e.set);
      extra += `<a class="cal-open" href="#set-${encodeURIComponent(e.set)}">Ouvrir l'extension${n ? ` · ${n} carte${n > 1 ? "s" : ""} à moi` : ""}</a>`;
    }
    return `<article class="cal-set ${e.c} st-${st}" id="cal-${enc(e.id)}" data-cal="${enc(e.id)}"
        data-links="${enc([...(e.from || []), ...kids.map(f => f.id)].join(" "))}">
      <div class="cal-top">${flag(e.c)}${code(e)}<time datetime="${e.date}">${longDate(e.date)}</time>${tag}</div>
      ${logoHTML(e)}
      <h3>${enc(e.name)}</h3>${e.note ? `<p class="cal-sub">${enc(e.note)}</p>` : ""}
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
    const hl = el => {
      cal.querySelectorAll(".hl").forEach(x => x.classList.remove("hl"));
      cal.classList.toggle("focusing", !!el);
      if (!el) return;
      const ids = [el.dataset.cal, ...(el.dataset.links ? el.dataset.links.split(" ") : [])];
      ids.forEach(id => document.getElementById("cal-" + id)?.classList.add("hl"));
      cal.querySelectorAll(".cal-bridges path").forEach(p => { if (ids.includes(p.dataset.a) && ids.includes(p.dataset.b)) p.classList.add("hl"); });
    };
    cal.addEventListener("pointerover", ev => { if (ev.pointerType === "mouse") hl(ev.target.closest(".cal-set")); });
    cal.addEventListener("pointerleave", () => hl(null));
    cal.addEventListener("focusin", ev => hl(ev.target.closest(".cal-set")));
    const line = cal.querySelector(".cal-line");
    observer?.disconnect();
    if (typeof ResizeObserver === "function") { observer = new ResizeObserver(() => drawBridges(cal)); observer.observe(line); }
    drawBridges(cal);
  }
  const smooth = () => matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  function goTo(id) {
    let el = document.getElementById("cal-" + id);
    if (!el && show !== "both") { show = "both"; LSset("pk.calShow", show); render(); el = document.getElementById("cal-" + id); }
    if (!el) return;
    el.scrollIntoView({ behavior: smooth(), block: "center" });
    el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  }

  // Liens Japon → France : un trait discret relie chaque extension française à ses origines japonaises
  function drawBridges(cal) {
    const svg = cal.querySelector(".cal-bridges"), line = cal.querySelector(".cal-line");
    if (!svg || !line) return;
    svg.replaceChildren();
    if (show !== "both" || getComputedStyle(svg).display === "none") return;
    const box = line.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    svg.setAttribute("width", box.width); svg.setAttribute("height", box.height);
    for (const e of K.RELEASES) {
      const b = e.c === "fr" && document.getElementById("cal-" + e.id);
      if (!b) continue;
      for (const id of e.from || []) {
        const a = document.getElementById("cal-" + id);
        if (!a) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const x1 = ra.right - box.left, y1 = ra.top + 22 - box.top;
        const x2 = rb.left - box.left, y2 = rb.top + 22 - box.top;
        const k = Math.max(30, (x2 - x1) * .5);
        const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
        p.setAttribute("d", `M${x1},${y1} C${x1 + k},${y1} ${x2 - k},${y2} ${x2},${y2}`);
        p.dataset.a = id; p.dataset.b = e.id;
        svg.appendChild(p);
      }
    }
  }

  /* ---------- Styles (couleurs du thème de l'app, clair comme sombre) ---------- */
  function injectStyles() {
    if (document.getElementById("cal-css")) return;
    const st = document.createElement("style");
    st.id = "cal-css";
    st.textContent = `
body:has(.cal) .overview{display:none}
.cal{max-width:1080px;margin:0 auto;padding-bottom:20px}
.cal button{font:inherit;color:inherit;cursor:pointer}
.cal-flag{display:inline-block;width:16px;height:11px;border-radius:2px;flex:none;margin-right:7px;vertical-align:-1px;box-shadow:0 0 0 1px #0002}
.cal-flag.jp{background:radial-gradient(circle,#c8102e 0 26%,transparent 29%),#fff}
.cal-flag.fr{background:linear-gradient(90deg,#1d4fa3 0 33.3%,#fff 33.3% 66.6%,#d6303c 66.6%)}
.cal-head{padding:12px 0 22px}
.cal-head h1{margin:0;font:800 34px/1.1 var(--f-display);letter-spacing:-.04em}
.cal-lead{margin:10px 0 0;max-width:600px;color:var(--muted);font-size:15px;line-height:1.55}
.cal-next{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
.cal-next-card{padding:18px 20px;border:1px solid var(--line);border-radius:16px;background:var(--surface);box-shadow:var(--shadow)}
.cal-next-card.rumor{border-style:dashed}
.cal-next-lbl{display:flex;align-items:center;margin:0;font-size:13px;font-weight:600;color:var(--muted)}
.cal-count{display:flex;align-items:baseline;gap:8px;margin:12px 0 2px;color:var(--fg)}
.cal-count b{font:800 46px/1 var(--f-display);letter-spacing:-.04em;font-variant-numeric:tabular-nums}
.cal-count span{font-size:15px;color:var(--muted)}
.cal .cal-next-name{display:block;margin:6px 0 2px;padding:0;border:0;background:none;text-align:left;font:700 18px/1.3 var(--f-display);letter-spacing:-.02em}
.cal .cal-next-name:hover{text-decoration:underline;text-underline-offset:3px}
.cal-next-date{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:0;color:var(--muted);font-size:14px}
.cal-facts{display:flex;flex-wrap:wrap;gap:6px 22px;margin:16px 2px 0;color:var(--muted);font-size:14px}
.cal-facts b{color:var(--fg)}
.cal-bar{position:sticky;top:76px;z-index:5;display:flex;flex-wrap:wrap;gap:10px 16px;align-items:center;justify-content:space-between;
  margin:26px 0 0;padding:10px 0;background:var(--bg);border-bottom:1px solid var(--line)}
.cal-seg{display:flex;gap:2px;padding:3px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.cal-seg button{display:flex;align-items:center;border:0;background:none;padding:7px 14px;border-radius:7px;font-weight:500;color:var(--muted);min-height:36px}
.cal-seg button[aria-pressed=true]{background:var(--tint);color:var(--ok);font-weight:600}
.cal-years{display:flex;flex-wrap:wrap;gap:2px}
.cal-years button{border:0;background:none;border-radius:7px;padding:7px 10px;font-weight:500;color:var(--muted);min-height:36px;font-variant-numeric:tabular-nums}
.cal-years button:hover{background:var(--surface-2);color:var(--fg)}
.cal-years .cal-now{color:var(--ok)}
.cal-cols{display:grid;grid-template-columns:1fr 80px 1fr;padding:22px 0 0;font-size:13px;font-weight:600;color:var(--muted)}
.cal-cols span{display:flex;align-items:center}
.cal-cols span:first-child{justify-content:flex-end}
.cal-cols span:last-child{grid-column:3}
.cal[data-show=jp] .cal-cols,.cal[data-show=fr] .cal-cols{display:none}
.cal-line{position:relative;padding:4px 0 8px}
.cal-line::before{content:"";position:absolute;left:50%;top:0;bottom:0;width:1px;background:var(--line)}
.cal-bridges{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
.cal-bridges path{fill:none;stroke:var(--line);stroke-width:1.2;transition:stroke .2s}
.cal-bridges path.hl{stroke:var(--accent);stroke-width:1.6}
.cal-year{position:relative;margin:30px 0 10px;text-align:center;font:700 22px/1 var(--f-display);letter-spacing:-.02em;color:var(--fg);scroll-margin-top:150px}
.cal-year{background:linear-gradient(var(--bg),var(--bg)) center/76px 100% no-repeat}
.cal-row{position:relative;display:grid;grid-template-columns:1fr 80px 1fr;align-items:start;margin:12px 0}
.cal-side{display:grid;gap:10px;align-content:start}
.cal-side.jp{grid-column:1}.cal-side.fr{grid-column:3}
.cal-spine{grid-column:2;display:flex;justify-content:center;padding-top:12px}
.cal-month{position:relative;padding:2px 8px;background:var(--bg);font-size:12px;font-weight:600;color:var(--muted)}
.cal-set{position:relative;padding:13px 16px 14px;border:1px solid var(--line);border-radius:14px;background:var(--surface);
  box-shadow:var(--shadow);transition:opacity .2s,border-color .2s;scroll-margin:150px}
.cal-set.st-soon,.cal-set.st-upcoming,.cal-set.st-today{border-color:color-mix(in srgb,var(--accent) 45%,var(--line))}
.cal-set.st-rumor{border-style:dashed;box-shadow:none;background:transparent}
.cal.focusing .cal-set:not(.hl){opacity:.5}
.cal-set.hl{border-color:var(--accent)}
.cal-set.flash{animation:cal-flash 1.4s ease-out}
@keyframes cal-flash{0%,40%{box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 35%,transparent)}100%{box-shadow:var(--shadow)}}
.cal-top{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)}
.cal-top .cal-flag{margin-right:0}
.cal-top time{flex:1}
.cal-top time::first-letter{text-transform:uppercase}
.cal-code{font:500 12px var(--f-mono);color:var(--muted);padding:1px 6px;border-radius:5px;background:var(--surface-2)}
.cal-tag{font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;white-space:nowrap}
.cal-tag.soon{background:color-mix(in srgb,var(--accent) 14%,transparent);color:var(--accent)}
.cal-tag.rumor{border:1px dashed var(--line);color:var(--muted)}
.cal-set h3{margin:8px 0 0;font:700 16px/1.3 var(--f-display);letter-spacing:-.02em}
.cal-sub{margin:1px 0 0;font-size:13px;color:var(--muted);font-style:italic}
.cal-meta{margin:2px 0 0;font-size:13px;color:var(--muted)}
.cal-logo{margin:10px 0 0;height:36px;display:flex;align-items:center}
.cal-logo img.logo{max-height:36px;max-width:150px;object-fit:contain}
.cal-logo .set-code,.cal-logo:not(:has(img)){display:none}
.cal-link{margin:9px 0 0;padding-top:9px;border-top:1px solid var(--line);font-size:13px;color:var(--muted);line-height:1.5}
.cal-link button{border:0;background:none;padding:6px 0;color:var(--fg);font-weight:500;text-decoration:underline;text-decoration-color:var(--line);text-underline-offset:3px}
.cal-link button:hover{text-decoration-color:currentColor}
.cal-open{display:inline-block;margin-top:4px;padding:6px 0;font-size:13px;font-weight:600;color:var(--ok);text-decoration:none}
.cal-open:hover{text-decoration:underline}
.cal-today{position:relative;display:flex;justify-content:center;margin:22px 0;scroll-margin:200px}
.cal-today::before{content:"";position:absolute;left:0;right:0;top:50%;border-top:1px dashed color-mix(in srgb,var(--accent) 60%,transparent)}
.cal-today span{position:relative;padding:4px 12px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-size:12px;font-weight:600}
.cal-note{margin:26px 0 0;font-size:12.5px;color:var(--muted);line-height:1.6;max-width:720px}
/* Un seul pays : une seule colonne */
.cal[data-show=jp] .cal-line::before,.cal[data-show=fr] .cal-line::before{left:40px}
.cal[data-show=jp] .cal-row,.cal[data-show=fr] .cal-row{grid-template-columns:80px 1fr}
.cal[data-show=jp] .cal-spine,.cal[data-show=fr] .cal-spine{grid-column:1;grid-row:1}
.cal[data-show=jp] .cal-side,.cal[data-show=fr] .cal-side{grid-column:2;grid-row:1;grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}
.cal[data-show=jp] .cal-side:empty,.cal[data-show=fr] .cal-side:empty{display:none}
.cal[data-show=jp] .cal-year,.cal[data-show=fr] .cal-year{text-align:left;padding-left:12px;background-position:left center}
@media(max-width:860px){
  .cal-head{padding-top:4px}
  .cal-head h1{font-size:28px}
  .cal-next{grid-template-columns:minmax(0,1fr);gap:10px}
  .cal-count b{font-size:38px}
  .cal-bar{top:0}
  .cal-seg{flex:1}.cal-seg button{flex:1;justify-content:center;padding:7px 6px}
  .cal-years{overflow-x:auto;flex-wrap:nowrap;max-width:100%;scrollbar-width:none}
  .cal-cols,.cal-bridges{display:none}
  .cal-line::before,.cal[data-show=jp] .cal-line::before,.cal[data-show=fr] .cal-line::before{left:26px}
  .cal-row,.cal[data-show=jp] .cal-row,.cal[data-show=fr] .cal-row{grid-template-columns:52px minmax(0,1fr)}
  .cal-spine,.cal[data-show] .cal-spine{grid-column:1;grid-row:1 / span 2;padding-top:12px}
  .cal-month{padding:4px 0;font-size:11px}
  .cal-side,.cal[data-show] .cal-side{grid-column:2;grid-template-columns:minmax(0,1fr)}
  .cal-side.jp{grid-row:1}.cal-side.fr{grid-row:2}
  .cal-side:empty{display:none}
  .cal-row:has(.cal-side.jp:not(:empty)):has(.cal-side.fr:not(:empty)) .cal-side.fr{margin-top:10px}
  .cal-year,.cal[data-show] .cal-year{text-align:left;padding-left:4px;background-position:left center;background-size:64px 100%}
}
@media(prefers-reduced-motion:reduce){.cal *{animation:none!important;transition:none!important}}`;
    document.head.appendChild(st);
  }

  window.CalendarUI = { render };
})();
