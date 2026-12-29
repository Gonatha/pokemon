/* Cardfolio — logique pure (sans DOM ni réseau), partagée par l'app et les tests.
 *
 *  - Fusion de collections carte par carte (synchro multi-appareils sans perte)
 *  - Listes d'échange : doubles proposés, cartes manquantes des extensions commencées
 *  - Correspondances entre deux utilisateurs
 *  - Valeur d'une carte selon son état, proposition d'échange équilibrée
 *  - Cycle de vie d'une proposition d'échange et mise à jour de la collection
 *  - Exploration : toutes les cartes d'un Pokémon ou d'un illustrateur
 *
 * Fonctionne dans le navigateur (window.CardfolioCore) et sous Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const round2 = v => Math.round(v * 100) / 100;
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  /* ============ Identifiants ============ */
  // "sv01-025" → "sv01" ; "swsh12.5-GG01" → "swsh12.5"
  function idSet(id) { const i = String(id).lastIndexOf("-"); return i > 0 ? String(id).slice(0, i) : String(id); }

  /* ============ Fusion de collections (synchro) ============ */
  // Une collection : { owned, items, custom, ownedMeta, prefs, stamps, updatedAt }
  //  - stamps[cardId]      : date de la dernière modification de la carte (possédée, quantité, état, échange)
  //  - stamps["$"+cardId]  : date de la dernière modification du prix perso
  //  - stamps["#"+pref]    : date de la dernière modification d'une préférence synchronisée
  //  - stamps["@"+cardId]  : date de la dernière modification des infos d'affichage (nom, image, extension).
  //    Tampon séparé : rafraîchir ces infos (à l'ouverture d'une extension) ne doit pas faire gagner la
  //    carte entière (quantité, état) sur une vraie modification faite sur un autre appareil.
  // Une suppression laisse son tampon : elle l'emporte sur une version plus ancienne de l'autre appareil.
  const PRICE = "$", PREF = "#", META = "@";
  const isCardKey = k => k[0] !== PRICE && k[0] !== PREF && k[0] !== META;

  function emptyCollection() {
    return { owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: {}, stamps: {}, updatedAt: 0 };
  }
  function normalize(doc) {
    const d = doc || {};
    return {
      owned: d.owned || {}, items: d.items || {}, custom: d.custom || {}, ownedMeta: d.ownedMeta || {},
      prefs: d.prefs || {}, stamps: d.stamps || {}, updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : 0,
      legacy: !d.stamps,
    };
  }
  // Tampon effectif : celui de l'entrée ; pour une ancienne sauvegarde sans tampons, la date globale du document ;
  // sinon 0 (entrée jamais modifiée sur cet appareil).
  const stampOf = (doc, key) => (typeof doc.stamps[key] === "number" ? doc.stamps[key] : doc.legacy ? doc.updatedAt : 0);

  // Tampon d'une préférence qui change. Cas particulier : un classeur qui APPARAÎT sans avoir jamais été
  // vu ici (ni présent, ni supprimé : aucun tampon) — typiquement l'import d'une vieille sauvegarde. Il
  // prend sa propre date de modification (`updated`) au lieu de « maintenant » : si un autre appareil a
  // une version plus récente, pas encore reçue ici, la fusion garde celle-là au lieu de l'écraser.
  // Un classeur supprimé ici a un tampon (pierre tombale) : le réimporter le date de « maintenant ».
  function prefStamp(k, prev, next, stamps, now) {
    const b = next[k];
    if (k.startsWith("binder:") && !own(prev, k) && typeof stamps[PREF + k] !== "number" && b && typeof b === "object") {
      const u = Number(b.updated);
      return Number.isFinite(u) ? Math.max(1, Math.min(now, u)) : 1;
    }
    return now;
  }

  /* Préférences de recherche (`prefs.wantPrefs` : étoiles `priority`, extensions `excluded`) : fusion élément
   * par élément. Chaque étoile ou extension a son tampon `#want:p:<carte>` / `#want:x:<extension>` (sans
   * valeur : pierre tombale, un retrait). Avant, le bloc entier le plus récent gagnait : une étoile posée sur
   * un appareil neuf avant connexion effaçait toutes celles du cloud. Le tampon de bloc `#wantPrefs` reste
   * (les versions précédentes de l'app ne connaissent que lui). */
  const WANT = { p: w => Object.keys((w && w.priority) || {}).filter(id => w.priority[id]), x: w => (w && Array.isArray(w.excluded) ? w.excluded : []) };
  const wantKey = (kind, id) => PREF + "want:" + kind + ":" + id;
  const BLOCK = PREF + "wantPrefs";
  // Élément ajouté ou retiré : `now`. Élément inchangé encore sans tampon (anciennes données) : la date du
  // bloc AVANT ce changement — il garde son âge, au lieu de paraître neuf et d'écraser un retrait ailleurs.
  function stampWants(prevW, nextW, stamps, block, now) {
    for (const kind of ["p", "x"]) {
      const a = new Set(WANT[kind](prevW)), b = new Set(WANT[kind](nextW));
      for (const id of new Set([...a, ...b])) {
        const k = wantKey(kind, id);
        if (a.has(id) !== b.has(id)) stamps[k] = now;
        else if (typeof stamps[k] !== "number") stamps[k] = block;   // fige la date avant que le bloc ne change
      }
    }
  }
  // Date d'un élément d'un côté : son tampon ; sinon, s'il est présent, celle du bloc ; sinon -1 (absent sans
  // pierre tombale : rien à retirer). Égalité : le bloc le plus récent (retrait fait par une version de l'app
  // sans tampons par élément), puis la présence. Sortie triée : sinon deux appareils se renverraient
  // indéfiniment le même contenu dans un ordre différent.
  function mergeWants(L, R, out) {
    const objet = w => (w && typeof w === "object" && !Array.isArray(w) ? w : undefined);   // données abîmées : ignorées
    const lw = objet(L.prefs.wantPrefs), rw = objet(R.prefs.wantPrefs), lb = stampOf(L, BLOCK), rb = stampOf(R, BLOCK);
    if (!lw && !rw) return;
    const res = { ...(out.prefs.wantPrefs || {}) };
    for (const [kind, field] of [["p", "priority"], ["x", "excluded"]]) {
      const l = new Set(WANT[kind](lw)), r = new Set(WANT[kind](rw)), pre = wantKey(kind, "");
      const ids = new Set([...l, ...r, ...Object.keys(L.stamps).concat(Object.keys(R.stamps)).filter(k => k.startsWith(pre)).map(k => k.slice(pre.length))]);
      const kept = [];
      for (const id of [...ids].sort()) {
        const k = pre + id;
        const side = (D, set, b) => ({ on: set.has(id), t: typeof D.stamps[k] === "number" ? D.stamps[k] : set.has(id) ? b : -1, b });
        const a = side(L, l, lb), z = side(R, r, rb);
        const win = z.t > a.t || (z.t === a.t && (z.b > a.b || (z.b === a.b && z.on))) ? z : a;
        if (win.on) kept.push(id);
        if (win.t >= 0) out.stamps[k] = win.t;
      }
      if (kept.length || (lw && field in lw) || (rw && field in rw))
        res[field] = kind === "p" ? Object.fromEntries(kept.map(id => [id, true])) : kept;
    }
    out.prefs.wantPrefs = res;
  }
  // Ajoute un tampon (`now`, sauf l'exception de prefStamp) à chaque entrée qui a changé entre `prev` et `next`. Renvoie le nombre d'entrées tamponnées.
  function stampChanges(prev, next, stamps, now) {
    const p = normalize(prev), n = normalize(next);
    let count = 0;
    const cards = new Set([...Object.keys(p.owned), ...Object.keys(n.owned), ...Object.keys(p.items), ...Object.keys(n.items)]);
    for (const id of cards) {
      if (!!p.owned[id] !== !!n.owned[id] || !same(p.items[id], n.items[id])) { stamps[id] = now; count++; }
    }
    for (const id of new Set([...Object.keys(p.custom), ...Object.keys(n.custom)])) {
      if (!same(p.custom[id], n.custom[id])) { stamps[PRICE + id] = now; count++; }
    }
    if (!same(p.prefs.wantPrefs, n.prefs.wantPrefs)) stampWants(p.prefs.wantPrefs, n.prefs.wantPrefs, stamps, typeof stamps[BLOCK] === "number" ? stamps[BLOCK] : 1, now);
    for (const k of new Set([...Object.keys(p.prefs), ...Object.keys(n.prefs)])) {
      if (!same(p.prefs[k], n.prefs[k])) { stamps[PREF + k] = prefStamp(k, p.prefs, n.prefs, stamps, now); count++; }
    }
    for (const id of new Set([...Object.keys(p.ownedMeta), ...Object.keys(n.ownedMeta)])) {
      if (!same(p.ownedMeta[id], n.ownedMeta[id])) { stamps[META + id] = now; count++; }
    }
    return count;
  }

  // Fusion carte par carte : pour chaque entrée, la version la plus récente gagne (égalité → local).
  function mergeCollections(local, remote) {
    const L = normalize(local), R = normalize(remote);
    const out = emptyCollection();
    const cards = new Set([
      ...Object.keys(L.owned), ...Object.keys(R.owned), ...Object.keys(L.items), ...Object.keys(R.items),
      ...Object.keys(L.stamps).filter(isCardKey),
      ...Object.keys(R.stamps).filter(isCardKey),
    ]);
    for (const id of cards) {
      const lt = stampOf(L, id), rt = stampOf(R, id);
      const win = rt > lt ? R : L;
      if (win.owned[id]) {
        out.owned[id] = true;
        if (win.items[id]) out.items[id] = win.items[id];
        // Infos d'affichage : la version la plus récente selon leur propre tampon ; à défaut de tampon
        // (anciennes données), celles du gagnant de la carte. L'autre version sert de secours si elle manque.
        const mk = META + id, mlt = stampOf(L, mk), mrt = stampOf(R, mk);
        const mwin = own(L.stamps, mk) || own(R.stamps, mk) ? (mrt > mlt ? R : L) : win;
        const autre = (mwin === L ? R : L).ownedMeta[id];
        let meta = mwin.ownedMeta[id] || autre;
        // Une fiche provisoire (sans extension, cochée hors ligne) ne remplace jamais une fiche complète venue d'un
        // autre appareil, même plus récente : on perdrait extension et image (architecte)
        if (isObj(meta) && !meta.setId && isObj(autre) && autre.setId) meta = autre;
        if (meta) out.ownedMeta[id] = meta;
      }
      const t = Math.max(lt, rt);
      if (own(L.stamps, id) || own(R.stamps, id)) out.stamps[id] = t;
      const mk = META + id;
      if (own(L.stamps, mk) || own(R.stamps, mk)) out.stamps[mk] = Math.max(stampOf(L, mk), stampOf(R, mk));
    }
    for (const id of new Set([...Object.keys(L.custom), ...Object.keys(R.custom),
      ...Object.keys(L.stamps).filter(k => k[0] === PRICE).map(k => k.slice(1)),
      ...Object.keys(R.stamps).filter(k => k[0] === PRICE).map(k => k.slice(1))])) {
      const k = PRICE + id, lt = stampOf(L, k), rt = stampOf(R, k);
      const win = rt > lt ? R : L;
      if (typeof win.custom[id] === "number") out.custom[id] = win.custom[id];
      if (own(L.stamps, k) || own(R.stamps, k)) out.stamps[k] = Math.max(lt, rt);
    }
    // Préférences connues par leur valeur OU par leur seul tampon : une préférence supprimée des deux côtés
    // garde sa pierre tombale (sinon un appareil resté hors ligne, qui l'a encore, la ferait ressusciter).
    for (const name of new Set([...Object.keys(L.prefs), ...Object.keys(R.prefs),
      ...Object.keys(L.stamps).concat(Object.keys(R.stamps)).filter(k => k[0] === PREF).map(k => k.slice(1))])) {
      const k = PREF + name, lt = stampOf(L, k), rt = stampOf(R, k);
      const win = rt > lt ? R : L;
      if (own(win.prefs, name)) out.prefs[name] = win.prefs[name];
      if (own(L.stamps, k) || own(R.stamps, k)) out.stamps[k] = Math.max(lt, rt);
    }
    mergeWants(L, R, out);
    out.updatedAt = Math.max(L.updatedAt, R.updatedAt);
    return out;
  }
  // Première synchro d'un appareil avec un compte, après une connexion (appareil neuf, ou autre compte) : ce
  // que le COMPTE contient déjà l'emporte sur ce que l'appareil a saisi avant de se connecter. Sinon, cocher
  // sur un téléphone neuf une carte déjà au compte (ou importer une vieille sauvegarde) écrasait le détail
  // saisi ailleurs : 5 exemplaires NM, 2 à échanger, prix 40 → 1 exemplaire, sans état, prix 5. Les ajouts
  // de l'appareil (ce que le compte n'a pas, ou a retiré) restent, datés de leur saisie.
  function yieldToAccount(local, remote) {
    const L = normalize(local), R = normalize(remote);
    const auCompte = k => {
      const c = k[0], id = k.slice(1);
      if (c === PRICE) return typeof R.custom[id] === "number";
      if (c === META) return own(R.ownedMeta, id);
      if (c === PREF) {
        const m = /^want:(p|x):(.*)$/.exec(id);
        return m ? WANT[m[1]](isObj(R.prefs.wantPrefs) ? R.prefs.wantPrefs : undefined).includes(m[2]) : own(R.prefs, id);
      }
      return !!R.owned[k];
    };
    const stamps = { ...L.stamps };
    // Le bloc des préférences de recherche n'est pas abaissé : étoiles et exclusions se fusionnent une à une
    // (mergeWants), et celles de l'appareil sans tampon propre prennent la date du bloc — à -1, elles
    // disparaissaient.
    for (const k of Object.keys(stamps)) if (k !== BLOCK && auCompte(k)) stamps[k] = -1;
    return { ...local, stamps };
  }
  // Tampon d'une entrée ajoutée ou complétée par l'IMPORT d'une sauvegarde : la date du fichier (bornée à
  // maintenant ; 1 si inconnue), pas « maintenant ». Sinon, un vieux fichier importé écrasait dans le
  // cloud ce qu'un autre appareil avait saisi depuis et que celui-ci n'avait pas encore reçu (5 NM, prix 40
  // → 1 exemplaire, prix 5). Une entrée qui avait déjà un tampon ici (retirée ici, puis réimportée) passe
  // juste après lui : elle revient, mais une saisie plus récente faite ailleurs l'emporte.
  function importStamp(prev, now, fileDate) {
    const d = Number(fileDate), f = Number.isFinite(d) && d > 0 ? Math.min(now, d) : 1;
    return typeof prev === "number" ? Math.min(now, Math.max(prev + 1, f)) : f;
  }
  // Tampons à ENREGISTRER sur l'appareil quand une écriture a échoué (stockage plein).
  // `mem` est la collection en mémoire, `disk` celle réellement enregistrée. Une entrée qui diffère
  // entre les deux garde son ancien tampon enregistré (ou aucun) : sinon, au rechargement, l'appareil
  // présenterait l'ancienne version avec un tampon neuf, et à tampon égal le local gagne la fusion —
  // la carte serait effacée jusque dans le cloud. Les tampons en mémoire (`stamps`) ne changent pas.
  function stampsToPersist(mem, disk, stamps, diskStamps) {
    const out = { ...(stamps || {}) }, old = diskStamps || {}, differs = {};
    stampChanges(disk, mem, differs, 1);
    for (const k of Object.keys(differs)) {
      if (typeof old[k] === "number") out[k] = old[k]; else delete out[k];
    }
    return out;
  }
  // Donne un tampon à chaque entrée d'une collection qui n'en a pas (passage à la fusion carte par carte)
  function ensureStamps(collection, ts) {
    const c = normalize(collection), t = ts || c.updatedAt || 0;
    const set = k => { if (typeof c.stamps[k] !== "number") c.stamps[k] = t; };
    Object.keys(c.owned).forEach(set);
    Object.keys(c.items).forEach(set);
    Object.keys(c.custom).forEach(id => set(PRICE + id));
    Object.keys(c.prefs).forEach(k => set(PREF + k));
    c.legacy = false;
    return c;
  }
  // Contenu à restaurer depuis une sauvegarde en ligne. Les cartes (possédées, exemplaires, prix perso,
  // fiches) reviennent à la date de la sauvegarde. Les préférences — classeurs compris — sont FUSIONNÉES :
  // celles de la sauvegarde reprennent leur version sauvegardée, les autres sont gardées. Restaurer sert
  // à récupérer : jamais à supprimer un classeur que la sauvegarde ne connaît pas (avant : tous supprimés,
  // sur tous les appareils, pour une sauvegarde antérieure aux classeurs). null si la sauvegarde est invalide.
  function restoreContent(current, backup) {
    if (!backup || typeof backup !== "object" || !backup.owned || typeof backup.owned !== "object" || Array.isArray(backup.owned)) return null;
    const b = normalize(backup), cur = normalize(current);
    return { owned: b.owned, items: b.items, custom: b.custom, ownedMeta: b.ownedMeta, prefs: { ...cur.prefs, ...b.prefs } };
  }
  // Les deux collections ont-elles le même contenu (hors date globale) ?
  // L'ordre des clés ne compte à AUCUNE profondeur : le cloud (jsonb de PostgreSQL) réordonne les clés des
  // objets (longueur puis octets). Comparé tel quel, un contenu identique paraissait différent et deux
  // appareils se renvoyaient la collection sans fin (étoiles, exemplaires { q, c, t }…).
  function sameContent(a, b) {
    const A = normalize(a), B = normalize(b);
    return ["owned", "items", "custom", "ownedMeta", "prefs", "stamps"].every(k => same(canon(A[k]), canon(B[k])));
  }
  function canon(v) {
    if (Array.isArray(v)) return v.map(canon);
    if (!v || typeof v !== "object") return v;
    const r = Object.create(null);   // sans prototype : une clé « __proto__ » reste une clé comme une autre
    for (const k of Object.keys(v).sort()) r[k] = canon(v[k]);
    return r;
  }

  /* ============ État de chaque exemplaire ============ */
  // Une carte possédée : { q: nombre d'exemplaires, c: état du 1er, t: nombre à échanger,
  //   x: [état du 2e, du 3e…] (facultatif) }. Dans `x`, null (ou une case absente) veut dire
  //   « même état que le 1er » : c'est le défaut, et ces exemplaires suivent le 1er s'il change.
  //   `x` n'est stocké que s'il contient au moins un état propre (anciennes données inchangées).
  const COND_CODES = ["", "MT", "NM", "EX", "GD", "LP", "PL", "PO"];
  const validCond = v => typeof v === "string" && COND_CODES.includes(v);
  // Nettoie une entrée : bornes de q et t, `x` raccourci à q-1 cases, sans null en queue.
  function normalizeItem(item) {
    const it = { q: 1, c: "", t: 0, ...(item || {}) };
    it.q = Math.max(1, Math.min(999, it.q | 0 || 1));
    it.t = Math.max(0, Math.min(it.q, it.t | 0));
    if (!validCond(it.c)) it.c = "";
    const x = (Array.isArray(it.x) ? it.x : []).slice(0, it.q - 1).map(v => (validCond(v) && v !== it.c ? v : null));
    while (x.length && x[x.length - 1] == null) x.pop();
    if (x.length) it.x = x; else delete it.x;
    return it;
  }
  // États des q exemplaires, dans l'ordre (le 1er en tête)
  function copyConds(item) {
    const it = normalizeItem(item), out = [it.c];
    for (let i = 1; i < it.q; i++) out.push(it.x && it.x[i - 1] != null ? it.x[i - 1] : it.c);
    return out;
  }
  // Change l'état de l'exemplaire n° i (0 = le 1er). Le 1er entraîne ceux qui n'ont pas d'état propre ;
  // un exemplaire qui avait un état propre garde sa valeur (s'il devient égal au nouveau 1er, il le suit ensuite).
  function setCopyCond(item, i, cond) {
    const it = normalizeItem(item), v = validCond(cond) ? cond : "";
    if (i === 0) {
      const old = copyConds(it);
      it.c = v;
      it.x = (it.x || []).map((e, k) => (e == null ? null : old[k + 1]));
    } else if (i > 0 && i < it.q) {
      const x = (it.x || []).slice();
      while (x.length < i) x.push(null);
      x[i - 1] = v === it.c ? null : v;
      it.x = x;
    }
    return normalizeItem(it);
  }
  // Ajoute un exemplaire. Sans état donné, il prend celui du 1er.
  // `at` : sa place (1 = juste après le 1er ; par défaut, à la fin). Le 1er exemplaire ne bouge jamais.
  function addCopy(item, cond, at) {
    const it = normalizeItem(item);
    if (it.q >= 999) return it;
    const x = (it.x || []).slice();
    while (x.length < it.q - 1) x.push(null);
    const k = at == null ? it.q : Math.max(1, Math.min(it.q, at | 0));
    x.splice(k - 1, 0, validCond(cond) && cond !== it.c ? cond : null);
    return normalizeItem({ ...it, q: it.q + 1, x });
  }
  // Ajoute un exemplaire juste avant ceux mis à l'échange (les t derniers) : il est gardé, pas proposé,
  // et les exemplaires déjà à l'échange restent les mêmes.
  function keepCopy(item, cond) {
    const it = normalizeItem(item);
    return addCopy(it, cond, it.q - it.t);
  }
  // Retire un exemplaire : celui dans l'état `cond` en partant du dernier (jamais le 1er s'il en reste
  // d'autres), sinon le dernier. Renvoie null s'il n'en reste plus.
  function removeCopy(item, cond) {
    const it = normalizeItem(item);
    if (it.q <= 1) return null;
    const conds = copyConds(it);
    let k = conds.length - 1;
    if (cond != null) for (let i = conds.length - 1; i >= 1; i--) if (conds[i] === cond) { k = i; break; }
    const x = (it.x || []).slice();
    while (x.length < it.q - 1) x.push(null);
    x.splice(k - 1, 1);
    return normalizeItem({ ...it, q: it.q - 1, t: Math.min(it.t, it.q - 1), x });
  }
  // « − » / « + » sur la quantité de la fiche. « − » retire le dernier exemplaire et EMPILE l'item d'avant ;
  // « + » juste après (aucune autre retouche : l'item courant est exactement « l'empilé moins un ») le
  // rétablit à l'identique — état propre et échange compris —, sinon il ajoute un exemplaire « comme le
  // 1er » et oublie la pile. Avant, « − » puis « + » perdait l'état du dernier double (« PL ») et, quand
  // tout était proposé, le nombre à l'échange. Rien n'est muté.
  // Renvoie { item, pile, lost, restored } : lost/restored = { n, c, t } (n° de l'exemplaire, son état
  // propre ou null, à l'échange ?) quand il y a quelque chose à dire, sinon null.
  function stepQty(item, d, pile) {
    const it = normalizeItem(item), p = Array.isArray(pile) ? pile : [];
    const tail = (big, small) => {
      const conds = copyConds(big), c = conds[conds.length - 1];
      const info = { n: big.q, c: c !== big.c ? c : null, t: big.t > small.t };
      return info.c || info.t ? info : null;
    };
    if (d < 0) {
      if (it.q <= 1) return { item: it, pile: p, lost: null, restored: null };
      const next = normalizeItem({ ...it, q: it.q - 1 });
      return { item: next, pile: p.concat([it]), lost: tail(it, next), restored: null };
    }
    if (d > 0) {
      const top = p.length ? normalizeItem(p[p.length - 1]) : null;
      if (top && top.q === it.q + 1 && same(canon(normalizeItem({ ...top, q: top.q - 1 })), canon(it)))
        return { item: top, pile: p.slice(0, -1), lost: null, restored: tail(top, it) };
      return { item: normalizeItem({ ...it, q: it.q + 1 }), pile: [], lost: null, restored: null };
    }
    return { item: it, pile: p, lost: null, restored: null };
  }
  // État des exemplaires mis à l'échange (les t derniers) : le plus fréquent, à égalité le plus loin dans la liste.
  function tradeCond(item) {
    const it = normalizeItem(item);
    if (!it.t) return it.c;
    const conds = copyConds(it).slice(it.q - it.t), n = {};
    let best = conds[conds.length - 1];
    for (let i = conds.length - 1; i >= 0; i--) {
      n[conds[i]] = (n[conds[i]] || 0) + 1;
      if (n[conds[i]] > (n[best] || 0)) best = conds[i];
    }
    return best;
  }

  /* ============ Listes d'échange ============ */
  const qtyOf = (c, id) => (c.owned[id] ? Math.max(1, (c.items[id] && c.items[id].q) || 1) : 0);
  const tradeOf = (c, id) => (c.owned[id] ? Math.min((c.items[id] && c.items[id].t) || 0, qtyOf(c, id)) : 0);

  // Doubles proposés à l'échange : [{card_id, qty, cond, name, set_name, set_id, num, img}]
  function computeOffers(collection) {
    const c = normalize(collection), out = [];
    for (const id of Object.keys(c.owned)) {
      const t = tradeOf(c, id);
      if (!t) continue;
      const m = c.ownedMeta[id] || {};
      out.push({ card_id: id, qty: t, cond: tradeCond(c.items[id]),
        name: m.name || id, set_name: m.set || idSet(id), set_id: m.setId || idSet(id), num: m.n || "", img: m.img || null });
    }
    return out.sort((a, b) => a.card_id.localeCompare(b.card_id));
  }

  // Extensions commencées : au moins une carte possédée (moins celles exclues)
  function startedSets(collection, excluded) {
    const c = normalize(collection), ex = new Set(excluded || []), sets = new Set();
    for (const id of Object.keys(c.owned)) {
      const sid = (c.ownedMeta[id] && c.ownedMeta[id].setId) || idSet(id);
      if (!ex.has(sid)) sets.add(sid);
    }
    return [...sets].sort();
  }

  // Import d'une sauvegarde (fichier exporté, sans tampons) : FUSION ADDITIVE où la collection locale gagne.
  // Une sauvegarde est une photo non datée : rien ne prouve qu'elle est plus récente que l'appareil, et ce
  // qu'elle écraserait serait ensuite tamponné « maintenant » et propagé à tous les appareils par la synchro.
  //  - carte absente en local : ajoutée, avec ses exemplaires, sa fiche et son prix perso ;
  //  - carte déjà possédée : ses valeurs locales sont gardées, seuls les manques sont complétés ;
  //  - rien n'est jamais retiré ni modifié. Rien n'est muté. Erreur « format » si ce n'est pas une sauvegarde.
  //  - cartes prioritaires (wantPrefs.priority) : celles du fichier s'ajoutent à celles de l'appareil ;
  //  - extensions « ne pas chercher » (wantPrefs.excluded) : reprises SEULEMENT sur un appareil qui n'a
  //    encore aucune préférence (nouveau téléphone) ; sinon ignorées — exclure retirerait des cartes
  //    de la liste des recherchées.
  const isObj = v => !!v && typeof v === "object" && !Array.isArray(v);
  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const okId = id => typeof id === "string" && id.length > 0 && id.length <= 80 && id !== "__proto__" && id !== "constructor" && id !== "prototype";
  function importBackup(local, backup) {
    if (!isObj(backup) || !Array.isArray(backup.owned)) throw new Error("format");
    const L = local || {};
    const out = { owned: { ...(L.owned || {}) }, items: { ...(L.items || {}) }, custom: { ...(L.custom || {}) }, ownedMeta: { ...(L.ownedMeta || {}) } };
    const bItems = isObj(backup.items) ? backup.items : {}, bMeta = isObj(backup.details) ? backup.details : {};
    const bCustom = isObj(backup.customPrices) ? backup.customPrices : {};
    // details / prix : ce que l'import rend à des cartes DÉJÀ là (exemplaires, état, à l'échange ; prix perso) —
    // avant, seul l'ajout de cartes comptait, et le message disait « Rien de nouveau » (architecte)
    let added = 0, kept = 0, details = 0, prix = 0;
    const nouvelles = new Set();
    for (const id of new Set(backup.owned.filter(okId))) {
      if (out.owned[id]) kept++; else { out.owned[id] = true; added++; nouvelles.add(id); }
      if (!hasOwn(out.items, id) && hasOwn(bItems, id) && isObj(bItems[id])) {
        const it = out.items[id] = normalizeItem(bItems[id]);
        if (!nouvelles.has(id) && (it.q > 1 || it.t > 0 || it.c || (it.x && it.x.length))) details++;
      }
      if (!hasOwn(out.ownedMeta, id) && hasOwn(bMeta, id) && isObj(bMeta[id])) out.ownedMeta[id] = { ...bMeta[id] };
    }
    for (const id of Object.keys(bCustom)) {
      const v = bCustom[id];
      if (okId(id) && !hasOwn(out.custom, id) && typeof v === "number" && Number.isFinite(v) && v >= 0) { out.custom[id] = v; if (!nouvelles.has(id)) prix++; }
    }
    // Préférences de recherche : l'objet local est gardé tel quel s'il n'y a rien à ajouter
    // (sinon `stampChanges` le retamponnerait et le propagerait pour rien)
    const lw = isObj(L.wantPrefs) ? L.wantPrefs : {}, bw = isObj(backup.wantPrefs) ? backup.wantPrefs : {};
    const lp = isObj(lw.priority) ? lw.priority : {}, bp = isObj(bw.priority) ? bw.priority : {};
    const prioNeuves = Object.keys(bp).filter((id) => okId(id) && bp[id] === true && !(hasOwn(lp, id) && lp[id]));
    const vierge = !Object.keys(lp).length && !(Array.isArray(lw.excluded) && lw.excluded.length);
    const excl = vierge && Array.isArray(bw.excluded) ? [...new Set(bw.excluded.filter(okId))] : [];
    out.wantPrefs = lw;
    if (prioNeuves.length || excl.length) {
      out.wantPrefs = { ...lw };
      if (prioNeuves.length) { const p = { ...lp }; prioNeuves.forEach((id) => { p[id] = true; }); out.wantPrefs.priority = p; }
      if (excl.length) out.wantPrefs.excluded = excl;
    }
    return { coll: out, report: { added, kept, prio: prioNeuves.length, excl: excl.length, details, prix } };
  }

  // Montant en euros tapé par l'utilisateur (prix perso, montant investi), lu de la même façon quelle que soit
  // la langue du navigateur : un champ numérique ignorait la virgule en anglais (« 4,50 » → 450) et lisait
  // « 1e3 » comme 1000. Virgule ou point décimal, espaces (milliers) et « € » tolérés ; deux décimales au plus :
  // « 4,555 » ou « 1.200 » (mille deux cents ou 1,2 ?) sont refusés plutôt que devinés (avocat).
  // Rend { ok: true, value } (value = null si le champ est vide) ou { ok: false } (saisie illisible ou négative).
  function parseEuros(texte) {
    // Espaces seulement entre groupes de trois chiffres (« 1 200,50 ») : « 4 50 » n'est pas deviné en 450 (testeur)
    let brut = String(texte ?? "").trim();
    if (brut.startsWith("€")) brut = brut.slice(1).trim(); else if (brut.endsWith("€")) brut = brut.slice(0, -1).trim();   // un seul « € »
    if (!brut) return { ok: true, value: null };
    if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(brut)) return { ok: false };
    const t = brut.replace(/[ \u00a0\u202f]/g, "");
    const v = Math.round(Number(t.replace(",", ".")) * 100) / 100;
    return isFinite(v) && v <= 1e7 ? { ok: true, value: v } : { ok: false };
  }

  // Écriture dans un stockage plein (localStorage, ~5 Mo) : les CACHES réseau volumineux (extensions,
  // illustrateurs, puis prix en dernier) sont libérés pour faire de la place aux données de
  // l'utilisateur — jamais l'inverse. Une écriture de cache qui échoue ne purge rien.
  // Les séries (`pk.serie(s).*`) sont des caches mais ne sont PAS purgées : légères, et sans elles la
  // liste des collections ne s'affiche plus hors ligne (mesuré par le testeur).
  // storage : { length, key(i), setItem, removeItem }. Renvoie true si l'écriture a réussi.
  const CACHE_PURGE = [["pk.set.", "pk.illus."], ["pk.prices"]];
  const matchKey = (k, p) => (p.endsWith(".") ? k.startsWith(p) : k === p);
  const isCacheKey = (k) => typeof k === "string" && [...CACHE_PURGE.flat(), "pk.serie.", "pk.series."].some((p) => matchKey(k, p));
  function safeSet(storage, key, text) {
    const essai = () => { try { storage.setItem(key, text); return true; } catch (e) { return false; } };
    if (essai()) return true;
    if (isCacheKey(key)) return false;
    for (const groupe of CACHE_PURGE) {
      const cles = [];
      for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (typeof k === "string" && groupe.some((p) => matchKey(k, p))) cles.push(k); }
      cles.forEach((k) => { try { storage.removeItem(k); } catch (e) { /* rien */ } });
      if (essai()) return true;
    }
    return false;
  }

  // Coût d'une liste de cartes (un exemplaire chacune) : un prix inconnu n'est JAMAIS compté comme 0.
  // priceOf(id) → prix en euros, ou null/undefined/NaN/≤ 0 si inconnu. Total arrondi au centime.
  function priceTotal(ids, priceOf) {
    let cents = 0, known = 0, unknown = 0;
    for (const id of Array.isArray(ids) ? ids : []) {
      const p = typeof priceOf === "function" ? priceOf(id) : null;
      if (typeof p === "number" && Number.isFinite(p) && p > 0) { cents += Math.round(p * 100); known++; } else unknown++;
    }
    return { total: cents / 100, known, unknown };
  }

  // Décocher une carte par erreur ne doit pas coûter ses détails : retireCard rend la collection sans
  // elle ET ce qu'il faut pour la rétablir (stash : exemplaires/états/échange s'il y en avait, fiche) ;
  // restoreCard la recoche en rétablissant ces détails — sauf si la carte est déjà cochée ou a reçu
  // d'autres détails depuis (rien n'est écrasé). Rien n'est muté. Le prix perso n'est pas touché.
  const itemDetails = (item) => {
    if (!isObj(item)) return null;
    const it = normalizeItem(item);
    return it.q > 1 || it.c || it.t > 0 || it.x ? it : null;
  };
  /* Fiche ouverte, collection remplacée (synchro, autre onglet, import) : qu'est-ce qui a changé pour CETTE carte ?
   * `fiche` : possession ou détails (exemplaires, état, échange) ; `prix` : prix perso ; `prio` : carte prioritaire.
   * Un `prev` qui ne connaît pas `custom` ou `wantPrefs` (ancien appelant) ne signale rien pour eux. */
  function ficheChangee(prev, next, id) {
    const P = isObj(prev) ? prev : {}, N = isObj(next) ? next : {};
    const de = (o, k) => (isObj(o) && hasOwn(o, k) ? o[k] : undefined);
    const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
    return {
      fiche: !!de(P.owned, id) !== !!de(N.owned, id) || !same(de(P.items, id), de(N.items, id)),
      prix: hasOwn(P, "custom") && !same(de(P.custom, id), de(N.custom, id)),
      prio: hasOwn(P, "wantPrefs") && isPriority(P.wantPrefs, id) !== isPriority(N.wantPrefs, id),
    };
  }

  function retireCard(coll, id) {
    const c = coll || {};
    const owned = { ...(c.owned || {}) }, items = { ...(c.items || {}) }, ownedMeta = { ...(c.ownedMeta || {}) };
    const item = hasOwn(items, id) ? itemDetails(items[id]) : null;
    const meta = hasOwn(ownedMeta, id) && isObj(ownedMeta[id]) ? { ...ownedMeta[id] } : null;
    delete owned[id]; delete items[id]; delete ownedMeta[id];
    return { coll: { ...c, owned, items, ownedMeta }, stash: item ? { item, meta } : null };
  }
  function restoreCard(coll, id, stash, meta) {
    const c = coll || {};
    if (c.owned && c.owned[id]) return { coll: c, restored: null };
    const owned = { ...(c.owned || {}), [id]: true }, items = { ...(c.items || {}) }, ownedMeta = { ...(c.ownedMeta || {}) };
    const m = isObj(meta) ? meta : stash && isObj(stash.meta) ? stash.meta : null;
    if (m) ownedMeta[id] = { ...m };
    const it = stash ? itemDetails(stash.item) : null;
    const restored = it && !hasOwn(items, id) ? it : null;
    if (restored) items[id] = restored;
    return { coll: { ...c, owned, items, ownedMeta }, restored };
  }

  // « Annuler » après « Tout cocher » : retire les cartes que ce geste a cochées, SAUF celles retouchées
  // depuis (un exemplaire, un état, un échange : une entrée dans items) ou déjà décochées. Les détails
  // automatiques (nom, image dans ownedMeta) ne comptent pas comme une retouche. Rien n'est muté.
  // Renvoie { coll, undone: [ids retirés] }.
  function undoCheckAll(coll, ids) {
    const c = coll || {};
    const owned = { ...(c.owned || {}) }, items = c.items || {}, ownedMeta = { ...(c.ownedMeta || {}) };
    const undone = [];
    for (const id of Array.isArray(ids) ? ids : []) {
      if (typeof id !== "string" || !hasOwn(owned, id) || !owned[id] || hasOwn(items, id)) continue;
      delete owned[id]; delete ownedMeta[id]; undone.push(id);
    }
    if (!undone.length) return { coll: c, undone };
    return { coll: { ...c, owned, items: { ...items }, ownedMeta }, undone };
  }

  // Cartes prioritaires (préférences de recherche, synchronisées avec le reste des préférences).
  // togglePriority renvoie de NOUVELLES préférences (rien n'est muté) ; on = true/false force l'état,
  // sinon on bascule. Un identifiant vide ou dangereux (« __proto__ »…) ne change rien.
  const isPriority = (prefs, id) => !!(prefs && prefs.priority && Object.prototype.hasOwnProperty.call(prefs.priority, id) && prefs.priority[id]);
  function togglePriority(prefs, id, on) {
    const base = prefs && typeof prefs === "object" ? prefs : {};
    if (typeof id !== "string" || !id || id === "__proto__" || id === "constructor" || id === "prototype") return base;
    const p = { ...(base.priority || {}) }, veut = on == null ? !isPriority(base, id) : !!on;
    if (veut) p[id] = true; else delete p[id];
    return { ...base, priority: p };
  }

  // Cartes manquantes dans les extensions commencées.
  // setCards : { setId: { name, cards:[{id, name, localId, image}] } } (extensions déjà chargées)
  function computeWants(collection, setCards, prefs) {
    const c = normalize(collection), p = prefs || {};
    const priority = p.priority || {}, out = [];
    for (const sid of startedSets(c, p.excluded)) {
      const set = setCards[sid];
      if (!set) continue;
      for (const card of set.cards || []) {
        if (c.owned[card.id]) continue;
        out.push({ card_id: card.id, name: card.name || card.id, set_name: set.name || sid, set_id: sid,
          num: card.localId != null ? String(card.localId) : "", img: card.image || null, priority: !!priority[card.id] });
      }
    }
    return out;
  }

  // Recherches à PUBLIER pour les partenaires. Une extension qui n'a pas pu être chargée (réseau, service en
  // panne) ou seulement en partie (`unsure`) n'est pas « sans manque » : ses recherches déjà publiées
  // (`previous`) sont reprises, sauf les cartes possédées depuis et les extensions exclues ou plus
  // commencées. Avant, une panne de TCGdex effaçait chez les partenaires les recherches de l'extension.
  function wantsToPublish(computed, unsure, previous, collection, prefs) {
    const c = normalize(collection), p = prefs || {}, prio = p.priority || {};
    const incertaines = new Set(unsure || []), commencees = new Set(startedSets(c, p.excluded));
    const out = [...(computed || [])], vues = new Set(out.map(w => w.card_id));
    for (const w of Array.isArray(previous) ? previous : []) {
      if (!w || typeof w.card_id !== "string" || vues.has(w.card_id)) continue;
      if (!incertaines.has(w.set_id) || !commencees.has(w.set_id) || c.owned[w.card_id]) continue;
      vues.add(w.card_id);
      out.push({ ...w, priority: !!prio[w.card_id] });
    }
    return out;
  }

  // Chiffres de prix d'une extension, sans inventer : une somme de prix INCONNUS n'est pas 0 €. Aucune
  // manquante avec un prix → null (« — ») ; certaines sans prix → la somme partielle, et le libellé le dit.
  // st : { n, total, vOwned, vMissing, ownedPriced, missingPriced }.
  function priceKpis(st) {
    const s = st || {}, manque = Math.max(0, (s.total || 0) - (s.n || 0)), mp = s.missingPriced || 0;
    return {
      own: (s.n || 0) > 0 && !s.ownedPriced ? null : s.vOwned || 0,
      miss: manque > 0 && !mp ? null : s.vMissing || 0,
      missLabel: mp > 0 && mp < manque ? `manquantes · ${manque - mp} sans prix` : "coût des manquantes",
    };
  }

  // Ce que chacun peut donner à l'autre
  function matchLists(mine, theirs) {
    const myWants = new Set((mine.wants || []).map(w => w.card_id));
    const theirWants = new Map((theirs.wants || []).map(w => [w.card_id, w]));
    const myWantsMap = new Map((mine.wants || []).map(w => [w.card_id, w]));
    const iGive = (mine.offers || []).filter(o => theirWants.has(o.card_id))
      .map(o => ({ ...o, priority: !!theirWants.get(o.card_id).priority }));
    const iGet = (theirs.offers || []).filter(o => myWants.has(o.card_id))
      .map(o => ({ ...o, priority: !!myWantsMap.get(o.card_id).priority }));
    return { iGive, iGet, mutual: iGive.length > 0 && iGet.length > 0 };
  }

  /* ============ Valeur des cartes ============ */
  // Décote selon l'état (base : prix du marché, supposé Near Mint). « Non précisé » est compté comme Near Mint.
  const COND_FACTOR = { MT: 1, NM: 1, "": 1, EX: 0.85, GD: 0.7, LP: 0.6, PL: 0.45, PO: 0.25 };
  function conditionFactor(cond) { return own(COND_FACTOR, cond || "") ? COND_FACTOR[cond || ""] : 1; }
  function cardValue(price, cond) {
    if (typeof price !== "number" || !isFinite(price) || price <= 0) return null;
    return round2(price * conditionFactor(cond));
  }
  // Prix du marché Cardmarket (moyenne 30 jours en priorité), sans prix perso : même base pour tout le monde
  function marketPrice(p) {
    const c = p && p.cm; if (!c) return null;
    const v = [c.avg30, c.avg7, c.avg, c.trend, c.avg30H, c.trendH].find(x => typeof x === "number" && x > 0);
    return v == null ? null : v;
  }

  /* ============ Équilibre d'un échange ============ */
  const DEFAULT_TOLERANCE = 0.10;   // écart accepté : 10 % de la plus grosse part…
  const MIN_GAP = 1;                // … et au moins 1 € (pour les petites cartes)
  function allowedGap(a, b, tolerance) {
    const tol = tolerance == null ? DEFAULT_TOLERANCE : tolerance;
    return Math.max(MIN_GAP, tol * Math.max(a, b));
  }
  function tradeBalance(giveValues, receiveValues, tolerance) {
    const sum = vs => round2(vs.reduce((s, v) => s + (typeof v === "number" ? v : 0), 0));
    const give = sum(giveValues), receive = sum(receiveValues);
    const gap = round2(Math.abs(give - receive));
    const base = Math.max(give, receive);
    return { give, receive, gap, gapPct: base ? gap / base : 0,
      balanced: gap <= allowedGap(give, receive, tolerance) + 1e-9,
      favours: give > receive ? "them" : receive > give ? "me" : "none" };
  }

  // Choisit, parmi les cartes que je peux donner et celles que je peux recevoir, un échange dont les
  // valeurs se rapprochent. Objectif : échanger le plus de cartes possible (les cartes prioritaires
  // comptent double), écart sous le seuil ; à égalité, le plus petit écart puis la plus grosse valeur.
  // Les cartes sans prix ne sont pas proposées automatiquement.
  // giveCands / getCands : [{card_id, value, priority}] — renvoie {give:[ids], receive:[ids], giveValue, receiveValue, gap, balanced…}
  function proposeTrade(giveCands, getCands, opts) {
    const o = opts || {};
    const tol = o.tolerance == null ? DEFAULT_TOLERANCE : o.tolerance;
    const maxPerSide = o.maxPerSide || 20;
    const prep = list => (list || [])
      .filter(c => typeof c.value === "number" && c.value > 0)
      .sort((a, b) => (b.priority - a.priority) || (b.value - a.value) || String(a.card_id).localeCompare(String(b.card_id)))
      .slice(0, maxPerSide);
    const G = prep(giveCands), R = prep(getCands);
    if (!G.length || !R.length) return null;

    // Valeurs en unités entières (pas adaptatif, au plus ~2000 unités par côté)
    const total = Math.max(G.reduce((s, c) => s + c.value, 0), R.reduce((s, c) => s + c.value, 0));
    const unit = Math.max(0.01, Math.ceil(total * 100 / 2000) / 100);
    const toU = v => Math.max(1, Math.round(v / unit));

    // Sac à dos : meilleur score atteignable pour chaque somme, avec reconstruction
    function table(list) {
      const S = list.reduce((s, c) => s + toU(c.value), 0);
      const n = list.length;
      const best = new Float64Array(S + 1).fill(-1); best[0] = 0;
      const take = [];   // take[i][s] = 1 si l'objet i est pris pour atteindre s
      for (let i = 0; i < n; i++) {
        const w = toU(list[i].value), sc = list[i].priority ? 2 : 1;
        const tk = new Uint8Array(S + 1);
        for (let s = S; s >= w; s--) {
          if (best[s - w] >= 0 && best[s - w] + sc > best[s]) { best[s] = best[s - w] + sc; tk[s] = 1; }
        }
        take.push(tk);
      }
      const pick = s => {   // reconstruit un sous-ensemble de somme s
        const chosen = [];
        for (let i = n - 1; i >= 0 && s > 0; i--) if (take[i][s]) { chosen.push(list[i]); s -= toU(list[i].value); }
        return chosen;
      };
      return { best, S, pick };
    }
    const tg = table(G), tr = table(R);
    const evalPair = (sg, sr) => {
      const a = sg * unit, b = sr * unit, gap = Math.abs(a - b);
      return { score: tg.best[sg] + tr.best[sr], gap, value: a + b, ok: gap <= allowedGap(a, b, tol) + unit };
    };
    let bestOk = null, bestAny = null;
    for (let sg = 1; sg <= tg.S; sg++) {
      if (tg.best[sg] < 0) continue;
      for (let sr = 1; sr <= tr.S; sr++) {
        if (tr.best[sr] < 0) continue;
        const e = evalPair(sg, sr);
        if (e.ok && (!bestOk || e.score > bestOk.score || (e.score === bestOk.score &&
          (e.gap < bestOk.gap - 1e-9 || (Math.abs(e.gap - bestOk.gap) < 1e-9 && e.value > bestOk.value))))) bestOk = { ...e, sg, sr };
        if (!bestAny || e.gap < bestAny.gap - 1e-9 || (Math.abs(e.gap - bestAny.gap) < 1e-9 && e.score > bestAny.score)) bestAny = { ...e, sg, sr };
      }
    }
    const win = bestOk || bestAny;
    const give = tg.pick(win.sg), receive = tr.pick(win.sr);
    const bal = tradeBalance(give.map(c => c.value), receive.map(c => c.value), tol);
    return { give: give.map(c => c.card_id), receive: receive.map(c => c.card_id),
      giveValue: bal.give, receiveValue: bal.receive, gap: bal.gap, gapPct: bal.gapPct, balanced: bal.balanced, favours: bal.favours };
  }

  /* ============ Propositions d'échange ============ */
  // Statuts : pending → accepted | declined | cancelled | countered ; accepted → completed | cancelled
  const TRADE_STATUSES = ["pending", "accepted", "declined", "cancelled", "countered", "completed"];
  // Actions possibles pour l'utilisateur `me` sur la proposition `t`
  function tradeActions(t, me) {
    const isProposer = t.proposer === me, isRecipient = t.recipient === me;
    if (!isProposer && !isRecipient) return [];
    const acts = [];
    if (t.status === "pending") {
      if (isRecipient) acts.push("accept", "decline", "counter");
      if (isProposer) acts.push("cancel");
    } else if (t.status === "accepted") {
      const done = isProposer ? t.proposer_done : t.recipient_done;
      if (!done) acts.push("done");
      acts.push("cancel");
    } else if (t.status === "completed") {
      const applied = isProposer ? t.proposer_applied : t.recipient_applied;
      if (!applied) acts.push("apply");
    }
    return acts;
  }
  // Du point de vue de `me` : ce que je donne / ce que je reçois
  function tradeSides(t, me) {
    return t.proposer === me ? { give: t.give || [], receive: t.receive || [], partner: t.recipient }
      : { give: t.receive || [], receive: t.give || [], partner: t.proposer };
  }

  // Applique un échange terminé à ma collection (renvoie une nouvelle collection et un résumé)
  // Échange marqué « appliqué » par le serveur mais dont la réponse s'est perdue (coupure) : avant, l'appareil
  // croyait à « déjà appliqué ailleurs », les cartes reçues n'arrivaient jamais et plus aucun bouton ne
  // permettait de le refaire. Avant l'appel, on note l'état des cartes concernées (tradeNote) ; au passage
  // suivant, tradeRecovery décide : "apply" (serveur : appliqué pour moi, cartes inchangées → appliquer ici,
  // sans rappeler le serveur), "changed" (cartes modifiées entre-temps : un autre appareil l'a sans doute
  // appliqué → oublier la note, prévenir), "keep" (pas encore appliqué : le chemin normal s'en charge) ou
  // "forget" (échange annulé, inconnu…). Comparaison insensible à l'ordre des clés (jsonb).
  function tradeNote(collection, t, me) {
    const c = normalize(collection), { give, receive } = tradeSides(t || {}, me), cards = {};
    for (const card of give.concat(receive)) {
      const id = card && card.card_id;
      if (typeof id !== "string" || !id || id === "__proto__") continue;
      cards[id] = c.owned[id] ? { o: true, i: normalizeItem(c.items[id]) } : { o: false, i: null };
    }
    return { trade: t && t.id, cards };
  }
  function tradeRecovery(collection, note, t, me) {
    if (!note || !isObj(note.cards) || !t || note.trade !== t.id) return "forget";
    if (t.proposer !== me && t.recipient !== me) return "forget";
    if (t.status !== "completed") return "forget";
    const applied = t.proposer === me ? t.proposer_applied : t.recipient_applied;
    if (!applied) return "keep";
    return same(canon(tradeNote(collection, t, me).cards), canon(note.cards)) ? "apply" : "changed";
  }
  /* Ce qu'un échange reçu écrit dans MA collection vient de l'autre personne (la base ne fait que borner les
   * longueurs) : seulement des valeurs sûres. Avant, `img` était recopiée telle quelle — une adresse quelconque, chargée
   * ensuite par les vignettes (pistage), enregistrée et synchronisée — et `card_id: "constructor"` créait
   * `items.constructor` (architecte). Les identifiants de carte ne sont pas restreints en caractères (Zarbi « exu-! »). */
  const IMG_SURE = /^https:\/\/assets\.tcgdex\.net\/[\w./-]+$/;
  function imageSure(u) { return typeof u === "string" && IMG_SURE.test(u) ? u : null; }
  const idCarteSur = (id) => typeof id === "string" && id.length > 0 && id.length <= 64 && !(id in Object.prototype) && !/[\s"'<>\\]/.test(id);
  const SET_SUR = /^[A-Za-z0-9][\w.-]{0,63}$/;
  const texteSur = (v, d) => (typeof v === "string" && v.trim() ? v.slice(0, 120) : d);
  /* Quantités des cartes à DONNER au moment où l'appareil voit l'échange accepté. Entre l'accord et la confirmation
   * de l'autre (parfois des jours), on remet la carte et on la retire souvent soi-même (« − ») : avant, l'échange
   * appliqué la retirait une 2e fois — le dernier exemplaire disparaissait (avocat). Avec cette note, `applyTrade` ne
   * retire pas ce qui a déjà baissé depuis l'accord, et le dit (`summary.deja`). */
  function noteAccord(collection, t, me, trades) {
    const c = normalize(collection), q = {};
    // Échanges déjà appliqués par moi à cet instant (leur retrait est dans `q`) : sans horloge (relecteur : l'heure de
    // l'appareil et celle du serveur peuvent différer)
    const avant = (Array.isArray(trades) ? trades : []).filter(u => u && u.status === "completed"
      && ((u.proposer === me && u.proposer_applied) || (u.recipient === me && u.recipient_applied))).map(u => u.id);
    for (const card of tradeSides(t, me).give) {
      const id = card && card.card_id;
      if (!idCarteSur(id) || hasOwn(q, id)) continue;
      q[id] = hasOwn(c.owned, id) && c.owned[id] ? normalizeItem(c.items[id]).q : 0;
    }
    // Cartes à RECEVOIR : ajoutées à la main avant la confirmation (carte en main, cochée ou scannée), l'échange les
    // ajouterait une 2e fois. Seulement signalé (architecte : une hausse peut venir d'un booster — jamais d'ajout sauté)
    const recu = {};
    for (const card of tradeSides(t, me).receive) {
      const id = card && card.card_id;
      if (!idCarteSur(id) || hasOwn(recu, id)) continue;
      recu[id] = hasOwn(c.owned, id) && c.owned[id] ? normalizeItem(c.items[id]).q : 0;
    }
    const note = { trade: t && t.id, q, avant };
    if (Object.keys(recu).length) note.recu = recu;
    return note;
  }
  /* La note d'accord, sans les cartes qu'un AUTRE échange terminé depuis a données (sur cet appareil ou un autre) :
   * leur baisse n'est pas un retrait à la main — deux échanges acceptés donnant chacun un Pikachu en retiraient un seul
   * (relecteur, testeur). Date du serveur (`updated_at`), avec une marge pour l'horloge : dans le doute, la
   * protection saute pour cette carte et l'échange retire comme avant. */
  const MARGE_ACCORD = 10 * 60000;
  function accordUtile(accord, t, trades, me) {
    if (!isObj(accord) || !isObj(accord.q) || !t || accord.trade !== t.id) return null;
    const depuis = Number(accord.at) || 0, q = {}, recu = {};
    for (const id of Object.keys(accord.q)) if (idCarteSur(id)) q[id] = accord.q[id];
    if (isObj(accord.recu)) for (const id of Object.keys(accord.recu)) if (idCarteSur(id)) recu[id] = accord.recu[id];
    for (const u of Array.isArray(trades) ? trades : []) {
      // Seulement un échange déjà APPLIQUÉ par moi (ici ou ailleurs) : terminé mais pas encore appliqué, ses cartes ne
      // sont pas encore dans ma collection (deux échanges terminés ensemble s'annulaient la protection — testeur)
      if (!u || u.id === t.id || u.status !== "completed" || !((u.proposer === me && u.proposer_applied) || (u.recipient === me && u.recipient_applied))) continue;
      // Terminé AVANT la note : déjà compté dans la quantité notée. Liste notée (sans horloge) ; à défaut (ancienne note),
      // la date du serveur avec une marge
      if (Array.isArray(accord.avant)) { if (accord.avant.includes(u.id)) continue; }
      else { const quand = Date.parse(u.updated_at); if (isFinite(quand) && quand < depuis - MARGE_ACCORD) continue; }
      for (const card of tradeSides(u, me).give) if (card && hasOwn(q, card.card_id)) delete q[card.card_id];
      // Une carte qu'un autre échange m'a apportée depuis : sa hausse n'est pas un ajout à la main
      for (const card of tradeSides(u, me).receive) if (card && hasOwn(recu, card.card_id)) delete recu[card.card_id];
    }
    const out = { ...accord, q };
    if (isObj(accord.recu)) out.recu = recu;
    return out;
  }
  function applyTrade(collection, t, me, accord) {
    const c = normalize(JSON.parse(JSON.stringify(normalize(collection))));
    const { give, receive } = tradeSides(t, me);
    const summary = { removed: 0, added: 0, missing: [], deja: [] };
    // Exemplaires déjà partis depuis l'accord (retirés à la main) : autant de retraits de l'échange sautés
    const deja = {};
    if (isObj(accord) && t && accord.trade === t.id && isObj(accord.q)) {
      for (const id of Object.keys(accord.q)) {
        if (!idCarteSur(id)) continue;
        const avant = Math.max(0, Math.floor(Number(accord.q[id]) || 0));
        const maintenant = hasOwn(c.owned, id) && c.owned[id] ? normalizeItem(c.items[id]).q : 0;
        if (avant > maintenant) deja[id] = avant - maintenant;
      }
    }
    // Exemplaires apparus depuis l'accord sur une carte à recevoir : peut-être ajoutée à la main — signalé, jamais sauté
    const hausse = {};
    if (isObj(accord) && t && accord.trade === t.id && isObj(accord.recu)) {
      for (const id of Object.keys(accord.recu)) {
        if (!idCarteSur(id)) continue;
        const avant = Math.max(0, Math.floor(Number(accord.recu[id]) || 0));
        const maintenant = hasOwn(c.owned, id) && c.owned[id] ? normalizeItem(c.items[id]).q : 0;
        if (maintenant > avant) hausse[id] = maintenant - avant;
      }
    }
    const enPlus = [];
    for (const card of give) {
      const id = card && card.card_id;
      if (!idCarteSur(id)) continue;
      if (deja[id] > 0) {
        deja[id]--; summary.deja.push(id);
        // L'exemplaire « à échanger » est parti : la marque ne reste pas sur celui qu'on garde (« − » ne l'ôtait pas)
        if (hasOwn(c.owned, id) && c.owned[id]) { const it = normalizeItem(c.items[id]); c.items[id] = normalizeItem({ ...it, t: Math.max(0, Math.min(it.q, it.t - 1)) }); }
        continue;
      }
      if (!hasOwn(c.owned, id) || !c.owned[id]) { summary.missing.push(id); continue; }
      const before = normalizeItem(c.items[id]);
      const it = removeCopy(before, card.cond == null ? null : card.cond);
      if (!it) { delete c.owned[id]; delete c.items[id]; delete c.ownedMeta[id]; }
      else { it.t = Math.max(0, Math.min(it.q, before.t - 1)); c.items[id] = it; }
      summary.removed++;
    }
    for (const card of receive) {
      const id = card && card.card_id;
      if (!idCarteSur(id)) continue;
      if (hasOwn(c.owned, id) && c.owned[id]) {
        c.items[id] = keepCopy(c.items[id], card.cond == null ? null : card.cond);
      } else {
        c.owned[id] = true;
        c.items[id] = { q: 1, c: validCond(card.cond) ? card.cond : "", t: 0 };   // état : un code connu, sinon rien
        const setId = typeof card.set_id === "string" && SET_SUR.test(card.set_id) ? card.set_id : idSet(id);
        c.ownedMeta[id] = { name: texteSur(card.name, id), set: texteSur(card.set_name, idSet(id)), setId, n: texteSur(card.num, ""), img: imageSure(card.img) };
      }
      summary.added++;
      if (hausse[id] > 0) { hausse[id]--; enPlus.push(id); }
    }
    if (enPlus.length) summary.enPlus = enPlus;
    return { collection: c, summary };
  }

  /* ============ Journal d'utilisation ============ */
  // Mêmes noms que la liste acceptée par log_events (supabase-setup.sql)
  const EVENT_NAMES = ["app_open", "set_open", "card_owned", "card_unowned", "scan_success", "scan_manual",
    "signin", "signup", "profile_created", "share_enabled", "visibility_changed", "wants_view", "partners_view",
    "partner_view", "shared_view", "trade_proposed", "trade_action", "friend_request", "export", "import",
    "backup_restored", "install", "print_missing", "error"];
  // Garde un événement sûr et compact : nom connu, 8 propriétés au plus, valeurs simples, textes courts.
  // Renvoie null si l'événement doit être ignoré.
  function sanitizeEvent(name, props, at) {
    if (!EVENT_NAMES.includes(name)) return null;
    const out = {};
    let n = 0;
    for (const [k, v] of Object.entries(props || {})) {
      if (n >= 8 || !/^[a-z_]{1,24}$/.test(k)) continue;
      if (typeof v === "number" && isFinite(v)) out[k] = Math.round(v * 100) / 100;
      else if (typeof v === "boolean") out[k] = v;
      else if (typeof v === "string") out[k] = v.slice(0, k === "msg" ? 160 : 60);
      else continue;
      n++;
    }
    return { name, props: out, at: new Date(at == null ? Date.now() : at).toISOString() };
  }
  function newDeviceId(rand) {
    const r = rand || Math.random, abc = "abcdefghijklmnopqrstuvwxyz0123456789";
    let s = ""; for (let i = 0; i < 24; i++) s += abc[Math.floor(r() * abc.length)];
    return s;
  }

  /* ============ Images ============ */
  // Choisit la vignette d'une carte comme le ferait l'attribut srcset : la plus petite image assez large
  // pour l'emplacement (largeur CSS × densité de pixels de l'écran). En mode économie de données, toujours
  // la petite. im = { s: petite image, l: grande image, w: [largeur petite, largeur grande] }.
  function pickThumb(im, slot, dpr, saveData) {
    if (!im) return null;
    if (saveData || !im.l) return im.s;
    return (slot || 0) * (dpr || 1) <= im.w[0] ? im.s : im.m || im.l;
  }

  /* ============ Exploration : un Pokémon ou un illustrateur, toutes extensions confondues ============ */
  // Adresse d'une page d'exploration : « pokemon-25 » (n° du Pokédex national) ou « illustrateur-<nom> ».
  // Renvoie { kind: "pokemon", dexId } ou { kind: "illustrator", name }, sinon null.
  function parseExploreHash(h) {
    const s = String(h ?? "");
    let m = /^pokemon-(\d{1,4})$/.exec(s);
    if (m && +m[1] > 0) return { kind: "pokemon", dexId: +m[1] };
    m = /^illustrateur-(.+)$/.exec(s);
    if (m && m[1].trim()) return { kind: "illustrator", name: m[1].trim() };
    return null;
  }
  function exploreHash(q) {
    return q.kind === "pokemon" ? "pokemon-" + q.dexId : "illustrateur-" + encodeURIComponent(q.name);
  }
  // Texte bien formé pour le cloud : PostgreSQL (jsonb) refuse une moitié de paire de substitution (demi-emoji)
  // ou un caractère nul, dans une valeur comme dans une clé — et tout le document avec (mesuré : la synchro
  // échouerait sans fin). Moitié isolée → « \uFFFD », nul retiré. Récursif ; rend l'objet d'origine (même
  // référence) quand il n'y a rien à réparer. Une clé « __proto__ » reste une clé comme une autre.
  // Sans « lookbehind » (regard en arrière) : il casse tout le fichier sur Safari iOS < 16.4 (relecteur). Une paire complète
  // est capturée et rendue telle quelle ; toute autre moitié devient U+FFFD.
  const repareTexte = s => {
    if (!/[\uD800-\uDFFF\u0000]/.test(s)) return s;
    const r = s.replace(/([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]|\u0000/g, (m, paire) => paire || (m === "\u0000" ? "" : "\uFFFD"));
    return r === s ? s : r;
  };
  function wellFormed(v) {
    if (typeof v === "string") return repareTexte(v);
    if (Array.isArray(v)) {
      let out = null;
      v.forEach((x, i) => { const y = wellFormed(x); if (y !== x) { out = out || v.slice(); out[i] = y; } });
      return out || v;
    }
    if (v && typeof v === "object") {
      let change = false;
      const paires = Object.keys(v).map(k => { const k2 = repareTexte(k), x = v[k], y = wellFormed(x); if (k2 !== k || y !== x) change = true; return [k2, y]; });
      if (!change) return v;
      const o = {};
      for (const [k, y] of paires) Object.defineProperty(o, k, { value: y, enumerable: true, writable: true, configurable: true });
      return o;
    }
    return v;
  }
  // Recherche tapée par l'utilisateur : « ecarlate » trouve « Écarlate », « salameche » « Salamèche »,
  // « coeur » « Cœur », l'apostrophe courbe des téléphones vaut l'apostrophe droite. `q` vide : tout passe.
  // Le tiret vaut une espace : « dracaufeu ex » trouve « Dracaufeu-ex », « porygon z » « Porygon-Z » (avocat) — dans
  // les filtres locaux (extension, classeur, mes cartes) ; l'accueil en ligne ne demande à TCGdex que les suffixes.
  function searchFold(s) {
    return String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[\u2018\u2019\u02bc`´]/g, "'")
      .replace(/[-\u2010\u2011]/g, " ").replace(/\s+/g, " ").trim();
  }
  function textMatches(q, ...champs) {
    const f = searchFold(q);
    return !f || champs.some(c => c != null && searchFold(c).includes(f));
  }
  // Recherche dans les cartes d'une extension : chaque mot tapé doit se retrouver dans le nom, l'extension
  // ou le numéro (« pikachu 001 »). Un numéro se tape comme il est imprimé sur la carte : « 001/004 »,
  // « 1/4 », « #001 », « tg01 » trouvent la carte n° 001 (ou TG01), zéros de tête ignorés ; la partie après
  // la barre (nombre de cartes de l'extension) ne compte pas.
  function cardMatches(q, card) {
    const c = card || {}, num = String(c.localId ?? "");
    // La phrase entière d'abord : tout ce que l'ancienne recherche trouvait est encore trouvé
    if (textMatches(q, c.name, num, c.set && c.set.name)) return true;
    // « 001 / 4 » comme « 001/4 » ; « n° 1 », « no 1 », « # 1 » comme « n°1 »
    const f = searchFold(q).replace(/\s*\/\s*/g, "/").replace(/(^| )(#|n°|no) (?=\d)/g, "$1$2");
    if (!f) return true;
    const sansZeros = s => searchFold(s).replace(/^([a-z]*)0+(?=\d)/, "$1");
    const numero = t => {
      const n = t.replace(/^(#|n°|no)/, "").split("/")[0];
      return /\d/.test(n) && sansZeros(n) === sansZeros(num);
    };
    return f.split(" ").every(t => numero(t) || textMatches(t, c.name, num, c.set && c.set.name));
  }
  // Texte comparable : sans accents, sans casse, espaces réduits
  const fold = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  // Fusionne des listes de cartes (une par langue, la langue choisie d'abord) : une carte par id,
  // marquée en: true si elle ne vient que d'une liste de secours ; l'image de secours comble un manque.
  function mergeLangCards(lists) {
    const out = new Map();
    (lists || []).forEach((list, i) => (Array.isArray(list) ? list : []).forEach(c => {
      if (!c || !c.id) return;
      const had = out.get(c.id);
      if (!had) out.set(c.id, { ...c, en: i > 0 });
      else if (!had.image && c.image) had.image = c.image;
    }));
    return [...out.values()];
  }
  // Nom d'un Pokémon d'après ses cartes : le nom de carte le plus fréquent (« Pikachu » plutôt que
  // « Pikachu V »), le plus court en cas d'égalité.
  function pokemonName(cards) {
    const n = new Map();
    for (const c of cards || []) if (c && c.name) n.set(c.name, (n.get(c.name) || 0) + 1);
    let best = null;
    for (const [name, k] of n) {
      const b = best && n.get(best);
      if (!best || k > b || (k === b && (name.length < best.length || (name.length === best.length && name < best)))) best = name;
    }
    return best;
  }
  // Classe des éléments selon un texte tapé (accents et casse ignorés) : nom exact d'abord, puis ceux qui
  // commencent par le texte, puis ceux dont un mot commence par le texte, puis ceux qui le contiennent ;
  // ordre alphabétique dans chaque groupe. keys(x) donne le ou les noms d'un élément (le meilleur compte,
  // et un élément trouvé par son premier nom passe avant ceux trouvés par un autre).
  // Noms de Pokémon et d'illustrateurs comparés sans tiret, point ni deux-points (en plus des accents, de « œ » et
  // de la forme de l'apostrophe) : « porygon z » trouve « Porygon-Z », « ho oh » « Ho-Oh », « m mime » « M. Mime »,
  // « type 0 » « Type:0 » (avant : rien — architecte, avocat). Le nom officiel trouvé est ensuite demandé à TCGdex.
  const nomFold = s => searchFold(s).replace(/[.:]/g, " ").replace(/\s+/g, " ").trim();
  function rankByText(items, text, keys, max) {
    const q = nomFold(text);
    if (!q) return [];
    const groups = [[], [], [], []];
    for (const x of items || []) {
      let best = 9, label = null, idx = 0;
      [].concat(keys(x)).forEach((k, i) => {
        const f = nomFold(k);
        if (!f) return;
        const r = f === q ? 0 : f.startsWith(q) ? 1 : f.split(/[\s\-.'’]+/).some(w => w.startsWith(q)) ? 2 : f.includes(q) ? 3 : 9;
        if (r < best) { best = r; label = k; idx = i; }
      });
      if (best < 9) groups[best].push([x, label, idx]);
    }
    // À rang égal, le premier nom (langue choisie) passe avant les autres
    const byLabel = (a, b) => a[2] - b[2] || a[1].localeCompare(b[1], "fr");
    return groups.flatMap(g => g.sort(byLabel)).slice(0, max || 20).map(e => e[0]);
  }
  // Retrouve un illustrateur dans la liste connue à partir d'un texte tapé (sans doublon de casse)
  function findIllustrators(list, text, max) {
    const seen = new Set(), uniq = [];
    for (const name of list || []) {
      const f = fold(name);
      if (f && !seen.has(f)) { seen.add(f); uniq.push(name); }
    }
    return rankByText(uniq, text, n => n, max);
  }
  // Complétion des Pokémon. names = [[n° du Pokédex, "nom français", "nom anglais"], ...].
  // Cherche dans les deux langues, ou par numéro (« 25 », « n°25 », « #025 »).
  // Renvoie [{ dexId, name, other }] : name dans la langue choisie, other dans l'autre si différent.
  function suggestPokemon(names, text, lang, max) {
    const list = Array.isArray(names) ? names.filter(x => Array.isArray(x) && x[0] > 0 && x[1]) : [];
    const fmt = x => {
      const fr = x[1], en = x[2] || x[1], name = lang === "en" ? en : fr, other = lang === "en" ? fr : en;
      return { dexId: x[0], name, other: fold(other) === fold(name) ? null : other };
    };
    const num = /^\s*(?:n\s*°?|#)?\s*0*(\d{1,4})\s*$/i.exec(String(text ?? ""));
    if (num) return list.filter(x => x[0] === +num[1]).map(fmt);
    return rankByText(list, text, x => lang === "en" ? [x[2], x[1]] : [x[1], x[2]], max).map(fmt);
  }
  // Extension complétée par sa version anglaise (la base française est incomplète) : images manquantes
  // reprises de l'anglais, cartes absentes ajoutées (marquées `en`), total officiel le plus grand.
  // Ne modifie ni `set` ni `en`.
  function withEnglish(set, en) {
    const enCards = (en && Array.isArray(en.cards)) ? en.cards : [];
    const m = new Map(enCards.map(c => [c.id, c]));
    const cards = (set.cards || []).map(c => (!c.image && m.get(c.id) && m.get(c.id).image ? { ...c, image: m.get(c.id).image } : c));
    const have = new Set(cards.map(c => c.id));
    const extra = enCards.filter(c => !have.has(c.id)).map(c => ({ ...c, en: true }));
    const out = { ...set, cards: extra.length ? cards.concat(extra) : cards };
    if (((en && en.cardCount && en.cardCount.total) || 0) > ((set.cardCount && set.cardCount.total) || 0)) out.cardCount = en.cardCount;
    return out;
  }
  // Progression d'UNE extension (« n / total » de l'accueil et de la liste des extensions). Possédées :
  // comptées dans la liste des cartes connues (`ids`, français + anglais, une fois l'extension ouverte), à
  // défaut par préfixe d'identifiant (sans les sous-extensions `subs`). Total : jamais moins que les cartes
  // connues — avant, 4 possédées sur 6 connues s'affichaient « 4/4 », barre complète. Sans liste connue,
  // le total officiel est gardé tel quel (on ignore le vrai total : on n'en invente pas).
  // Message d'échec de chargement (extension, cartes, liste des extensions), selon la cause, sans jargon :
  // « Failed to fetch » ne dit rien au collectionneur. `reessai` : un nouvel essai automatique a du sens
  // (réseau, service en panne) ; pas pour une page introuvable (404), qui le restera.
  function messageChargement(quoi, err, enLigne) {
    const st = Number(err && err.status) || 0;
    if (st === 404) return { texte: `Impossible de charger ${quoi} : introuvable chez le service des cartes.`, reessai: false };
    if (st >= 500 || st === 408 || st === 429) return { texte: `Impossible de charger ${quoi} : le service des cartes ne répond pas pour le moment. Nouvel essai automatique à ton retour sur l'app.`, reessai: true };
    if (st) return { texte: `Impossible de charger ${quoi} (erreur ${st}). Réessaie plus tard.`, reessai: true };
    return { texte: `Impossible de charger ${quoi} : ${enLigne === false ? "pas de connexion internet" : "le réseau ne répond pas"}. Nouvel essai automatique au retour du réseau ou sur l'app.`, reessai: true };
  }

  // Recherche de cartes : une source qui n'a pas pu répondre (réseau coupé, réponse illisible, service en panne
  // ou surchargé) — par opposition à une réponse « rien trouvé » ou une demande refusée (400, 404).
  function estInjoignable(err) {
    if (!err) return false;
    const st = Number(err.status) || 0;
    return !st || st >= 500 || st === 408 || st === 429;
  }
  // Cause d'une recherche impossible, à dire à l'utilisateur (sans promettre de nouvel essai automatique)
  function causeRecherche(err, enLigne) {
    if (Number(err && err.status) || 0) return "le service des cartes ne répond pas pour le moment";
    return enLigne === false ? "pas de connexion internet" : "le réseau ne répond pas";
  }

  function progressOf(total, ids, owned, sid, subs) {
    const own = owned || {}, t = Number(total) > 0 ? Number(total) : 0;
    if (Array.isArray(ids)) {
      const n = ids.filter(id => own[id]).length;
      return { n, total: Math.max(t, ids.length) };
    }
    const sous = Array.isArray(subs) ? subs : [];
    const n = Object.keys(own).filter(id => own[id] && id.startsWith(sid + "-") && !sous.some(c => id.startsWith(c + "-"))).length;
    return { n, total: t };
  }
  // Liste des cartes d'une extension à enregistrer (progression « n / total » hors de sa page).
  // Lecture complète : la nouvelle liste, même plus courte. Lecture incomplète (une langue n'a pas
  // répondu) : jamais réduite — l'ancienne liste, complétée des cartes nouvelles ; sans ancienne liste,
  // rien (null : on n'écrit pas, la progression compte alors par préfixe d'identifiant).
  function setIdsToSave(prev, ids, complet) {
    const nouv = Array.isArray(ids) ? ids : [];
    if (complet) return nouv;
    if (!Array.isArray(prev)) return null;
    const vus = new Set(prev);
    return prev.concat(nouv.filter(id => !vus.has(id)));
  }
  // Recherche de l'accueil : un texte tapé pour trouver une extension peut être un Pokémon
  // (« Dracaufeu », « drac », « Dracaufeu ex »). Propose au plus `max` Pokémon dont un mot du nom
  // commence par le texte, sans les suffixes de carte (ex, V, VMAX, VSTAR, GX…). Rien sous 2 lettres
  // ni pour un nombre (un numéro d'extension, pas un Pokémon). « Méga » / « M » en tête sont ignorés aussi.
  const CARD_SUFFIX = /(?:[\s-]+(?:ex|gx|v|vmax|vstar|v[\s-]union|lv\.?\s?x|break|prime|legende|star|δ|delta))+\s*$/i;
  function pokemonHints(names, text, lang, max) {
    const entier = nomFold(searchFold(text).replace(CARD_SUFFIX, ""));
    // La saisie entière d'abord : « m mime » est M. Mime, pas « Méga » + Mime Jr. ; sinon sans « M » / « Méga »
    // (« m dracaufeu », « mega dracaufeu » → Dracaufeu)
    const essais = [entier, entier.replace(/^(?:mega |m )/, "").trim()];
    for (const q of essais) {
      if ((q.match(/\p{L}/gu) || []).length < 2) continue;
      const word = name => nomFold(name).split(" ").some(w => w.startsWith(q)) || nomFold(name).startsWith(q);
      const r = suggestPokemon(names, q, lang, 20).filter(x => word(x.name) || (x.other && word(x.other))).slice(0, max || 3);
      if (r.length) return r;
    }
    return [];
  }
  // Meilleure carte pour deviner le Pokémon d'un nom tapé : nom identique, sinon qui commence par
  // le texte, sinon qui le contient ; à égalité le nom le plus court (« Mew » avant « Mewtwo »).
  function bestNameMatch(cards, text) {
    const q = fold(text);
    if (!q) return null;
    let best = null, bestRank = 9;
    for (const c of cards || []) {
      const f = fold(c && c.name);
      const r = f === q ? 0 : f.startsWith(q) ? 1 : f.includes(q) ? 2 : 9;
      if (r < bestRank || (r === bestRank && r < 9 && f.length < fold(best.name).length)) { best = c; bestRank = r; }
    }
    return bestRank < 9 ? best : null;
  }
  // Formes d'un nom à demander à TCGdex, qui compare le texte tel quel alors que ses noms mélangent « ' » et
  // « ’ » selon les extensions (« d'Alola » : 39 cartes, « d’Alola » : 103 autres) et écrivent « œ » (« cœur »).
  // Un iPhone tape « ’ » par défaut, un clavier « ' » et « oe » : sans ces variantes, des cartes manquaient.
  // Un suffixe de carte s'écrit tantôt avec une espace, tantôt avec un tiret (« Dracaufeu ex » : 1 carte ;
  // « Dracaufeu-ex » : 20 autres) : l'autre forme est demandée aussi, juste après le texte (jamais évincée).
  // Rend le texte, l'autre forme du suffixe, ses deux apostrophes et sa forme « œ », sans doublon (4 au plus).
  function nameVariants(t) {
    const base = String(t ?? "").replace(/\s+/g, " ").trim();
    if (!base) return [];
    const droit = base.replace(/[\u2018\u2019\u02bc`´]/g, "'"), courbe = droit.replace(/'/g, "\u2019");
    const lie = x => x.replace(/OE/g, "Œ").replace(/Oe/g, "Œ").replace(/oe/g, "œ");
    const s = /^(.*?\S)(\s*-\s*| )(ex|gx|v|vmax|vstar)$/i.exec(base);
    const suffixe = s ? s[1] + (s[2].includes("-") ? " " : "-") + s[3] : null;
    return [...new Set([base, suffixe, droit, courbe, lie(droit), lie(courbe)].filter(Boolean))].slice(0, 4);
  }
  /* Fiche enregistrée d'une carte cochée (`ownedMeta`) : nom, extension, n°, image. Une carte affichée en ANGLAIS
   * dans une app en français (base française en panne, ou carte absente du français) est marquée `en:true` : dès que
   * la version française sera là, `ficheIncomplete` la fera réécrire (avant : le nom anglais restait pour toujours,
   * synchronisé et publié dans les échanges). Une fiche française déjà connue (`ancienne`, sans `en`) n'est jamais
   * remplacée par l'anglais : seuls l'image et l'extension manquantes sont complétées (pas de va-et-vient). */
  function ficheDe(c, set, lang, ancienne) {
    const s = isObj(set) ? set : {}, x = isObj(c) ? c : {};
    // Carte OU extension en anglais (liste des séries chargée pendant la panne : nom d'extension anglais) (testeur)
    const enAnglais = lang !== "en" && (!!x.en || !!s.en);
    const a = isObj(ancienne) && typeof ancienne.name === "string" && ancienne.name && !ancienne.en && !ancienne.prov ? ancienne : null;
    if (enAnglais && a) return { ...a, setId: a.setId || s.id, img: a.img || x.image || null };
    const f = { name: x.name, set: s.name, setId: s.id, n: x.localId, img: x.image || (isObj(ancienne) && ancienne.img) || null };
    if (enAnglais) f.en = true;
    return f;
  }
  // Fiche PROVISOIRE d'une carte cochée hors ligne, ni chargée ni connue de l'appareil (ouverte depuis une proposition,
  // la page d'un partenaire) : le nom que montrait la liste d'où elle vient. Sans `setId` ni image : `ficheIncomplete`
  // la fait réécrire à la prochaine ouverture de son extension. Jamais l'identifiant pris pour un nom (avocat).
  function ficheProvisoire(id, nom, nomExtension, numero) {
    const name = typeof nom === "string" ? nom.trim() : "";
    if (!name || name === id) return null;
    // `prov` : le nom vient d'une liste (peut-être en anglais) ; la vraie fiche le remplace toujours (relecteur)
    const f = { name, n: numero != null && numero !== "" ? String(numero) : String(id).slice(String(id).lastIndexOf("-") + 1), img: null, prov: true };
    if (typeof nomExtension === "string" && nomExtension.trim()) f.set = nomExtension.trim();
    return f;
  }
  // Fiche à (ré)écrire : absente, sans extension, sans image alors que la carte en a une, ou restée en anglais
  // alors que la carte ET son extension sont maintenant connues en français.
  function ficheIncomplete(m, c, lang, set) {
    const x = isObj(c) ? c : {};
    return !isObj(m) || !m.setId || !!m.prov || (!m.img && !!x.image) || (!!m.en && lang !== "en" && !x.en && !(isObj(set) && set.en));
  }
  // Les cartes possédées, telles que l'appareil les connaît (`ownedMeta`), au format d'une recherche TCGdex : pour
  // répondre « est-ce que je l'ai ? » sans réseau. Une carte sans nom enregistré est ignorée (jamais devinée).
  function cartesPossedees(owned, ownedMeta) {
    const out = [];
    if (!isObj(owned)) return out;
    for (const id of Object.keys(owned)) {
      if (owned[id] !== true) continue;
      const m = isObj(ownedMeta) && hasOwn(ownedMeta, id) && isObj(ownedMeta[id]) ? ownedMeta[id] : null;
      if (!m || typeof m.name !== "string" || !m.name.trim()) continue;
      out.push({ id, name: m.name, localId: m.n != null && m.n !== "" ? String(m.n) : id.slice(id.lastIndexOf("-") + 1),
        image: typeof m.img === "string" ? m.img : null, setName: typeof m.set === "string" ? m.set : null });
    }
    return out;
  }
  // Cartes trouvées par leur nom : nom identique, puis qui commence par le texte, puis qui le contient ;
  // à égalité, l'extension la plus récente d'abord. Sans doublon. Renvoie les `max` premières et le total.
  // `tapes` : nombre des premiers `texts` venus de la saisie (les suivants : nom de Pokémon deviné). À rang égal, une
  // carte trouvée par la saisie passe avant une carte trouvée par le nom deviné (avant : « dracaufeu ex » montrait
  // d'abord les « Dracaufeu » tout court — avocat). Omis : tous comptent pareil.
  function rankCardsByName(cards, texts, setRank, max, tapes) {
    // searchFold : « ’ » = « ' », « œ » = « oe » (avant : « N’s Zoroark » ne classait pas « N's Zoroark »)
    const liste = (texts || []).map((t, i) => [searchFold(t), tapes == null || i < tapes ? 0 : 1]).filter(x => x[0]);
    const seen = new Map();
    for (const c of cards || []) {
      if (!c || !c.id || seen.has(c.id)) continue;
      const f = searchFold(c.name);
      let r = 9, src = 1;
      for (const [q, o] of liste) {
        const x = f === q ? 0 : f.startsWith(q) ? 1 : f.includes(q) ? 2 : 9;
        if (x < r || (x === r && o < src)) { r = x; src = o; }
      }
      if (r < 9) seen.set(c.id, { c, r, src, s: setRank(idSet(c.id)) ?? -1 });
    }
    const all = [...seen.values()].sort((a, b) => a.r - b.r || a.src - b.src || b.s - a.s || a.c.id.localeCompare(b.c.id));
    return { total: all.length, cards: all.slice(0, max).map(x => x.c) };
  }
  // Ordre « classeur » pour des cartes de plusieurs extensions : extension (selon setRank, la plus
  // ancienne d'abord), puis numéro dans l'extension. Les extensions inconnues vont à la fin.
  function sortBySetThenNum(cards, setRank) {
    const rank = c => { const r = setRank(idSet(c.id)); return r == null || r < 0 ? 1e9 : r; };
    const num = c => { const n = parseInt(c.localId, 10); return isNaN(n) ? 1e6 : n; };
    return cards.sort((a, b) => rank(a) - rank(b) || idSet(a.id).localeCompare(idSet(b.id))
      || num(a) - num(b) || String(a.localId).localeCompare(String(b.localId)));
  }

  /* ============ Historique de la valeur ============ */
  // Suivi jour par jour de la valeur de la collection, pour expliquer ce qui a changé.
  // hist = { ref, cur, days }
  //   cur  : dernier état connu aujourd'hui  { d: "AAAA-MM-JJ", mode, cards: { id: [prix unitaire | null, quantité] } }
  //   ref  : dernier état d'un jour précédent (point de comparaison « depuis hier »)
  //   days : valeur totale de chaque jour [{ d, v }], du plus ancien au plus récent
  const HISTORY_DAYS = 365;
  const cents = (p) => (typeof p === "number" && isFinite(p) && p >= 0 ? Math.round(p * 100) : null);
  function emptyHistory() { return { ref: null, cur: null, days: [] }; }
  function normalizeHistory(h) {
    if (!h || typeof h !== "object") return emptyHistory();
    const snap = (s) => (s && typeof s === "object" && typeof s.d === "string" && s.cards && typeof s.cards === "object" ? s : null);
    return { ref: snap(h.ref), cur: snap(h.cur), days: Array.isArray(h.days) ? h.days.filter((x) => x && typeof x.d === "string") : [] };
  }
  /* Historique de valeur venu d'une sauvegarde (fichier : non fiable). Avant, il n'était pas exporté : changer de
   * téléphone faisait repartir la courbe de zéro. Fusion sans perte : les jours de l'appareil gardent leur valeur, ceux
   * du fichier qui manquent s'ajoutent ; un point de comparaison (`ref`) n'est repris que si l'appareil n'en a pas, et
   * seulement d'un jour passé et du même mode de prix ; `cur` (aujourd'hui) reste celui de l'appareil, et le jour même
   * du fichier n'est pas repris (l'appareil le réécrit aussitôt). Entrées invalides écartées.
   * Rend { hist, jours } (jours ajoutés). */
  const JOUR = /^\d{4}-\d{2}-\d{2}$/, ID_CARTE = /^[A-Za-z0-9][\w.!?%-]{0,63}$/;
  function snapPropre(s) {
    if (!s || typeof s !== "object" || typeof s.d !== "string" || !JOUR.test(s.d) || !s.cards || typeof s.cards !== "object" || Array.isArray(s.cards)) return null;
    const cards = {};
    for (const id of Object.keys(s.cards)) {
      const e = s.cards[id];
      // Un identifiant de carte, jamais une clé d'objet (« constructor », « __proto__ »…) — relecteur, testeur
      if (!Array.isArray(e) || !ID_CARTE.test(id) || id in Object.prototype) continue;
      const p = e[0] == null ? null : cents(e[0]) != null ? e[0] : undefined, q = Math.floor(Number(e[1]));
      if (p === undefined || !(q > 0) || q > 1e6) continue;
      cards[id] = [p, q];
    }
    // Aucune carte valable : pas un point de comparaison (sinon fausse hausse « cartes ajoutées »)
    return Object.keys(cards).length ? { d: s.d, mode: typeof s.mode === "string" ? s.mode.slice(0, 20) : null, cards } : null;
  }
  function importHistory(local, fichier, today, mode) {
    const h = normalizeHistory(local);
    if (!fichier || typeof fichier !== "object") return { hist: h, jours: 0 };
    const deja = new Set(h.days.map((x) => x.d));
    const neufs = (Array.isArray(fichier.days) ? fichier.days : [])
      .filter((x) => x && typeof x.d === "string" && JOUR.test(x.d) && typeof x.v === "number" && isFinite(x.v) && x.v >= 0 && x.v < 1e9 && !deja.has(x.d) && (!today || x.d < today))
      .map((x) => ({ d: x.d, v: Math.round(x.v * 100) / 100 }));
    const vus = new Set(), uniques = neufs.filter((x) => (vus.has(x.d) ? false : (vus.add(x.d), true)));
    const days = h.days.concat(uniques).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).slice(-HISTORY_DAYS);
    let ref = h.ref;
    if (!ref) {
      // Même mode de prix que l'appareil seulement : sinon ses prix (« le plus bas » contre « moyenne 30 j ») passeraient
      // pour des hausses ou des baisses (testeur)
      const passe = [snapPropre(fichier.cur), snapPropre(fichier.ref)].filter((x) => x && (!today || x.d < today) && (!h.cur || x.d < h.cur.d) && (!mode || x.mode === mode))
        .sort((a, b) => (a.d < b.d ? 1 : -1))[0];
      if (passe) ref = passe;
    }
    const gardes = new Set(days.map((x) => x.d));
    return { hist: { ref, cur: h.cur, days }, jours: uniques.filter((x) => gardes.has(x.d)).length };
  }
  function snapshotValue(s) {
    if (!s) return 0;
    let c = 0;
    for (const id of Object.keys(s.cards)) { const e = s.cards[id]; if (!Array.isArray(e)) continue; const [p, q] = e; const pc = cents(p); if (pc != null) c += pc * (q || 0); }
    return c / 100;
  }
  // Enregistre l'état du jour `day`. cards : { id: [prix | null, quantité] } des cartes possédées.
  // Un prix inconnu (pas encore chargé) reprend le dernier prix connu, pour ne pas faire croire à une baisse.
  // Si le mode de prix a changé depuis hier, l'état d'hier est réévalué aux prix d'aujourd'hui :
  // seul un vrai changement (cartes ajoutées ou retirées) apparaît alors.
  function recordValue(hist, day, cards, mode, maxDays) {
    const h = normalizeHistory(hist);
    let ref = h.ref, cur = h.cur;
    if (cur && cur.d !== day) { if (cur.d < day) ref = cur; cur = null; }
    const known = (id) => {
      for (const s of [cur, ref]) { const e = s && hasOwn(s.cards, id) && s.cards[id]; if (Array.isArray(e) && cents(e[0]) != null) return e[0]; }
      return null;
    };
    const next = {};
    for (const id of Object.keys(cards || {})) {
      const [p, q] = cards[id] || [];
      const n = Math.max(0, Math.floor(q || 0));
      if (!n) continue;
      const pc = cents(p);
      next[id] = [pc != null ? pc / 100 : known(id), n];
    }
    if (ref && ref.mode !== mode) {
      const rc = {};
      for (const id of Object.keys(ref.cards)) rc[id] = [next[id] ? next[id][0] : ref.cards[id][0], ref.cards[id][1]];
      ref = { d: ref.d, mode, cards: rc };
    }
    cur = { d: day, mode, cards: next };
    const v = snapshotValue(cur);
    const days = h.days.filter((x) => x.d !== day).concat({ d: day, v }).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    return { ref, cur, days: days.slice(-(maxDays || HISTORY_DAYS)) };
  }
  // Ce qui a changé depuis le jour de référence, poste par poste (montants en euros, arrondis au centime) :
  //   added   : cartes (ou exemplaires) ajoutées      removed : cartes retirées
  //   up/down : hausses / baisses de prix des cartes déjà là (down trié de la plus forte baisse à la plus faible)
  //   priced  : cartes dont le prix est connu pour la première fois
  function valueChange(hist) {
    const h = normalizeHistory(hist);
    const from = snapshotValue(h.ref), to = snapshotValue(h.cur);
    const out = { since: h.ref ? h.ref.d : null, from, to, delta: Math.round((to - from) * 100) / 100,
      added: { value: 0, cards: [] }, removed: { value: 0, cards: [] }, up: { value: 0, cards: [] }, down: { value: 0, cards: [] }, priced: { value: 0, cards: [] } };
    if (!h.ref || !h.cur) return out;
    const sums = { added: 0, removed: 0, up: 0, down: 0, priced: 0 };
    const ids = new Set(Object.keys(h.ref.cards).concat(Object.keys(h.cur.cards)));
    for (const id of ids) {
      // Clés propres seulement : un identifiant « constructor » (fichier trafiqué) rendait une fonction (relecteur)
      const [p0, q0] = (hasOwn(h.ref.cards, id) && Array.isArray(h.ref.cards[id]) && h.ref.cards[id]) || [null, 0];
      const [p1, q1] = (hasOwn(h.cur.cards, id) && Array.isArray(h.cur.cards[id]) && h.cur.cards[id]) || [null, 0];
      const c0 = cents(p0), c1 = cents(p1), common = Math.min(q0, q1);
      if (q1 > q0) { const v = (c1 || 0) * (q1 - q0); sums.added += v; out.added.cards.push({ id, q: q1 - q0, price: c1 != null ? c1 / 100 : null, value: v / 100 }); }
      if (q0 > q1) { const v = (c0 ?? c1 ?? 0) * (q0 - q1); sums.removed -= v; out.removed.cards.push({ id, q: q0 - q1, price: (c0 ?? c1) != null ? (c0 ?? c1) / 100 : null, value: -v / 100 }); }
      if (common > 0 && c0 != null && c1 != null && c1 !== c0) {
        const v = (c1 - c0) * common, k = v > 0 ? "up" : "down";
        sums[k] += v; out[k].cards.push({ id, q: common, from: c0 / 100, to: c1 / 100, value: v / 100 });
      } else if (common > 0 && c0 == null && c1 != null) {
        const v = c1 * common; sums.priced += v; out.priced.cards.push({ id, q: common, price: c1 / 100, value: v / 100 });
      }
    }
    for (const k of Object.keys(sums)) out[k].value = sums[k] / 100;
    out.up.cards.sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
    out.down.cards.sort((a, b) => a.value - b.value || (a.id < b.id ? -1 : 1));
    out.added.cards.sort((a, b) => b.value - a.value || (a.id < b.id ? -1 : 1));
    out.removed.cards.sort((a, b) => a.value - b.value || (a.id < b.id ? -1 : 1));
    return out;
  }
  // Ensemble des cartes en baisse depuis la référence : { id: { from, to } }
  function droppedCards(hist) {
    const r = {};
    for (const c of valueChange(hist).down.cards) r[c.id] = { from: c.from, to: c.to };
    return r;
  }
  // Date à AFFICHER pour un jour « AAAA-MM-JJ » sans heure : midi local. `new Date("2026-12-01")` vaut minuit à
  // Greenwich, que `toLocaleDateString` montrait la veille à l'ouest (Québec, Antilles : « 30/11 » — architecte,
  // avocat). Un horodatage complet (avec heure) est lu tel quel ; une valeur vide ou illisible rend une date invalide.
  function dateJour(s) {
    const m = typeof s === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return new Date(s);
    // Jour impossible (« 2026-13-01 », « 2026-02-31 ») : invalide, pas un jour voisin plausible mais faux (testeur)
    const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : new Date(NaN);
  }
  // Date locale « AAAA-MM-JJ » (le jour de l'utilisateur, pas celui de Greenwich)
  function localDay(date) {
    const d = date || new Date(), z = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }

  /* ============ Profil ============ */
  const PSEUDO_RE = /^[A-Za-z0-9_-]{3,20}$/;
  function validPseudo(p) { return typeof p === "string" && PSEUDO_RE.test(p); }

  /* ============ Proposer tous ses doubles ============ */
  // Doubles pas encore proposés : pour chaque carte possédée, les exemplaires au-delà du 1er
  // qui ne sont pas « prêts à échanger ». Renvoie { cards, copies, ids }.
  function spareDoubles(collection) {
    const c = normalize(collection), ids = [];
    let copies = 0;
    for (const id of Object.keys(c.owned)) {
      const extra = qtyOf(c, id) - 1 - tradeOf(c, id);
      if (extra > 0) { ids.push(id); copies += extra; }
    }
    return { cards: ids.length, copies, ids: ids.sort() };
  }
  // Met « prêt à échanger » à q-1 pour ces cartes : on garde toujours 1 exemplaire, et on ne baisse
  // jamais un réglage déjà plus haut. Renvoie un nouvel objet `items` (l'original n'est pas modifié).
  function offerAllDoubles(collection) {
    const c = normalize(collection), out = { ...c.items };
    for (const id of spareDoubles(c).ids) {
      const it = normalizeItem(c.items[id]);
      out[id] = normalizeItem({ ...it, t: Math.max(it.t, it.q - 1) });
    }
    return out;
  }

  /* ============ Lecture du scanner (texte lu par l'OCR) ============ */
  // Déplacé tel quel depuis index.html pour être testé : numéros de carte, noms, chiffres confondus.
  const normTxt = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const normNum = s => String(s ?? "").toUpperCase().replace(/\s/g, "").replace(/^([A-Z]*)0*(\d)/, "$1$2");
  const PROMO = {SWSH:"swshp", SVP:"svp", SM:"smp", XY:"xyp", BW:"bwp", HGSS:"hgssp", DP:"dpp", MEP:"mep"};
  // Extrait les numéros de carte lus : « 025/165 », « TG05/TG30 », « SWSH050 »…
  function parseNums(text){
    const t = String(text || "").toUpperCase().replace(/[|\\]/g, "/");
    const out = [], seen = new Set();
    const fix = d => d.replace(/[OQD]/g, "0").replace(/[IL]/g, "1");
    const re = /(?:^|[^A-Z0-9])([A-Z]{0,3})\s?([0-9OQIL]{1,3})\s?\/\s?([A-Z]{0,3})\s?([0-9OQIL]{2,3})(?![0-9])/g;
    let m;
    // Un « préfixe » fait seulement de lettres prises pour des chiffres (O, Q, D, I, L) et qui n'est pas
    // un vrai préfixe d'extension est relu comme des chiffres : « O25/I65 » = 025/165 (et non 25/?).
    const confus = (p, digits, known) => (!known.test(p) && /^[OQDIL]+$/.test(p) && (p + digits).length <= 3 ? p + digits : null);
    // Les deux lectures sont gardées (corrigée d'abord) : si la lettre était une trace et non un chiffre,
    // l'ancienne lecture reste cherchée ; le score (total, nom) départage ensuite.
    const lire = (p1, d2, p3, d4) => {
      const d = fix(d2), td = fix(d4);
      if(!/^\d+$/.test(d) || !/^\d+$/.test(td) || +td < 5) return;
      const pre = /^(TG|GG|SV|RC|H)$/.test(p1) ? p1 : "";
      const num = pre + d, k = num + "/" + td;
      if(seen.has(k)) return; seen.add(k);
      out.push({num, total: p3 ? null : +td, raw: `${num}/${p3 || ""}${td}`});
    };
    while((m = re.exec(t))){
      const n2 = confus(m[1], m[2], /^(TG|GG|SV|RC|H)$/), t4 = confus(m[3], m[4], /^$/);
      if (n2 || t4) lire(n2 ? "" : m[1], n2 || m[2], t4 ? "" : m[3], t4 || m[4]);
      lire(m[1], m[2], m[3], m[4]);
    }
    const rp = /(SWSH|SVP|HGSS|MEP|SM|XY|BW|DP)\s?([0-9OQIL]{2,3})(?![0-9])/g;
    while((m = rp.exec(t))){
      const d = fix(m[2]); if(!/^\d+$/.test(d)) continue;
      const num = m[1] + d; if(seen.has(num)) continue; seen.add(num);
      out.push({num, total:null, promo:PROMO[m[1]], raw: m[1] + " " + d});
    }
    return out;
  }
  function lev(a, b){
    const v = Array.from({length:b.length + 1}, (_, i) => i);
    for(let i = 1; i <= a.length; i++){
      let prev = v[0]; v[0] = i;
      for(let j = 1; j <= b.length; j++){
        const tmp = v[j];
        v[j] = Math.min(v[j] + 1, v[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return v[b.length];
  }
  // Ressemblance (0 à 1) entre le nom d'une carte et le texte lu, tolérante aux fautes d'OCR
  function nameSim(name, text){
    const n = normTxt(name), t = normTxt(text);
    if(n.length < 2 || !t) return 0;
    if(t.includes(n)) return 1;
    let best = 0;
    for(let len = Math.max(2, n.length - 2); len <= n.length + 2; len++)
      for(let i = 0; i + len <= t.length; i++){
        const s = 1 - lev(n, t.substr(i, len)) / n.length;
        if(s > best) best = s;
      }
    return Math.max(0, best);
  }

  // Compositeur d'échange : une sélection faite à la main et gardée pour la séance, reprise à la réouverture.
  // Seules les cartes encore proposées des deux côtés reviennent ; `dropped` compte celles qui ont disparu.
  // null : rien de gardé, ou plus rien de disponible (on repart alors de la proposition de l'app).
  function restoreSelection(saved, give, get){
    if(!saved || typeof saved !== "object") return null;
    const ids = l => new Set((Array.isArray(l) ? l : []).map(c => c && c.card_id).filter(Boolean));
    const g = ids(give), r = ids(get);
    const keep = (list, set) => [...new Set(Array.isArray(list) ? list : [])].filter(id => set.has(id));
    const out = { give: keep(saved.give, g), receive: keep(saved.receive, r) };
    const before = new Set(Array.isArray(saved.give) ? saved.give : []).size + new Set(Array.isArray(saved.receive) ? saved.receive : []).size;
    out.dropped = before - out.give.length - out.receive.length;
    return out.give.length || out.receive.length ? out : null;
  }

  // Recherche dans une extension sans résultat SOUS UN FILTRE alors que des cartes correspondent hors du filtre :
  // dire où elles sont (« tu l'as déjà ») au lieu de « Aucune carte ne correspond » — en boutique, filtre « Il me
  // manque », on cherchait une carte déjà possédée et on croyait qu'elle n'existait pas (avocat). null : rien à dire.
  function messageFiltre(q, filter, n) {
    const t = String(q || "").trim(), k = Math.max(0, Math.floor(Number(n) || 0));
    if (!t || !k || !["missing", "owned", "trade"].includes(filter)) return null;
    const cartes = `${k} carte${k > 1 ? "s" : ""}`;
    if (filter === "missing") return `« ${t} » : tu ${k > 1 ? "les as" : "l'as"} déjà (${cartes}).`;
    return `« ${t} » : ${cartes} trouvée${k > 1 ? "s" : ""}, ${filter === "owned" ? `aucune cochée` : `aucune à échanger`}.`;
  }

  // Prix d'une carte quand sa version anglaise (seule cotée pour les vieilles cartes) n'a PAS PU répondre (panne,
  // réseau) : ne pas effacer un prix connu ni déclarer « pas de prix » frais pour 24 h (architecte). `ancien` :
  // l'entrée gardée ; `neuf` : celle qu'on allait écrire (sans `cm`). Rend l'entrée à garder, ou null (ne rien
  // écrire : un nouvel essai aura lieu). Ne modifie ni l'un ni l'autre.
  function prixApresPanne(ancien, neuf) {
    if (neuf && neuf.cm) return neuf;
    if (ancien && ancien.cm) {
      // prix connu gardé, avec sa date : il reste « à actualiser », un nouvel essai aura lieu
      return { ...ancien, r: neuf ? neuf.r ?? ancien.r ?? null : ancien.r ?? null, tp: (neuf && neuf.tp) || ancien.tp };
    }
    if (neuf && neuf.tp) return { ...neuf, t: 0 };   // prix américain seul : affiché, mais jamais « frais »
    return null;
  }

  // Saisie manuelle du scanner : sur téléphone le « / » est sur la 2e page du clavier — « 025 165 », « 025-165 »,
  // « 025.165 », « TG05 TG30 » valent « 025/165 » (avocat). Seulement la saisie ENTIÈRE de cette forme ; tout le
  // reste est rendu tel quel (« Pikachu », « Porygon 2 », « SWSH 050 », « 25 »). La lecture par caméra n'y passe
  // pas : deux nombres séparés d'un espace y sont souvent des PV ou des dégâts.
  function saisieNumero(q) {
    const t = String(q ?? "").trim();
    // Même préfixe de lettres des deux côtés (« TG05 TG30 ») : « me02 025 » (code d'extension + numéro) n'est pas
    // un numéro imprimé « n°/total » (relecteur)
    const m = /^([A-Za-z]{0,4})(\d{1,3})\s*[\s.,\-–]\s*([A-Za-z]{0,4})(\d{2,3})$/.exec(t);
    return m && m[1].toLowerCase() === m[3].toLowerCase() ? `${m[1]}${m[2]}/${m[3]}${m[4]}` : t;
  }

  // Fiche d'une carte : ses voisines dans la suite affichée (grille de l'extension ou de la collection),
  // sans boucler d'un bout à l'autre. Une carte absente de la suite n'a pas de voisine.
  function cardNeighbors(list, id){
    const l = Array.isArray(list) ? list : [], i = id == null ? -1 : l.indexOf(id);
    return { i, n: l.length, prev: i > 0 ? l[i - 1] : null, next: i >= 0 && i < l.length - 1 ? l[i + 1] : null };
  }
  // Geste du doigt sur la fiche. L'axe n'est décidé qu'au-delà de 10 px : un défilement vertical un peu
  // en biais reste un défilement (il faut un geste nettement plus horizontal que vertical).
  function swipeAxis(dx, dy){
    if(!(Math.hypot(dx, dy) >= 10)) return null;
    return Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
  }
  // Geste horizontal lâché : carte suivante (vers la gauche) ou précédente (vers la droite) s'il a été
  // assez loin (un quart de la largeur, 60 px au moins) ou lancé vite (0,45 px/ms sur 30 px au moins).
  // Un geste ramené en arrière avant de lâcher (sens du lancer opposé au déplacement) n'enchaîne pas.
  function swipeVerdict({ dx, ms, width, vx } = {}){
    const d = Math.abs(+dx || 0);
    if(!d) return null;
    const v = typeof vx === "number" ? vx : (+dx || 0) / Math.max(+ms || 0, 1);
    if(v && Math.sign(v) !== Math.sign(dx) && Math.abs(v) > 0.1) return null;
    const loin = d >= Math.max(60, (+width || 0) * 0.25), vite = d >= 30 && Math.abs(v) >= 0.45;
    return loin || vite ? (dx < 0 ? "next" : "prev") : null;
  }

  // Chiffres que l'OCR confond souvent (petits caractères en italique) : 8↔5↔6↔3↔0, 1↔7…
  const DIGIT_CONF = {"0":"868", "1":"7", "2":"7", "3":"8", "5":"86", "6":"85", "7":"12", "8":"3560", "9":"8"};
  function totalVariants(t){
    const s = String(t), out = new Set();
    for(let i = 0; i < s.length; i++) for(const d of DIGIT_CONF[s[i]] || "") out.add(+(s.slice(0, i) + d + s.slice(i + 1)));
    out.delete(+s);
    return out;
  }

  return {
    idSet, emptyCollection, normalize, ensureStamps, stampChanges, stampsToPersist, mergeCollections, sameContent, restoreContent,
    COND_CODES, normalizeItem, copyConds, setCopyCond, addCopy, keepCopy, removeCopy, stepQty, tradeCond,
    spareDoubles, offerAllDoubles,
    normTxt, normNum, PROMO, parseNums, lev, nameSim, DIGIT_CONF, totalVariants,
    computeOffers, startedSets, computeWants, wantsToPublish, priceKpis, matchLists, isPriority, togglePriority, importBackup, priceTotal, safeSet, parseEuros, isCacheKey, retireCard, restoreCard, undoCheckAll,
    COND_FACTOR, conditionFactor, cardValue, marketPrice,
    DEFAULT_TOLERANCE, MIN_GAP, allowedGap, tradeBalance, proposeTrade,
    TRADE_STATUSES, tradeActions, tradeSides, applyTrade, noteAccord, accordUtile, imageSure, tradeNote, tradeRecovery,
    validPseudo, EVENT_NAMES, sanitizeEvent, newDeviceId, pickThumb,
    parseExploreHash, exploreHash, mergeLangCards, pokemonName, rankByText, findIllustrators, suggestPokemon, pokemonHints, setIdsToSave, withEnglish, progressOf, messageChargement, estInjoignable, causeRecherche, wellFormed, searchFold, textMatches, cardMatches, yieldToAccount, importStamp, bestNameMatch, rankCardsByName, nameVariants, sortBySetThenNum,
    cardNeighbors, swipeAxis, swipeVerdict, ficheChangee, cartesPossedees, ficheDe, ficheProvisoire, ficheIncomplete, restoreSelection, messageFiltre, prixApresPanne, saisieNumero,
    HISTORY_DAYS, emptyHistory, normalizeHistory, importHistory, recordValue, valueChange, droppedCards, localDay, dateJour,
  };
});
