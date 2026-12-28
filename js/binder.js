/* Cardfolio — classeurs virtuels : on range ses cartes dans des pochettes, page par page,
 *  comme dans un vrai classeur, avec la valeur de chaque classeur et de chaque page.
 *
 *  - Logique pure (format, capacité, rangement, redimensionnement sans perte, valorisation, conseils,
 *    historique de la valeur, couleurs dominantes) : testée sous Node (tests/binder.test.js).
 *  - Interface : pages #classeurs et #classeur-<id> (création en 3 étapes, classeur ouvert, glisser-déposer).
 *
 *  Un classeur ne touche JAMAIS aux quantités possédées : il ne fait que ranger des identifiants de cartes.
 *  Une pochette contient l'identifiant d'une carte (possédée ou non : une carte non possédée y est une
 *  place réservée) ou null (pochette vide).
 *
 * Fonctionne dans le navigateur (window.CardfolioBinder) et sous Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioBinder = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_COLS = 12, MAX_ROWS = 12, MAX_SHEETS = 200;
  // MAX_SHEETS borne ce qu'on SAISIT. Un classeur dont le contenu l'exige (format réduit, recto seul, ajout,
  // bac…) peut dépasser : avant, les cartes au-delà de 200 feuilles quittaient le classeur sans un mot.
  const HARD_SHEETS = MAX_SHEETS * 2 * MAX_COLS * MAX_ROWS;
  // Bac « Mis de côté » : plafond large, qui protège seulement d'une sauvegarde ou d'une synchro aberrante
  const MAX_TRAY = 1000;
  const clampInt = (v, lo, hi, d) => { const n = Math.round(Number(v)); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  const cents = (p) => (typeof p === "number" && isFinite(p) && p > 0 ? Math.round(p * 100) : null);
  const eur = (c) => Math.round(c) / 100;

  /* ============ Format et capacité ============ */
  // Formats courants des classeurs du commerce (colonnes × lignes)
  const PRESETS = [
    { cols: 2, rows: 2, label: "4 pochettes" },
    { cols: 3, rows: 3, label: "9 pochettes" },
    { cols: 4, rows: 3, label: "12 pochettes" },
    { cols: 4, rows: 4, label: "16 pochettes" },
    { cols: 4, rows: 5, label: "20 pochettes" },
  ];
  function dims(b) {
    const d = b || {};
    const cols = clampInt(d.cols, 1, MAX_COLS, 3), rows = clampInt(d.rows, 1, MAX_ROWS, 3), duplex = d.duplex !== false;
    // Au-delà de 200 feuilles seulement si les pochettes du classeur l'exigent (un nombre hostile reste borné)
    // Borne d'après la dernière pochette OCCUPÉE : des pochettes vides (lien forgé) n'agrandissent rien
    const besoin = Array.isArray(d.slots) ? sheetsFor(occupied(d.slots), cols, rows, duplex) : 1;
    return { cols, rows, sheets: clampInt(d.sheets, 1, Math.max(MAX_SHEETS, besoin), 10), duplex };
  }
  const perFace = (b) => { const d = dims(b); return d.cols * d.rows; };
  const faces = (b) => { const d = dims(b); return d.sheets * (d.duplex ? 2 : 1); };
  const capacity = (b) => perFace(b) * faces(b);
  // Nombre de feuilles nécessaires pour `n` cartes (au moins 1)
  // Nombre de pochettes jusqu'à la dernière occupée (incluse)
  function occupied(slots) {
    let n = slots.length;
    while (n > 0 && slots[n - 1] == null) n--;
    return n;
  }
  function sheetsFor(n, cols, rows, duplex) {
    const per = Math.max(1, cols * rows) * (duplex === false ? 1 : 2);
    return Math.min(HARD_SHEETS, Math.max(1, Math.ceil(Math.max(0, n) / per)));
  }
  const facesFor = (n, cols, rows) => Math.max(1, Math.ceil(Math.max(0, n) / Math.max(1, cols * rows)));
  // « 4 colonnes × 5 lignes = 20 cartes par face »
  function formatLine(cols, rows) {
    const p = (n, s, pl) => `${n} ${n > 1 ? pl : s}`;
    return `${p(cols, "colonne", "colonnes")} × ${p(rows, "ligne", "lignes")} = ${p(cols * rows, "carte", "cartes")} par face`;
  }

  /* ============ Contenu ============ */
  // Liste ordonnée des cartes d'une extension selon le choix :
  //   owned    : cartes possédées uniquement
  //   complete : collection complète (cartes numérotées officielles), manquantes réservées
  //   master   : Master Set — toutes les cartes, secrètes et sous-extensions comprises
  // cards : [{ id, localId, sub? }] dans l'ordre officiel ; official : nombre de cartes officielles
  function setContent(cards, mode, isOwned, official) {
    const list = (cards || []).slice();
    const num = (c) => { const n = parseInt(c.localId, 10); return isNaN(n) ? 1e6 : n; };
    if (mode === "owned") return list.filter((c) => isOwned(c.id)).map((c) => c.id);
    if (mode === "complete") {
      const main = list.filter((c) => !c.sub);
      if (!(official > 0)) return main.map((c) => c.id);
      return main.filter((c) => /^\d+$/.test(String(c.localId).trim()) && num(c) <= official).map((c) => c.id);
    }
    return list.map((c) => c.id);
  }
  // Les trois contenus possibles d'une extension, avec leur vrai compte : la série principale (numérotée) ne passe
  // plus pour « complète » alors que des secrètes existent. Calculé sur le catalogue de l'extension.
  function contentModes(cards, isOwned, official) {
    const n = (m) => setContent(cards, m, isOwned, official).length, s = (x, w) => `${x} ${w}${x > 1 ? "s" : ""}`;
    const own = n("owned"), main = n("complete"), all = n("master"), subs = (cards || []).filter((c) => c.sub).length;
    const secret = all - main - subs;
    const plus = [secret > 0 && s(secret, "secrète"), subs > 0 && `${subs} de sous-extension`].filter(Boolean);
    return [
      { mode: "owned", label: "Mes cartes possédées", count: own, detail: own ? s(own, "carte") : "Aucune carte cochée dans cette extension", disabled: !own },
      { mode: "complete", label: "Série principale", count: main, detail: s(main, "carte") },
      { mode: "master", label: "Master Set", count: all, detail: plus.length ? `${[main, ...plus].join(" + ")} · ${s(all, "carte")}` : `${s(all, "carte")} · aucune secrète` },
    ];
  }
  // Range une liste de cartes dans des pochettes. Options :
  //   reserve (vrai par défaut) : les manquantes gardent leur place ; sinon elles sont retirées
  //   ownedFirst                : les possédées d'abord (dans l'ordre), puis les manquantes
  //   newPagePer                : chaque groupe (ex. extension, via groupOf) commence sur une nouvelle face
  function arrange(ids, opts) {
    const o = opts || {};
    const isOwned = o.isOwned || (() => true);
    let list = (ids || []).filter((id) => typeof id === "string" && id);
    if (o.reserve === false) list = list.filter(isOwned);
    if (o.ownedFirst) list = list.filter(isOwned).concat(list.filter((id) => !isOwned(id)));
    if (!o.newPagePer || !o.groupOf || !o.per) return list;
    const out = [];
    let last;
    for (const id of list) {
      const g = o.groupOf(id);
      if (out.length && g !== last && out.length % o.per) while (out.length % o.per) out.push(null);
      out.push(id); last = g;
    }
    return out;
  }
  let seq = 0;
  // Photos d'un classeur (couverture, fond, pages) : clés `pk.binderImg.<id>.<partie>`, sur l'appareil seulement.
  // Rend les clés de ce classeur parmi `keys` — pour les copier (Dupliquer) ou toutes les retirer (Supprimer ;
  // avant, les photos de pages restaient). Préfixe exact : « b1 » ne prend pas les photos de « b10 ».
  function imageKeys(keys, id) {
    const pre = "pk.binderImg." + id + ".";
    return (keys || []).filter(k => typeof k === "string" && k.startsWith(pre) && k.length > pre.length);
  }
  /* Photos de classeur dans la sauvegarde exportée (avant : jamais — un changement de téléphone les perdait, elles
   * ne sont pas synchronisées). Seulement des images encodées (jamais une adresse distante), des parties connues,
   * des classeurs existants. */
  const IMG_PART = /^(cover|bg|p\d{1,4})$/;
  const IMG_URL = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, IMG_MAX = 1500000;
  // Photo encore utilisée par le classeur : fond et page seulement s'il dit « img » (une photo remplacée par une
  // couleur reste sur l'appareil mais ne part pas dans un fichier qu'on peut transmettre — relecteur)
  const photoUtile = (b, part) => part === "cover" || (part === "bg" ? b.bg === "img" : !!b.pageBg && b.pageBg[part.slice(1)] === "img");
  /* « Retirer l'image » suit la portée choisie dans la fenêtre (avant : couverture, fond ET page à la fois — une photo
   * de page retirée effaçait aussi la couverture, sans retour possible, les photos n'étant pas synchronisées).
   * Rend la partie à effacer de l'appareil et le classeur mis à jour, sans toucher à celui reçu. */
  function removeImage(b, scope, face) {
    const out = { ...b, pageBg: { ...(b.pageBg || {}) } };
    if (scope === "cover") return { binder: out, part: "cover" };
    if (scope === "inside") { if (out.bg === "img") out.bg = null; return { binder: out, part: "bg" }; }
    const f = Number.isInteger(face) && face >= 0 ? face : 0;
    if (out.pageBg[f] === "img") delete out.pageBg[f];
    return { binder: out, part: "p" + f };
  }
  /* Photos de fond et de page qu'une couleur MASQUERAIT (la marque « img » remplacée) : elles restent sur l'appareil
   * mais ne s'affichent plus, aucun geste ne les rappelle, et elles sortent des sauvegardes (`photoUtile`). D'après
   * l'état du classeur (synchronisé : la photo peut être sur l'autre appareil). Portée « inside » (tout le classeur,
   * ou une palette) : le fond et toutes les pages ; « page » : la page `face`. */
  function photosMasquees(b, scope, face) {
    const pb = b && isPlain(b.pageBg) ? b.pageBg : {};
    if (scope === "page") return { fond: false, pages: pb[face] === "img" ? [face] : [] };
    if (scope !== "inside") return { fond: false, pages: [] };
    return { fond: !!b && b.bg === "img", pages: Object.keys(pb).filter(k => pb[k] === "img" && /^\d+$/.test(k)).map(Number).sort((x, y) => x - y) };
  }
  // Ces photos, dites en français (vide : rien n'est masqué)
  function photosMasqueesTexte(m) {
    const n = m && m.pages ? m.pages.length : 0, parts = [];
    if (m && m.fond) parts.push("la photo de fond");
    if (n === 1) parts.push(`la photo de la page ${m.pages[0] + 1}`);
    else if (n > 1) parts.push(`les photos de ${n} pages`);
    return parts.join(" et ");
  }
  const isPlain = o => !!o && typeof o === "object" && !Array.isArray(o);
  /* Question avant de supprimer un classeur : ses photos (sur l'appareil, non synchronisées) partent avec lui. Avant,
   * elle disait seulement « Tes cartes restent dans ta collection » et les photos étaient détruites sans le dire.
   * Ne compte que les photos affichées (celles qu'une sauvegarde exportée garderait) ; `lire(cle)` lit le stockage. */
  function questionSuppression(b, keys, lire) {
    const base = `Supprimer le classeur « ${b && b.name} » ? Tes cartes restent dans ta collection.`;
    const n = b && b.id ? Object.keys(exportPhotos({ [b.id]: b }, keys, lire)[b.id] || {}).length : 0;
    if (!n) return base;
    return `${base}\n\n${n > 1 ? `Ses ${n} photos seront effacées` : "Sa photo sera effacée"} de cet appareil. Pour ${n > 1 ? "les" : "la"} garder : Annuler, puis exporte d'abord ta sauvegarde.`;
  }
  const ownKey = (o, k) => !!o && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k);
  // Valeur lue telle quelle (l'app écrit l'image brute ; une valeur JSON entre guillemets est aussi comprise)
  function imgValue(v) {
    if (typeof v !== "string") return null;
    if (v[0] === '"') { try { v = JSON.parse(v); } catch (e) { return null; } }
    // Plafond : l'app réduit ses photos à 700 px (~200 Ko) ; un fichier fabriqué ne remplit pas le stockage (relecteur)
    return typeof v === "string" && v.length <= IMG_MAX && IMG_URL.test(v) ? v : null;
  }
  // { idClasseur: { cover|bg|p<n>: dataURL } } pour les classeurs de `binders` ; `keys` : clés du stockage,
  // `lire(clé)` : sa valeur
  function exportPhotos(binders, keys, lire) {
    const out = {};
    for (const id of Object.keys(binders || {})) {
      const pre = "pk.binderImg." + id + ".", b = normalize(binders[id]);
      if (!b) continue;
      for (const k of imageKeys(keys, id)) {
        const part = k.slice(pre.length);
        if (!IMG_PART.test(part) || !photoUtile(b, part)) continue;
        const v = imgValue(lire(k));
        if (v) (out[id] = out[id] || {})[part] = v;
      }
    }
    return out;
  }
  // Photos d'une sauvegarde à écrire sur l'appareil : [{ id, part, url }]. Jamais d'écrasement d'une photo locale
  // (`aDeja(id, part)`), jamais un choix défait : la couverture seulement si la couleur du classeur est encore celle
  // du fichier (une couverture retirée au profit d'une couleur ne revient pas), le fond et une page seulement si le
  // classeur dit encore « img ». `fichier` : les classeurs du fichier ; `apres` : ceux de l'appareil après l'import.
  function photosARecuperer(photos, fichier, apres, aDeja) {
    const out = [];
    if (!photos || typeof photos !== "object" || Array.isArray(photos)) return out;
    for (const id of Object.keys(photos)) {
      const b = ownKey(apres, id) ? normalize(apres[id]) : null;
      const ph = photos[id];
      if (!b || !ph || typeof ph !== "object") continue;
      const f = ownKey(fichier, id) ? normalize(fichier[id]) : null;
      for (const part of Object.keys(ph)) {
        const url = IMG_PART.test(part) ? imgValue(ph[part]) : null;
        if (!url || (aDeja && aDeja(id, part))) continue;
        if (part === "cover" ? !f || f.color !== b.color : !photoUtile(b, part)) continue;
        out.push({ id, part, url });
      }
    }
    return out;
  }
  // Coupe un texte à n unités sans laisser une moitié d'emoji (paire de substitution) : un caractère isolé est
  // refusé par PostgreSQL (jsonb), et toute la collection ne partirait plus (relecteur et testeur).
  function cutText(s, n) {
    const t = String(s ?? "").slice(0, n);
    return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t;
  }
  function newId(now, rand) {
    const r = typeof rand === "function" ? rand : Math.random;
    return (now || Date.now()).toString(36) + (seq++).toString(36) + Math.floor(r() * 1e6).toString(36);
  }
  // Crée un classeur. content : liste ordonnée (identifiants ou null). autoFit : nombre de feuilles
  // ajusté au contenu ; sinon le nombre de feuilles choisi, agrandi si le contenu ne tient pas.
  function create(opts) {
    const o = opts || {};
    const d = dims(o);
    const content = (o.content || []).slice();
    while (content.length && content[content.length - 1] == null) content.pop();
    const need = sheetsFor(content.length, d.cols, d.rows, d.duplex);
    const sheets = o.autoFit ? need : Math.max(d.sheets, need);
    const b = { id: o.id || newId(o.now), name: cutText(o.name || "Mon classeur", 60), cols: d.cols, rows: d.rows,
      sheets, duplex: d.duplex, autoFit: !!o.autoFit, color: o.color || "#ae321f", bg: o.bg || null, pattern: o.pattern || null,
      cover: o.cover || null, pageBg: {}, source: o.source || { kind: "empty" }, invested: null,
      created: o.now || Date.now(), updated: o.now || Date.now(), slots: content, tray: [] };
    b.slots = fit(content, capacity(b));   // slots posés d'abord : la capacité suit le contenu, même au-delà de 200 feuilles
    return b;
  }
  // Tableau de `cap` pochettes rempli dans l'ordre (le surplus n'est jamais perdu : l'appelant agrandit d'abord)
  function fit(list, cap) {
    const out = new Array(cap).fill(null);
    for (let i = 0; i < Math.min(cap, list.length); i++) out[i] = list[i] == null ? null : list[i];
    return out;
  }
  // Couleur sûre à placer dans un attribut style : #rrggbb, dégradé simple ou "img" (image locale)
  const SAFE_COLOR = /^(#[0-9a-f]{3,8}|linear-gradient\(\d{1,3}deg(,#[0-9a-f]{3,8}){2,4}\)|img)$/i;
  const safeColor = (v) => (typeof v === "string" && SAFE_COLOR.test(v.replace(/\s+/g, "")) ? v.replace(/\s+/g, "") : null);
  // Identifiant utilisable comme clé d'objet : lettres, chiffres, - et _, sans nom réservé (« __proto__ »…)
  const RESERVED = new Set(["__proto__", "constructor", "prototype"]);
  const safeId = (id) => typeof id === "string" && /^[\w-]{1,40}$/.test(id) && !RESERVED.has(id);
  // Répare un classeur lu depuis le stockage (données d'un autre appareil, ancienne version…)
  function normalize(b) {
    if (!b || typeof b !== "object" || !safeId(b.id)) return null;
    const d = dims(b);
    const pageBg = {};
    if (b.pageBg && typeof b.pageBg === "object") for (const k of Object.keys(b.pageBg)) { const c = safeColor(b.pageBg[k]); if (c && /^\d+$/.test(k)) pageBg[k] = c; }
    const out = { ...b, ...d, name: cutText(b.name || "Mon classeur", 60), pageBg,
      color: safeColor(b.color) || "#ae321f", bg: safeColor(b.bg), pattern: PATTERNS.includes(b.pattern) ? b.pattern : null,
      cover: typeof b.cover === "string" && b.cover ? b.cover : null,
      invested: typeof b.invested === "number" && isFinite(b.invested) && b.invested > 0 ? b.invested : null,
      created: typeof b.created === "number" ? b.created : 0, updated: typeof b.updated === "number" ? b.updated : 0,
      slots: Array.isArray(b.slots) ? b.slots.map((s) => (typeof s === "string" && s ? s : null)) : [],
      tray: Array.isArray(b.tray) ? b.tray.filter((s) => typeof s === "string" && s).slice(0, MAX_TRAY) : [] };
    const cap = capacity(out);
    // Pochettes en trop (format réduit sur un autre appareil) : on ajoute des feuilles plutôt que de perdre des cartes
    let last = out.slots.length - 1;
    while (last >= 0 && out.slots[last] == null) last--;
    if (last + 1 > cap) out.sheets = sheetsFor(last + 1, out.cols, out.rows, out.duplex);
    out.slots = fit(out.slots.slice(0, last + 1), capacity(out));
    return out;
  }

  /* ============ Pages ============ */
  // Pochettes d'une face (index de face à partir de 0)
  function page(b, i) { const n = perFace(b); return b.slots.slice(i * n, (i + 1) * n); }
  // Double page affichée : sur ordinateur, faces (0,1), (2,3)… ; sur mobile une seule face
  function spreadOf(i, two) { return two ? [i - (i % 2), i - (i % 2) + 1] : [i]; }
  // Déplace une face entière (réorganiser ses pages)
  function movePage(b, from, to) {
    const n = perFace(b), f = faces(b);
    if (from === to || from < 0 || to < 0 || from >= f || to >= f) return b.slots.slice();
    return [].concat(...pageOrder(f, from, to).map(i => b.slots.slice(i * n, (i + 1) * n)));
  }
  // Ordre des faces après le déplacement de `from` en `to` : la nouvelle face i est l'ancienne `ordre[i]`.
  // Un seul calcul pour les cartes, les couleurs de page et les photos de page (qui suivent leur page)
  function pageOrder(f, from, to) {
    const o = Array.from({ length: Math.max(0, f | 0) }, (_, i) => i);
    if (from === to || !(from >= 0 && to >= 0 && from < o.length && to < o.length)) return o;
    const [x] = o.splice(from, 1);
    o.splice(to, 0, x);
    return o;
  }
  // Couleurs de page après le déplacement : permutées sur les faces existantes ; celles des faces au-delà (après
  // moins de feuilles, recto seul) gardées telles quelles — avant, elles étaient effacées (architecte)
  function movePageBg(pageBg, f, from, to) {
    const src = pageBg && typeof pageBg === "object" ? pageBg : {}, out = {};
    for (const k of Object.keys(src)) if (!(/^\d+$/.test(k) && +k < f)) out[k] = src[k];
    pageOrder(f, from, to).forEach((old, i) => { if (src[old] != null) out[i] = src[old]; });
    return out;
  }
  /* Photos de page (sur l'appareil, non synchronisées) : elles suivent leur page. Avant, elles restaient au vieux
   * numéro — une autre page les affichait, et un retrait ou une nouvelle photo à ce numéro les détruisait.
   * `st` : { get(k), set(k, v) → vrai si écrit, remove(k) }. Toutes les photos concernées sont lues, leurs clés
   * libérées, puis réécrites (jamais deux copies : pas de dépassement de quota de notre fait) ; une écriture qui
   * échoue → tout est remis comme avant et la fonction rend faux (rien ne doit alors être déplacé). */
  function movePhotos(st, id, f, from, to) {
    const key = k => `pk.binderImg.${id}.p${k}`;
    const moves = pageOrder(f, from, to).map((old, i) => [old, i]).filter(([old, i]) => old !== i);
    if (!moves.length) return true;
    const vals = new Map(moves.map(([old]) => [old, st.get(key(old))]));
    moves.forEach(([, i]) => st.remove(key(i)));
    for (const [old, i] of moves) {
      const v = vals.get(old);
      if (v != null && !st.set(key(i), v)) {
        moves.forEach(([, j]) => st.remove(key(j)));
        vals.forEach((w, o) => { if (w != null) st.set(key(o), w); });
        return false;
      }
    }
    return true;
  }

  /* ============ Glisser-déposer ============ */
  // Déplace la pochette `from` sur `to` : les deux cartes s'échangent (une pochette vide accueille simplement).
  function swap(slots, from, to) {
    const s = slots.slice();
    if (from === to || from < 0 || to < 0 || from >= s.length || to >= s.length) return s;
    const t = s[to]; s[to] = s[from]; s[from] = t;
    return s;
  }
  // Déplace plusieurs pochettes (dans leur ordre) à partir de `to`. Les cartes déplacées quittent leur place ;
  // celles qui occupaient les places d'arrivée vont dans les places libérées, dans l'ordre. Rien n'est perdu.
  function moveMany(slots, from, to) {
    const s = slots.slice();
    const src = [...new Set(from)].filter((i) => i >= 0 && i < s.length).sort((a, b) => a - b);
    if (!src.length) return s;
    const moving = src.map((i) => s[i]);
    const dest = [];
    for (let i = Math.max(0, to); dest.length < moving.length && i < s.length; i++) dest.push(i);
    if (dest.length < moving.length) return s;   // pas la place à partir d'ici : on ne touche à rien
    const freed = src.filter((i) => !dest.includes(i));
    const displaced = dest.filter((i) => !src.includes(i)).map((i) => s[i]);
    src.forEach((i) => { s[i] = null; });
    dest.forEach((i, k) => { s[i] = moving[k]; });
    freed.forEach((i, k) => { s[i] = k < displaced.length ? displaced[k] : null; });
    return s;
  }
  /* ============ Bac « Mis de côté » ============ */
  // Pour déplacer une carte loin (autre page) : on la pose de côté, on tourne les pages, on la replace.
  // Le bac fait partie du classeur (sauvegardé avec lui) : une carte mise de côté n'est jamais perdue.
  // Met de côté les pochettes `idx` (dans leur ordre) : elles deviennent vides, les cartes vont au bac.
  // Bac plein (MAX_TRAY) : les cartes en trop restent dans leur pochette.
  function toTray(b, idx) {
    const slots = b.slots.slice(), tray = (b.tray || []).slice();
    for (const i of [...new Set(idx)].filter((i) => i >= 0 && i < slots.length).sort((x, y) => x - y)) {
      if (slots[i] && tray.length < MAX_TRAY) { tray.push(slots[i]); slots[i] = null; }
    }
    return { ...b, slots, tray };
  }
  // Replace la carte n° `t` du bac dans la pochette `slot`. Si la pochette est occupée, sa carte prend
  // la place libérée dans le bac (on échange) : rien n'est perdu.
  function fromTray(b, t, slot) {
    const slots = b.slots.slice(), tray = (b.tray || []).slice();
    if (t < 0 || t >= tray.length || slot < 0 || slot >= slots.length) return { ...b, slots, tray };
    const card = tray[t];
    if (slots[slot]) tray[t] = slots[slot]; else tray.splice(t, 1);
    slots[slot] = card;
    return { ...b, slots, tray };
  }
  // Remet tout le bac dans les premières pochettes vides (ajoute des feuilles si besoin)
  function emptyTray(b) {
    const tray = (b.tray || []).slice();
    if (!tray.length) return { ...b, tray: [] };
    const slots = b.slots.slice();
    for (let i = 0; i < slots.length && tray.length; i++) if (!slots[i]) slots[i] = tray.shift();
    const d = dims(b);
    const list = slots.concat(tray);
    const sheets = Math.max(d.sheets, sheetsFor(list.length, d.cols, d.rows, d.duplex));
    return { ...b, sheets, slots: fit(list, perFace(b) * sheets * (d.duplex ? 2 : 1)), tray: [] };
  }
  // Toutes les cartes du classeur : pochettes puis bac (pour la valeur et la progression)
  const allCards = (b) => b.slots.concat(b.tray || []);

  // Lien « cartes possédées → classeurs » : parmi les cartes possédées (liste ou objet { id: true }), celles
  // rangées dans au moins un classeur (pochette ou bac « mis de côté ») et celles qui restent à ranger.
  // Une carte rangée dans deux classeurs compte une fois ; une carte d'un classeur qui n'est pas possédée
  // (emplacement prévu) ne compte pas. L'ordre des cartes possédées est conservé.
  function shelving(owned, list) {
    const ids = [...new Set(Array.isArray(owned) ? owned : Object.keys(owned || {}))];
    const placed = new Set();
    for (const b of list || []) for (const id of b ? allCards(b) : []) if (id) placed.add(id);
    const shelved = [], loose = [];
    for (const id of ids) (placed.has(id) ? shelved : loose).push(id);
    return { shelved, loose };
  }
  // Les mêmes, en nombres : { owned, shelved, loose }
  function shelved(owned, list) {
    const r = shelving(owned, list);
    return { owned: r.shelved.length + r.loose.length, shelved: r.shelved.length, loose: r.loose.length };
  }

  // Ajoute des cartes à la suite du contenu (après la dernière pochette occupée), en ajoutant des feuilles
  // si besoin. Renvoie un aperçu : { slots, sheets, addedSheets, at, need }
  function append(b, ids, opts) {
    const o = opts || {};
    let last = b.slots.length - 1;
    while (last >= 0 && b.slots[last] == null) last--;
    const n = perFace(b);
    let at = last + 1;
    if (o.newPage && at % n) at += n - (at % n);
    const content = b.slots.slice(0, at);
    while (content.length < at) content.push(null);
    const list = content.concat(ids);
    const d = dims(b);
    const sheets = Math.max(d.sheets, sheetsFor(list.length, d.cols, d.rows, d.duplex));
    const cap = n * sheets * (d.duplex ? 2 : 1);
    return { slots: fit(list, cap), sheets, addedSheets: sheets - d.sheets, at, need: ids.length,
      faces: facesFor(ids.length, d.cols, d.rows) };
  }
  // Retire des pochettes vides en fin de classeur si « adapter le nombre de pages » est activé
  function shrinkToFit(b) {
    if (!b.autoFit) return b;
    let last = b.slots.length - 1;
    while (last >= 0 && b.slots[last] == null) last--;
    const sheets = sheetsFor(last + 1, b.cols, b.rows, b.duplex);
    return { ...b, sheets, slots: fit(b.slots, perFace(b) * sheets * (b.duplex ? 2 : 1)) };
  }

  /* ============ Redimensionnement sans perte ============ */
  // mode "keep"   : même ordre, pochettes vides comprises (la position change avec le format)
  //      "reorg"  : on resserre — les pochettes vides disparaissent, les cartes se suivent
  // Les feuilles nécessaires sont ajoutées automatiquement : aucune carte n'est jamais perdue.
  function resize(b, cols, rows, mode) {
    const c = clampInt(cols, 1, MAX_COLS, b.cols), r = clampInt(rows, 1, MAX_ROWS, b.rows);
    let list = b.slots.slice();
    if (mode === "reorg") list = list.filter((x) => x != null);
    else { while (list.length && list[list.length - 1] == null) list.pop(); }
    const need = sheetsFor(list.length, c, r, b.duplex);
    const sheets = b.autoFit ? need : Math.max(b.sheets, need);
    const out = { ...b, cols: c, rows: r, sheets };
    out.sheets = dims(out).sheets;
    out.slots = fit(list, capacity(out));
    return { binder: out, addedSheets: Math.max(0, out.sheets - b.sheets) };
  }
  // « Annuler » un déplacement « Vers un autre classeur » : retire du classeur cible les cartes que ce geste y avait
  // posées (pochettes at…at+n-1, seulement si elles y sont encore — une synchro a pu changer le reste), puis revient
  // à son nombre de feuilles d'avant sans jamais perdre une carte (setSheets). Avant, seul le classeur de départ était
  // rétabli : les cartes se retrouvaient dans les deux (avocat).
  function undoAppend(b, at, ids, sheetsBefore) {
    const slots = b.slots.slice();
    (ids || []).forEach((id, i) => { if (slots[at + i] === id) slots[at + i] = null; });
    return setSheets({ ...b, slots }, sheetsBefore || b.sheets);
  }
  // Classeur sans aucune carte (pochettes et bac) : un « Nouveau classeur » créé par un geste annulé peut disparaître
  function isEmpty(b) { return !b.slots.some(Boolean) && !(b.tray || []).length; }
  // Change le nombre de feuilles sans jamais retirer une feuille qui contient une carte
  function setSheets(b, sheets) {
    let last = b.slots.length - 1;
    while (last >= 0 && b.slots[last] == null) last--;
    const min = sheetsFor(last + 1, b.cols, b.rows, b.duplex);
    const s = Math.max(min, clampInt(sheets, 1, Math.max(MAX_SHEETS, b.sheets), b.sheets));
    const out = { ...b, sheets: s };
    out.sheets = dims(out).sheets;
    out.slots = fit(b.slots, capacity(out));
    return out;
  }
  // Recto-verso activé/désactivé : même contenu, nombre de feuilles recalculé si besoin
  function setDuplex(b, duplex) {
    const out = { ...b, duplex: !!duplex };
    let last = b.slots.length - 1;
    while (last >= 0 && b.slots[last] == null) last--;
    out.sheets = Math.max(out.autoFit ? 1 : b.sheets, sheetsFor(last + 1, b.cols, b.rows, !!duplex));
    if (out.autoFit) out.sheets = sheetsFor(last + 1, b.cols, b.rows, !!duplex);
    out.sheets = dims(out).sheets;
    out.slots = fit(b.slots, capacity(out));
    return out;
  }

  /* ============ Valorisation ============ */
  // ctx = {
  //   price(id)  → prix unitaire de référence (€) ou null si inconnu — JAMAIS 0 par défaut
  //   qty(id)    → nombre d'exemplaires possédés (0 si non possédée)
  //   conds(id)  → états des exemplaires ["NM", "EX", …] (facultatif)
  //   factor(c)  → décote selon l'état (facultatif)
  //   rarity(id) → rareté (facultatif)
  // }
  // Un même exemplaire physique n'est compté qu'une fois : si une carte occupe plus de pochettes qu'on
  // n'en possède d'exemplaires, les pochettes en trop sont des places réservées (manquantes).
  function slotStates(slots, ctx) {
    const used = {};
    return slots.map((id) => {
      if (id == null) return null;
      const k = used[id] || 0;
      const own = k < (ctx.qty(id) || 0);
      if (own) used[id] = k + 1;
      return { id, own, copy: own ? k : -1 };
    });
  }
  function copyValue(id, copy, ctx) {
    const p = ctx.price(id);
    if (typeof p !== "number" || !isFinite(p) || p <= 0) return null;
    const c = ctx.conds ? (ctx.conds(id) || [])[copy] : "";
    const f = ctx.factor ? ctx.factor(c || "") : 1;
    return Math.round(p * f * 100);
  }
  // Statistiques d'une liste de pochettes (classeur entier ou une page). Montants en euros.
  function stats(slots, ctx, statesIn) {
    const st = statesIn || slotStates(slots, ctx);
    let owned = 0, missing = 0, value = 0, budget = 0, unknownOwned = 0, unknownMissing = 0, priced = 0;
    for (const s of st) {
      if (!s) continue;
      if (s.own) {
        owned++;
        const v = copyValue(s.id, s.copy, ctx);
        if (v == null) unknownOwned++; else { value += v; priced++; }
      } else {
        missing++;
        const p = cents(ctx.price(s.id));
        if (p == null) unknownMissing++; else budget += p;
      }
    }
    const total = owned + missing;
    return { owned, missing, total, value: eur(value), priced, unknownOwned, budget: eur(budget), unknownMissing,
      completeValue: eur(value + budget), progress: total ? owned / total : 0 };
  }
  // Valorisation détaillée d'un classeur
  function valuation(b, ctx) {
    // Les cartes mises de côté comptent dans la valeur ; les pages ne regardent que les pochettes
    const cards = allCards(b);
    const stAll = slotStates(cards, ctx);
    const base = stats(cards, ctx, stAll);
    const st = stAll.slice(0, b.slots.length);
    const n = perFace(b), f = faces(b);
    let top = null, topPage = null;
    const rarity = {};
    for (const s of stAll) {
      if (!s || !s.own) continue;
      const v = copyValue(s.id, s.copy, ctx);
      if (v != null && (!top || v > top.cents)) top = { id: s.id, cents: v };
      const r = (ctx.rarity && ctx.rarity(s.id)) || "Rareté inconnue";
      const e = rarity[r] || (rarity[r] = { rarity: r, count: 0, value: 0, unknown: 0 });
      e.count++;
      if (v == null) e.unknown++; else e.value += v;
    }
    for (let i = 0; i < f; i++) {
      const ps = stats(st.slice(i * n, (i + 1) * n).map((x) => (x ? x.id : null)), ctx, st.slice(i * n, (i + 1) * n));
      if (ps.owned && (!topPage || ps.value > topPage.value)) topPage = { page: i, value: ps.value, owned: ps.owned };
    }
    // Doubles : exemplaires possédés au-delà de ceux rangés dans ce classeur, pour les cartes qu'il contient
    const ranged = {};
    for (const s of stAll) if (s && s.own) ranged[s.id] = (ranged[s.id] || 0) + 1;
    let dupValue = 0, dupCount = 0, dupUnknown = 0;
    for (const id of Object.keys(ranged)) {
      const q = ctx.qty(id) || 0;
      for (let k = ranged[id]; k < q; k++) {
        dupCount++;
        const v = copyValue(id, k, ctx);
        if (v == null) dupUnknown++; else dupValue += v;
      }
    }
    const byRarity = Object.values(rarity).map((e) => ({ ...e, value: eur(e.value) })).sort((a, b) => b.value - a.value || b.count - a.count);
    return { ...base, top: top ? { id: top.id, value: eur(top.cents) } : null, topPage,
      average: base.priced ? Math.round(base.value * 100 / base.priced) / 100 : null,
      byRarity, doubles: { count: dupCount, value: eur(dupValue), unknown: dupUnknown } };
  }
  // Plus-value théorique à partir du montant investi saisi par l'utilisateur (null si non renseigné)
  function performance(value, invested) {
    if (typeof invested !== "number" || !isFinite(invested) || invested <= 0) return null;
    const gain = Math.round((value - invested) * 100) / 100;
    return { gain, pct: Math.round(gain / invested * 1000) / 10 };
  }

  /* ============ Historique de la valeur d'un classeur ============ */
  // hist = { days: [{ d, v, mk, ch }], snap: { d, cards: { id: [cents|null, n] } }, prev: même forme }
  //   v  : valeur du jour (€)   mk : variation due au marché depuis le relevé précédent (€)
  //   ch : variation due aux cartes ajoutées ou retirées (€)
  // cards : { id: [prix unitaire | null, nombre d'exemplaires possédés rangés] }
  function record(hist, day, cards, maxDays) {
    const h = hist && typeof hist === "object" ? hist : {};
    let days = Array.isArray(h.days) ? h.days.filter((x) => x && typeof x.d === "string") : [];
    let prev = h.prev || null, snap = h.snap || null;
    if (snap && snap.d !== day) { if (snap.d < day) prev = snap; snap = null; }
    // Clés propres seulement (historique venu d'un fichier : « constructor » rendait une fonction héritée)
    const carte = (s, id) => (s && isPlain(s.cards) && Object.prototype.hasOwnProperty.call(s.cards, id) && Array.isArray(s.cards[id]) ? s.cards[id] : null);
    const known = (id) => { for (const s of [snap, prev]) { const e = carte(s, id); if (e && e[0] != null) return e[0]; } return null; };
    const next = {};
    let v = 0;
    for (const id of Object.keys(cards || {})) {
      const [p, q] = cards[id] || [];
      const n = Math.max(0, Math.floor(q || 0));
      if (!n) continue;
      const c = cents(p) != null ? cents(p) : known(id);
      next[id] = [c, n];
      if (c != null) v += c * n;
    }
    let mk = 0, ch = 0;
    if (prev) {
      for (const id of new Set(Object.keys(isPlain(prev.cards) ? prev.cards : {}).concat(Object.keys(next)))) {
        const [c0, q0] = carte(prev, id) || [null, 0];
        const [c1, q1] = Object.prototype.hasOwnProperty.call(next, id) ? next[id] : [null, 0];
        const common = Math.min(q0, q1);
        if (common && c0 != null && c1 != null) mk += (c1 - c0) * common;
        if (q1 > q0 && c1 != null) ch += c1 * (q1 - q0);
        if (q0 > q1 && (c0 ?? c1) != null) ch -= (c0 ?? c1) * (q0 - q1);
      }
    }
    snap = { d: day, cards: next };
    days = days.filter((x) => x.d !== day).concat({ d: day, v: eur(v), mk: eur(mk), ch: eur(ch) })
      .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).slice(-(maxDays || 400));
    return { days, snap, prev };
  }
  /* Historique de valeur des classeurs dans la sauvegarde exportée (avant : absent — changer de téléphone faisait
   * repartir les courbes 7 j / 30 j / 1 an de zéro). Export : les classeurs existants seulement. Import (fichier non
   * fiable, comme `CardfolioCore.importHistory`, #189) : classeurs présents sur l'appareil seulement ; jours de
   * l'appareil jamais écrasés, jours du fichier antérieurs à aujourd'hui ; point de comparaison (`prev`) repris
   * seulement s'il manque ; clés héritées (« constructor », « __proto__ ») écartées. Rend { hists, classeurs, jours }. */
  const JOUR_H = /^\d{4}-\d{2}-\d{2}$/, ID_CARTE_H = /^[A-Za-z0-9][\w.!?%-]{0,63}$/;
  // Une vraie date (« 0000-99-99 » passait la forme et donnait « Invalid Date » sur le graphique — relecteur)
  const jourReel = d => typeof d === "string" && JOUR_H.test(d) && !isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
  const propre = (o, k) => isPlain(o) && Object.prototype.hasOwnProperty.call(o, k) && !(k in Object.prototype);
  function releveHist(s) {
    if (!isPlain(s) || !jourReel(s.d) || !isPlain(s.cards)) return null;
    const cards = {};
    for (const id of Object.keys(s.cards)) {
      const e = s.cards[id];
      if (!ID_CARTE_H.test(id) || id in Object.prototype || !Array.isArray(e)) continue;
      const c = e[0] == null ? null : typeof e[0] === "number" && isFinite(e[0]) && e[0] >= 0 && e[0] < 1e11 ? Math.round(e[0]) : undefined;
      const q = Math.floor(Number(e[1]));
      if (c === undefined || !(q > 0) || q > 1e6) continue;
      cards[id] = [c, q];
    }
    return Object.keys(cards).length ? { d: s.d, cards } : null;
  }
  function exportHistory(hists, binders) {
    const out = {};
    for (const id of Object.keys(isPlain(hists) ? hists : {})) if (propre(binders, id) && isPlain(hists[id])) out[id] = hists[id];
    return out;
  }
  function importHistory(local, fichier, today, binders) {
    const hists = { ...(isPlain(local) ? local : {}) };
    let classeurs = 0, jours = 0;
    if (!isPlain(fichier)) return { hists, classeurs, jours };
    const borne = v => (typeof v === "number" && isFinite(v) && Math.abs(v) < 1e9 ? Math.round(v * 100) / 100 : 0);
    for (const id of Object.keys(fichier)) {
      if (!propre(binders, id) || !isPlain(fichier[id])) continue;
      const f = fichier[id], l = propre(hists, id) && isPlain(hists[id]) ? hists[id] : {};
      const ldays = Array.isArray(l.days) ? l.days.filter(x => x && typeof x.d === "string") : [];
      const vus = new Set(ldays.map(x => x.d)), neufs = [];
      for (const x of Array.isArray(f.days) ? f.days : []) {
        if (!isPlain(x) || !jourReel(x.d) || (today && x.d >= today) || vus.has(x.d)) continue;
        if (typeof x.v !== "number" || !isFinite(x.v) || x.v < 0 || x.v >= 1e9) continue;
        vus.add(x.d);
        neufs.push({ d: x.d, v: borne(x.v), mk: borne(x.mk), ch: borne(x.ch) });
      }
      let prev = isPlain(l.prev) ? l.prev : null;
      if (!prev) {
        prev = [releveHist(f.snap), releveHist(f.prev)].filter(x => x && (!today || x.d < today) && (!isPlain(l.snap) || typeof l.snap.d !== "string" || x.d < l.snap.d))
          .sort((a, b) => (a.d < b.d ? 1 : -1))[0] || null;
      }
      if (!neufs.length && prev === (isPlain(l.prev) ? l.prev : null)) continue;
      const days = ldays.concat(neufs).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).slice(-400);
      const gardes = new Set(days.map(x => x.d));
      hists[id] = { ...l, days, prev, snap: isPlain(l.snap) ? l.snap : null };
      classeurs++;
      jours += neufs.filter(x => gardes.has(x.d)).length;
    }
    return { hists, classeurs, jours };
  }
  // Évolution sur `n` jours : { delta, market, cards, from } ou null si l'historique ne remonte pas assez
  function evolution(hist, today, n) {
    const days = (hist && hist.days) || [];
    if (days.length < 2) return null;
    const lim = shiftDay(today, -n);
    let base = null;
    for (const x of days) if (x.d <= lim) base = x;
    if (!base) base = days[0];
    if (base.d >= today) return null;
    const last = days[days.length - 1];
    let market = 0, cards = 0;
    for (const x of days) if (x.d > base.d && x.d <= last.d) { market += x.mk || 0; cards += x.ch || 0; }
    return { from: base.d, full: base.d <= lim, delta: eur(Math.round((last.v - base.v) * 100)),
      market: eur(Math.round(market * 100)), cards: eur(Math.round(cards * 100)) };
  }
  function shiftDay(day, n) {
    const [y, m, d] = String(day).split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + n));
    return t.toISOString().slice(0, 10);
  }

  /* ============ Conseils contextuels (sans IA : de simples règles) ============ */
  // Renvoie une liste de { kind, text, page? } — les plus utiles d'abord, au plus `max`.
  function hints(b, ctx, opts) {
    const o = opts || {};
    const out = [];
    const st = slotStates(b.slots, ctx);
    const all = stats(b.slots, ctx, st);
    const n = perFace(b), f = faces(b);
    const empty = b.slots.filter((x) => x == null).length;
    if (all.total && empty === 0) out.push({ kind: "full", text: "Ce classeur est plein. Souhaites-tu en créer un deuxième ?" });
    // Pages presque complètes
    let best = null;
    for (let i = 0; i < f; i++) {
      const sub = st.slice(i * n, (i + 1) * n);
      const own = sub.filter((x) => x && x.own).length, miss = sub.filter((x) => x && !x.own).length;
      if (miss > 0 && miss <= 3 && own > 0 && (!best || miss < best.miss)) best = { page: i, miss };
    }
    if (best) out.push({ kind: "page", page: best.page,
      text: best.miss === 1 ? `Il te manque une seule carte pour terminer la page ${best.page + 1}.`
        : `Il te manque seulement ${best.miss} cartes pour terminer la page ${best.page + 1}.` });
    if (all.missing && all.budget > 0) {
      out.push({ kind: "budget", text: `Il te reste ${fmtEur(all.budget)} de cartes à acquérir pour terminer ce classeur${all.unknownMissing ? ` (${all.unknownMissing} sans estimation)` : ""}, selon les estimations disponibles.` });
    }
    if (all.total && all.missing === 0) out.push({ kind: "done", text: "Bravo, toutes les cartes de ce classeur sont là !" });
    else if (all.total) out.push({ kind: "progress", text: `Tu possèdes déjà ${Math.floor(all.progress * 100)} % des cartes de ce classeur.` });
    if (o.elsewhere && o.elsewhere.length) {
      out.push({ kind: "elsewhere", text: o.elsewhere.length === 1
        ? `Une carte de ce classeur est aussi rangée dans « ${o.elsewhere[0].name} ».`
        : `${o.elsewhere.length} cartes de ce classeur sont aussi rangées dans un autre classeur.` });
    }
    return out.slice(0, o.max || 3);
  }
  // Message d'aperçu quand on ajoute une extension : « Cette extension nécessite 29 faces. Ton classeur en possède 40. »
  // opts.newPage : les cartes commencent sur une nouvelle face (comme append)
  function fitMessage(count, b, opts) {
    const need = facesFor(count, b.cols, b.rows), have = faces(b);
    let last = b.slots.length - 1;
    while (last >= 0 && b.slots[last] == null) last--;
    const n = perFace(b);
    if (opts && opts.newPage && (last + 1) % n) last += n - ((last + 1) % n);
    const free = capacity(b) - (last + 1);
    const s = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
    const head = `${count > 1 ? "Ces cartes nécessitent" : "Cette carte nécessite"} ${s(need, "face")}. Ton classeur en possède ${have}`;
    if (free >= count) return `${head}, il reste la place.`;
    const add = sheetsFor(last + 1 + count, b.cols, b.rows, b.duplex) - dims(b).sheets;
    return `${head} : ${s(add, "feuille")} ${add > 1 ? "seront ajoutées" : "sera ajoutée"} automatiquement.`;
  }
  // Cartes d'un classeur rangées aussi dans d'autres classeurs : [{ id, name }]
  function elsewhere(b, others) {
    const mine = new Set(allCards(b).filter(Boolean));
    const out = [];
    const seen = new Set();
    for (const o of others || []) {
      if (!o || o.id === b.id) continue;
      for (const id of (o.slots || []).concat(o.tray || [])) if (id && mine.has(id) && !seen.has(id)) { seen.add(id); out.push({ id, name: o.name }); }
    }
    return out;
  }
  function fmtEur(v) {
    const s = (Math.round(v * 100) / 100).toFixed(2).split(".");
    return s[0].replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f") + "," + s[1] + "\u00a0€";
  }
  // Nom proposé automatiquement
  function autoName(source) {
    const s = source || {};
    if (s.kind === "set" && s.name) return (s.mode === "master" ? "Master Set " : "") + s.name;
    if (s.kind === "collection") return "Toutes mes cartes";
    if (s.kind === "pick") return "Mes cartes préférées";
    return "Mon classeur";
  }

  /* ============ Couleurs ============ */
  const PALETTES = [
    { id: "classique", name: "Classique", cover: "#ae321f", bg: "#f3efe4" },
    { id: "nuit", name: "Nuit", cover: "#243549", bg: "#1b2430" },
    { id: "foret", name: "Forêt", cover: "#106048", bg: "#e4efe8" },
    { id: "ocean", name: "Océan", cover: "#315e65", bg: "#e2eef0" },
    { id: "or", name: "Or", cover: "#b8862b", bg: "#f7efd9" },
    { id: "lavande", name: "Lavande", cover: "#6a4c93", bg: "#eee8f6" },
    { id: "rose", name: "Rose", cover: "#c2557a", bg: "#f9e8ee" },
    { id: "ardoise", name: "Ardoise", cover: "#3b4441", bg: "#e7e9e6" },
  ];
  const SWATCHES = ["#ae321f", "#d9682b", "#dfac49", "#106048", "#2f8f6b", "#315e65", "#2b6cb0", "#243549", "#6a4c93", "#c2557a", "#3b4441", "#111111"];
  // Le nom de chaque couleur proposée (lecteurs d'écran, choix actif écrit en toutes lettres)
  const COLOR_NAMES = { "#ae321f": "Rouge brique", "#d9682b": "Orange", "#dfac49": "Jaune doré", "#106048": "Vert forêt", "#2f8f6b": "Vert menthe",
    "#315e65": "Bleu canard", "#2b6cb0": "Bleu", "#243549": "Bleu nuit", "#6a4c93": "Violet", "#c2557a": "Rose", "#3b4441": "Gris ardoise", "#111111": "Noir",
    "#b8862b": "Or", "#f3efe4": "Ivoire", "#ffffff": "Blanc", "#e4efe8": "Vert pâle", "#e2eef0": "Bleu pâle", "#eee8f6": "Lavande", "#1b2430": "Nuit",
    "#2a2a2a": "Anthracite", "#f7efd9": "Crème", "#f9e8ee": "Rose pâle", "#e7e9e6": "Gris clair" };
  const colorName = (v) => COLOR_NAMES[String(v).toLowerCase()] || "Couleur personnalisée";
  const GRADIENTS = [
    "linear-gradient(135deg,#ff9a6b,#ae321f)", "linear-gradient(135deg,#7fd1c0,#315e65)",
    "linear-gradient(135deg,#ffd97a,#b8862b)", "linear-gradient(135deg,#b39ddb,#243549)",
    "linear-gradient(135deg,#ffb3c7,#6a4c93)", "linear-gradient(135deg,#9be7a5,#106048)",
  ];
  const PATTERNS = ["lin", "pois", "carreaux", "diagonales"];
  // Couleurs dominantes d'une image (pixels RGBA à plat), par quantification simple — aucun réseau, aucune IA.
  // Les pixels presque blancs, presque noirs ou transparents sont ignorés (bords et fonds de carte).
  function dominantColors(data, max) {
    const buckets = new Map();
    for (let i = 0; i + 3 < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
      if (a < 128) continue;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx > 240 && mn > 225) continue;
      if (mx < 22) continue;
      const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
      const e = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0, sat: 0 };
      e.n++; e.r += r; e.g += g; e.b += b; e.sat += mx - mn;
      buckets.set(k, e);
    }
    const hex = (v) => Math.round(v).toString(16).padStart(2, "0");
    return [...buckets.values()]
      .map((e) => ({ n: e.n, score: e.n * (1 + e.sat / e.n / 128), r: e.r / e.n, g: e.g / e.n, b: e.b / e.n }))
      .sort((a, b) => b.score - a.score)
      .slice(0, max || 5)
      .map((e) => "#" + hex(e.r) + hex(e.g) + hex(e.b));
  }
  // Texte lisible (noir ou blanc) sur une couleur de fond
  function inkOn(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "")); if (!m) return "#fff";
    const n = parseInt(m[1], 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const L = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const lum = 0.2126 * L(r) + 0.7152 * L(g) + 0.0722 * L(b);
    return lum > 0.4 ? "#1f2926" : "#ffffff";
  }

  /* ============ Entrées venues d'ailleurs (synchro, import) ============ */
  // Classeurs lus depuis les préférences synchronisées (« binder:<id> »). Seuls les identifiants sûrs
  // sont gardés (pas de « __proto__ ») et chaque classeur est rangé sous son propre identifiant.
  function fromPrefs(prefs) {
    const out = {};
    for (const k of Object.keys(prefs || {})) {
      if (!k.startsWith("binder:")) continue;
      const id = k.slice(7), b = prefs[k];
      if (!safeId(id) || !b || typeof b !== "object" || b.id !== id) continue;
      out[id] = b;
    }
    return out;
  }
  // Ajoute des classeurs importés (sauvegarde JSON) à ceux de l'appareil : chacun est réparé par
  // normalize et rangé sous son identifiant (pas de doublon) ; les entrées invalides sont ignorées.
  // Un classeur déjà sur l'appareil n'est JAMAIS écrasé (une vieille sauvegarde le remplacerait, puis
  // la synchro propagerait la vieille version) : il est gardé tel quel et compté dans `kept`.
  function importBinders(current, incoming) {
    const out = { ...(current || {}) };
    let added = 0, kept = 0;
    if (!incoming || typeof incoming !== "object") return { binders: out, added, kept };
    for (const k of Object.keys(incoming)) {
      const b = normalize(incoming[k]);
      if (!b) continue;
      if (Object.prototype.hasOwnProperty.call(out, b.id)) { kept++; continue; }
      out[b.id] = b; added++;
    }
    return { binders: out, added, kept };
  }

  /* ============ Lien de partage ============ */
  // Ce qui voyage dans le lien (fragment d'URL, jamais envoyé à un serveur) : format, couleurs, cartes
  // rangées et lesquelles le donneur possède. Jamais : le bac, le montant investi, l'historique,
  // l'identifiant. À l'arrivée, le lien est une donnée NON FIABLE : tout repasse par normalize.
  const SHARE_V = 1;
  const safeCard = (s) => typeof s === "string" && /^[\w.-]{1,40}$/.test(s);
  function shareData(b, isOwned) {
    const n = normalize(b);
    if (!n) return null;
    let last = n.slots.length - 1;
    while (last >= 0 && n.slots[last] == null) last--;
    const slots = n.slots.slice(0, last + 1).map((id) => (safeCard(id) ? id : null));
    const o = slots.map((id) => (id && isOwned && isOwned(id) ? "1" : "0")).join("");
    return { v: SHARE_V, n: n.name, c: n.cols, r: n.rows, s: n.sheets, d: n.duplex ? 1 : 0,
      k: n.color, bg: n.bg, p: n.pattern, pb: n.pageBg, cv: safeCard(n.cover) ? n.cover : null, slots, o };
  }
  // Copie reçue par un lien : l'a-t-on déjà ? « Identique » = même grille (colonnes, lignes, recto-verso) et mêmes
  // cartes aux mêmes places — une feuille vide ajoutée ne compte pas
  // (classeur non vide) ; le nom, les couleurs, le bac et les cartes possédées par l'ami ne comptent pas. Parmi
  // plusieurs, celui du même nom. Sinon, un nom libre : « Nom (2) », « (3) »… (avant : deux copies indiscernables).
  // Rend { same: classeur existant | null, name }.
  function receiveShared(list, b) {
    const forme = (x) => { const d = shareData(x); return d && d.slots.some(Boolean) ? JSON.stringify([d.c, d.r, d.d, d.slots]) : null; };
    const cle = (nm) => String(nm || "").trim().toLowerCase();
    const mien = forme(b), tous = (list || []).filter(Boolean);
    const pareils = mien ? tous.filter((x) => forme(x) === mien) : [];
    const same = pareils.find((x) => cle(x.name) === cle(b.name)) || pareils[0] || null;
    const pris = new Set(tous.map((x) => cle(x.name)));
    const base = String(b.name || "");
    let name = base;
    for (let k = 2; !same && pris.has(cle(name)); k++) name = cutText(base, 60 - (" (" + k + ")").length).trimEnd() + " (" + k + ")";
    return { same, name };
  }
  // États des pochettes d'un classeur reçu, du point de vue du DONNEUR (masque « 1 » = possédée) :
  // même forme que slotStates, sans rien lire de la collection de celui qui regarde.
  function sharedStates(slots, mask) {
    const m = typeof mask === "string" ? mask : "";
    return (Array.isArray(slots) ? slots : []).map((id, i) => (id ? { id, own: m[i] === "1", copy: m[i] === "1" ? 0 : -1 } : null));
  }
  // Classeur reçu par un lien : réparé, sous un identifiant neuf ; null si le lien n'en est pas un.
  // owned : cartes que le DONNEUR possède (pour l'aperçu), cards : cartes rangées, states : de quoi feuilleter.
  function fromShare(data, id) {
    if (!data || typeof data !== "object" || data.v !== SHARE_V || !Array.isArray(data.slots)) return null;
    if (data.slots.length > MAX_SHEETS * 2 * MAX_COLS * MAX_ROWS) return null;
    const slots = data.slots.map((x) => (safeCard(x) ? x : null));
    const b = normalize({ id, name: typeof data.n === "string" ? data.n : "", cols: data.c, rows: data.r, sheets: data.s,
      duplex: data.d !== 0, color: data.k, bg: data.bg, pattern: data.p, pageBg: data.pb,
      cover: safeCard(data.cv) ? data.cv : null, slots, tray: [], created: 0, updated: 0 });
    if (!b) return null;
    const o = typeof data.o === "string" ? data.o : "";
    let cards = 0, owned = 0;
    slots.forEach((x, i) => { if (x) { cards++; if (o[i] === "1") owned++; } });
    return { binder: b, cards, owned, states: sharedStates(b.slots, o.slice(0, slots.length)) };
  }
  // base64url (RFC 4648 §5, sans remplissage), sans dépendance : navigateur et Node
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  function toB64u(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
      out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : "") + (i + 2 < bytes.length ? B64[n & 63] : "");
    }
    return out;
  }
  function fromB64u(str) {
    if (typeof str !== "string" || !/^[A-Za-z0-9_-]*$/.test(str) || str.length % 4 === 1) return null;
    const out = new Uint8Array(Math.floor(str.length * 3 / 4));
    let j = 0;
    for (let i = 0; i < str.length; i += 4) {
      const v = [0, 1, 2, 3].map((k) => (i + k < str.length ? B64.indexOf(str[i + k]) : 0));
      const n = (v[0] << 18) | (v[1] << 12) | (v[2] << 6) | v[3];
      out[j++] = (n >> 16) & 255;
      if (i + 2 < str.length) out[j++] = (n >> 8) & 255;
      if (i + 3 < str.length) out[j++] = n & 255;
    }
    return out;
  }

  /* ============ Annuler ============ */
  // Pile d'annulation : on garde au plus `max` états précédents
  function pushUndo(stack, state, max) {
    const s = (stack || []).concat([JSON.stringify(state)]);
    return s.slice(-(max || 50));
  }
  // « Annuler » défait la DISPOSITION (cartes, bac, format, feuilles, couleurs de page). Les réglages du
  // classeur, modifiés sans instantané (nom, couleurs, texture, couverture, montant investi), sont repris
  // du classeur actuel (`courant`) : annuler un déplacement ne doit pas remettre un ancien nom.
  const REGLAGES = ["name", "color", "bg", "pattern", "cover", "invested"];
  function popUndo(stack, courant) {
    const s = (stack || []).slice();
    const top = s.pop();
    const state = top ? JSON.parse(top) : null;
    if (state && courant && typeof courant === "object") {
      // Couleurs de page : elles suivent les pages (restaurées)… sauf si une palette ou « tout le classeur »
      // les a effacées depuis l'instantané (plus aucune aujourd'hui, et l'apparence a changé) : on garde
      // alors cet effacement. Changer la seule couverture n'y touche pas.
      const vide = !Object.keys(courant.pageBg || {}).length;
      if (vide && (state.color !== courant.color || state.bg !== courant.bg)) state.pageBg = {};
      for (const k of REGLAGES) state[k] = courant[k] === undefined ? null : courant[k];
      // Photos de page : posées ou retirées sans instantané, leurs marques « img » suivent le classeur ACTUEL — sinon
      // « Annuler » masquait une photo posée depuis (plus affichée, plus exportée) ou en rappelait une retirée (testeur)
      const pb = {}, cpb = isPlain(courant.pageBg) ? courant.pageBg : {};
      // Une page en photo dans l'instantané, couverte depuis d'une couleur acceptée : sa couleur actuelle (relecteur)
      for (const k of Object.keys(isPlain(state.pageBg) ? state.pageBg : {})) {
        if (state.pageBg[k] !== "img") pb[k] = state.pageBg[k];
        else if (cpb[k] != null) pb[k] = cpb[k];
      }
      for (const k of Object.keys(cpb)) if (cpb[k] === "img") pb[k] = "img";
      state.pageBg = pb;
    }
    return { stack: s, state };
  }

  return { MAX_COLS, MAX_ROWS, MAX_SHEETS, MAX_TRAY, PRESETS, PALETTES, SWATCHES, COLOR_NAMES, colorName, contentModes, GRADIENTS, PATTERNS,
    dims, perFace, faces, capacity, sheetsFor, facesFor, formatLine, setContent, arrange, create, normalize, fit,
    page, spreadOf, movePage, pageOrder, movePageBg, movePhotos, swap, moveMany, append, undoAppend, isEmpty, shrinkToFit, resize, setSheets, setDuplex,
    slotStates, stats, valuation, performance, record, exportHistory, importHistory, evolution, shiftDay, hints, fitMessage, elsewhere, fmtEur,
    autoName, dominantColors, inkOn, pushUndo, popUndo, newId, imageKeys, questionSuppression, removeImage, photosMasquees, photosMasqueesTexte, exportPhotos, photosARecuperer, cutText, safeColor, fromPrefs, importBinders, shareData, fromShare, receiveShared, sharedStates, toB64u, fromB64u, toTray, fromTray, emptyTray, allCards, shelving, shelved };
});


/* ================= Interface (navigateur uniquement) =================
 * Utilise les globales de index.html : binders, owned, ownedMeta, items, prices, refPrice, qty, copyConds,
 * priceFresh, priceQueue, fetchSet, seriesData, setLogo, thumbHTML, openCard, ficheFermee, setRank, idSet, LS, esc,
 * fmtEur, toast, lang, priceMode, MODE_LABEL, SET_GROUPS, PARENT_OF, renderSide, view, current.
 */
(function initBinderUI(){
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined" || !window.CardfolioBinder) return;
  const B = window.CardfolioBinder;
  const C = window.CardfolioCore;
  const $m = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const enc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const eur = v => (typeof fmtEur === "function" ? fmtEur(v) : B.fmtEur(v));
  const plural = (n, s, p) => `${n.toLocaleString("fr-FR")} ${n > 1 ? (p || s + "s") : s}`;
  const REDUCE = matchMedia("(prefers-reduced-motion:reduce)").matches;
  const wide = () => matchMedia("(min-width:861px)").matches;
  const isOwned = id => !!owned[id];
  const ICO = {
    palette: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.9 1.2-1.8-.5-1-.1-2.2 1.2-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10ZM7.5 11.5h.01M10 7.5h.01M15 7.5h.01"/></svg>`,
    share: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>`,
    more: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg>`,
    binder: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M5 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H5zM9 3v18M3 7h4M3 12h4M3 17h4"/></svg>`,
    add: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
    magic: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M4 20 16 8M14 4v3M12.5 5.5h3M19 9v3M17.5 10.5h3M8 3v2M7 4h2"/></svg>`,
    sort: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/></svg>`,
    pages: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>`,
    undo: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/></svg>`,
    edit: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>`,
    check: `<svg aria-hidden="true" class="ico" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>`,
  };

  const STYLES = `
/* ---------- Classeurs : liste ---------- */
.bl{max-width:1180px;margin:0 auto;padding:4px 0 40px}
.bs{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 20px;padding:10px 12px 10px 16px;border-radius:12px;background:color-mix(in srgb,var(--gold) 16%,var(--surface));font-weight:600}
.bs .btn{flex:none;min-height:44px}
.bl-head{margin-bottom:18px}
.bl-head h1{font:800 28px var(--f-display);margin:0}
.bl-lead{margin:4px 0 0;color:var(--muted)}
.btn .ico{width:16px;height:16px;vertical-align:-3px;margin-right:6px}
.btn.big{padding:12px 20px;font-size:16px;border-radius:12px}
.bl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:22px}
.bl-item{display:flex;flex-direction:column;gap:10px;color:inherit;text-decoration:none;border-radius:14px;outline-offset:4px}
.bl-cover{position:relative;aspect-ratio:3/3.6;border-radius:6px 14px 14px 6px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;
  padding:14px 14px 14px 26px;box-shadow:0 10px 22px #18241d33,inset -3px 0 0 #0002;transition:transform .2s cubic-bezier(.2,.75,.25,1),box-shadow .2s}
.bl-item:hover .bl-cover{transform:translateY(-4px) rotate(-.6deg);box-shadow:0 16px 30px #18241d40}
.bl-spine{position:absolute;left:0;top:0;bottom:0;width:14px;background:linear-gradient(90deg,#0004,#0001 60%,#fff2);border-right:1px solid #0002}
.bl-spine::before,.bl-spine::after{content:"";position:absolute;left:3px;width:7px;height:7px;border-radius:50%;background:#fff6;box-shadow:inset 0 1px 2px #0005}
.bl-spine::before{top:24%}.bl-spine::after{bottom:24%}
.bl-art{position:absolute;inset:14px 14px auto 26px;display:flex;justify-content:center}
.bl-art img{width:56%;border-radius:5px;box-shadow:0 6px 14px #0005;transform:rotate(3deg)}
.bl-name{position:relative;font:800 18px/1.15 var(--f-display);text-shadow:0 1px 2px #0003;overflow-wrap:anywhere}
.bl-meta{display:grid;gap:2px}
.bl-meta b{font:700 17px var(--f-mono)}
.bl-meta>span:not(.bar){color:var(--muted);font-size:12px}
.bl-new{aspect-ratio:3/3.6;border:2px dashed var(--line);border-radius:6px 14px 14px 6px;background:none;color:var(--muted);display:grid;place-content:center;gap:8px;font-weight:600}
.bl-new:hover{border-color:var(--sel);color:var(--sel)}
.bl-new .ico{width:32px;height:32px;margin:auto}
.bl-empty{text-align:center;padding:48px 16px;background:var(--surface);border:1px solid var(--line);border-radius:18px}
.bl-empty h2{font:800 22px var(--f-display);margin:18px 0 6px}
.bl-empty p{color:var(--muted);margin:0 0 20px}
.bl-demo{display:inline-grid;grid-template-columns:repeat(3,34px);gap:6px;padding:14px;border-radius:6px 14px 14px 6px;background:var(--accent);box-shadow:0 10px 22px #18241d33}
.bl-demo i{aspect-ratio:63/88;border-radius:3px;background:#fff;opacity:.9;animation:bdpop .5s both}
@media(max-width:600px){.bl-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 14px}.bl-name{font-size:15px}.bl-meta b{font-size:15px}.bl-head h1{font-size:24px}}
@keyframes bdpop{from{transform:scale(.4);opacity:0}}

/* ---------- Assistant de création ---------- */
#bdDlg{max-width:min(980px,calc(100vw - 24px));padding:22px 24px}
#bdDlg h2{font:800 22px var(--f-display);margin:0 40px 6px 0;display:flex;align-items:center;gap:8px}
#bdDlg h3{font:700 13px var(--f-display);text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin:18px 0 8px}
#bdDlg.bd-small{max-width:min(560px,calc(100vw - 24px))}
.bw-steps{display:flex;gap:6px;list-style:none;padding:0;margin:6px 0 16px;flex-wrap:wrap}
.bw-steps button{border:0;background:var(--surface-2);border-radius:999px;padding:6px 14px 6px 6px;display:flex;align-items:center;gap:8px;font-weight:600;color:var(--muted)}
.bw-steps b{display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:var(--line);color:var(--fg);font:700 12px var(--f-mono)}
.bw-steps [aria-current=true]{background:var(--tint);color:var(--fg)}
.bw-steps [aria-current=true] b{background:var(--sel);color:var(--surface)}
.bw-body{min-height:360px}
.bw-s1,.bw-s3{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:28px;align-items:start}
.bw-hint{color:var(--muted);font-size:13px;margin:0 0 10px}
.bw-left h3:first-child,.bw-right h3:first-child{margin-top:0}
.bw-gridpick{--n:6;display:grid;grid-template-columns:repeat(var(--n),1fr);gap:4px;width:min(100%,360px);touch-action:none;user-select:none;padding:8px;border-radius:12px;background:var(--surface-2);border:1px solid var(--line)}
.bw-cell{aspect-ratio:63/88;border-radius:3px;border:1px solid var(--line);background:var(--surface);transition:background .08s,border-color .08s;cursor:pointer}
.bw-cell.hov{background:color-mix(in srgb,var(--sel) 22%,var(--surface));border-color:color-mix(in srgb,var(--sel) 50%,var(--line))}
.bw-cell.on{background:var(--sel);border-color:var(--sel)}
.bw-gridtools{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:8px 0 14px;width:min(100%,360px)}
.bw-dims{font:600 14px var(--f-body)}
.linkbtn{border:0;background:none;color:var(--sel);text-decoration:underline;padding:0;font-weight:500}
.bw-presets{display:flex;gap:8px;flex-wrap:wrap}
.bw-preset{display:grid;justify-items:center;gap:3px;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:8px 10px;min-width:72px}
.bw-preset[aria-pressed=true]{border-color:var(--sel);box-shadow:inset 0 0 0 1px var(--sel)}
.bw-preset b{font:700 13px var(--f-mono)}
.bw-preset small{font-size:11px;color:var(--muted)}
.bw-pv{display:grid;grid-template-columns:repeat(var(--cols),9px);gap:2px}
.bw-pv i{height:12px;border-radius:1.5px;background:var(--sel);opacity:.75}
.bw-field{margin:16px 0 10px}
.bw-lab{display:block;font-weight:600;margin-bottom:6px}
.bw-stepper{display:flex;align-items:center;gap:8px}
.bw-stepper .btn{width:40px;height:40px;padding:0;font-size:20px;border-radius:10px}
.bw-stepper input[type=range]{flex:1;accent-color:var(--sel);min-width:80px}
.bw-stepper input[type=number]{width:72px;height:40px;border:1px solid var(--line);border-radius:10px;background:var(--surface);text-align:center;font:600 15px var(--f-mono)}
.bw-switch{display:flex;align-items:center;gap:10px;margin:10px 0;cursor:pointer;font-weight:500}
.bw-switch input{position:absolute;opacity:0;width:1px;height:1px}
.bw-switch span{flex:none;width:42px;height:24px;border-radius:999px;background:var(--line);position:relative;transition:background .15s}
.bw-switch span::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 2px #0004;transition:transform .15s}
.bw-switch input:checked+span{background:var(--sel)}
.bw-switch input:checked+span::after{transform:translateX(18px)}
.bw-switch input:focus-visible+span{outline:2px solid var(--sel);outline-offset:2px}
.bw-total{background:var(--tint);border-radius:12px;padding:12px 14px;margin:14px 0 0;line-height:1.6}
.bw-total strong{font:700 17px var(--f-display)}
.bw-book{display:flex;gap:0;padding:10px;border-radius:10px;background:var(--bd-cover,#ae321f);box-shadow:0 10px 24px #18241d30;position:relative;max-width:100%}
.bw-cover-edge{position:absolute;inset:0;border-radius:10px;z-index:0}
.bw-face{position:relative;z-index:1;flex:1;display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:3px;padding:7px;background:var(--surface);border-radius:4px;align-content:start;min-width:0}
.bw-face+.bw-face{margin-left:6px}
.bw-face i{aspect-ratio:63/88;border-radius:2px;background:color-mix(in srgb,var(--fg) 8%,transparent);border:1px solid color-mix(in srgb,var(--fg) 12%,transparent);overflow:hidden;display:block}
.bw-face i img{width:100%;height:100%;object-fit:cover;display:block}
.bw-face i.miss img{filter:grayscale(1);opacity:.35}
.bw-face i.own{background:var(--ok)}
.bw-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-top:18px;padding-top:14px;border-top:1px solid var(--line)}
.bw-cap{color:var(--muted);font:500 12px var(--f-mono);flex:1;text-align:center}
.bw-go{display:flex;gap:8px;flex-wrap:wrap}
.bw-kinds{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px}
.bw-kind{display:grid;gap:4px;justify-items:start;text-align:left;border:1px solid var(--line);background:var(--surface);border-radius:14px;padding:14px;transition:border-color .15s,transform .15s}
.bw-kind:hover{border-color:var(--muted);transform:translateY(-1px)}
.bw-kind[aria-pressed=true]{border-color:var(--sel);box-shadow:inset 0 0 0 1px var(--sel);background:color-mix(in srgb,var(--sel) 6%,var(--surface))}
.bw-kind svg{width:40px;height:40px;fill:none;stroke:var(--sel);stroke-width:2.4;stroke-linejoin:round;margin-bottom:4px}
.bw-kind b{font:700 15px var(--f-display)}
.bw-kind span{font-size:12px;color:var(--muted)}
.bw-sub{margin-top:16px}
.bw-search input,.bw-pickbar input{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}
.bw-sets{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:6px;max-height:300px;overflow:auto;margin-top:10px;padding:2px}
.bw-set{display:grid;grid-template-columns:56px minmax(0,1fr);gap:10px;align-items:center;text-align:left;border:1px solid var(--line);background:var(--surface);border-radius:10px;padding:6px}
.bw-set:hover{border-color:var(--sel)}
.bw-set img{width:56px;height:30px;object-fit:contain}
.bw-set b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bw-set small{color:var(--muted);font-size:11px}
.bw-chosen{display:flex;align-items:baseline;gap:12px;margin-bottom:10px}
.bw-chosen b{font:700 17px var(--f-display)}
.bw-modes{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
.bw-mode{text-align:left;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:10px 12px;display:grid;gap:2px}
.bw-mode[aria-checked=true]{border-color:var(--sel);box-shadow:inset 0 0 0 1px var(--sel)}
.bw-mode b{font-size:14px}.bw-mode span{font-size:12px;color:var(--muted)}
.bw-more{margin-top:12px}
.bw-more summary{cursor:pointer;color:var(--muted);font-weight:500}
.bw-check{display:flex;align-items:center;gap:8px;margin:8px 0}
.bw-check input{accent-color:var(--sel);width:18px;height:18px}
.bw-info,.bw-none{color:var(--muted)}
.bw-split{margin:16px 0 0;padding:12px 14px;border-radius:12px;background:var(--surface-2);line-height:1.6}
.bw-split:empty{display:none}
.bw-money{display:block;color:var(--muted);font-size:13px}
.bw-pickbar{display:flex;gap:12px;align-items:center}
.bw-pickbar span{white-space:nowrap;color:var(--muted);font-weight:600}
.bw-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(74px,1fr));gap:8px;max-height:320px;overflow:auto;margin-top:10px;padding:2px}
.bw-pick{position:relative;aspect-ratio:63/88;padding:0;border:2px solid transparent;border-radius:6px;background:var(--surface-2);overflow:hidden}
.bw-pick img{width:100%;height:100%;object-fit:cover;display:block}
.bw-pick i{position:absolute;top:4px;right:4px;width:22px;height:22px;border-radius:50%;background:var(--surface);display:none;place-items:center}
.bw-pick i .ico{width:14px;height:14px;margin:0}
.bw-pick[aria-pressed=true]{border-color:var(--sel)}
.bw-pick[aria-pressed=true] i{display:grid;background:var(--sel);color:var(--surface)}
.bw-cover{position:relative;aspect-ratio:4/3;border-radius:6px 14px 14px 6px;padding:18px 18px 18px 32px;display:flex;flex-direction:column;justify-content:flex-end;gap:4px;overflow:hidden;box-shadow:0 10px 22px #18241d33;margin-bottom:16px}
.bw-cover .bl-art{inset:16px 18px auto 32px}
.bw-cover .bl-art img{width:30%}
.bw-name{position:relative;background:#0000;border:0;border-bottom:2px dashed currentColor;color:inherit;font:800 24px var(--f-display);padding:2px 0;width:100%}
.bw-name:focus{outline:none;border-bottom-style:solid}
.bw-cover small{position:relative;opacity:.75;font-size:11px}
.bw-swatches{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.sw{width:32px;height:32px;border-radius:50%;border:2px solid var(--surface);box-shadow:0 0 0 1px var(--line);padding:0;position:relative;overflow:hidden}
.sw[aria-pressed=true]{box-shadow:0 0 0 2px var(--fg)}
.sw[aria-pressed=true]:not(.sw-custom,.tex)::after{content:"✓";font:700 15px/1 var(--f-body)}
.bw-title small{font:600 13px var(--f-body);color:var(--muted);letter-spacing:0}
.bw-title:focus{outline:none}
.bw-mode:disabled{opacity:.6;cursor:not-allowed}
.bw-modes+.bw-hint{margin:10px 0 0}
.sw-custom{background:conic-gradient(red,#ff0,lime,cyan,blue,#f0f,red);cursor:pointer}
.sw-custom input{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer}
.sw.tex{background-color:var(--surface-2);color:var(--muted);font-size:14px;border-radius:8px}
.bw-palettes{display:flex;gap:8px;flex-wrap:wrap}
.pal{display:flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--surface);border-radius:999px;padding:4px 10px 4px 4px;font-size:12px;font-weight:600}
.pal i{width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px #0002}
.pal i+i{margin-left:-10px}
.pal[aria-pressed=true]{border-color:var(--sel)}
.bw-covers{display:flex;gap:6px;overflow-x:auto;padding:2px 2px 6px}
.bw-cv{flex:none;width:58px;aspect-ratio:63/88;border:2px solid transparent;border-radius:6px;padding:0;background:var(--surface-2);overflow:hidden;font-size:11px}
.bw-cv img{width:100%;height:100%;object-fit:cover;display:block}
.bw-cv.on{border-color:var(--sel)}

/* ---------- Classeur ouvert ---------- */
.bd{max-width:1300px;margin:0 auto;padding-bottom:30px}
.bd-head{display:flex;align-items:center;gap:14px 18px;flex-wrap:wrap;margin-bottom:10px}
.bd-back{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:var(--surface-2);color:var(--fg);text-decoration:none;font-size:22px;flex:none}
.bd-name{font:800 24px/1.15 var(--f-display);margin:0;min-width:0;flex:1 1 220px;overflow-wrap:anywhere}
.bd-name-in{border:0;border-bottom:2px solid var(--sel);background:none;padding:2px 0}
.bd-value{border:0;background:none;padding:4px 8px;border-radius:10px;text-align:right;display:grid}
.bd-value:hover{background:var(--surface-2)}
.bd-value b{font:700 22px var(--f-mono);color:var(--ok)}
.bd-value span{font-size:11px;color:var(--muted)}
.bd-prog{display:grid;gap:4px;min-width:140px}
.bd-prog span:first-child{font-size:13px;color:var(--muted)}
.bd-prog b{color:var(--fg);font-family:var(--f-mono)}
.bd-tools{display:flex;gap:6px}
.btn.icon{width:38px;height:38px;padding:0;display:grid;place-items:center;border-radius:10px}
.btn.icon .ico{margin:0;width:18px;height:18px}
.bd-menu{position:relative}
.bd-pop{position:absolute;right:0;top:calc(100% + 6px);z-index:20;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 30px #18241d30;padding:6px;min-width:220px;display:grid}
.bd-pop button{border:0;background:none;text-align:left;padding:9px 12px;border-radius:8px}
.bd-pop button:hover{background:var(--surface-2)}
.bd-pop .danger{color:var(--bad)}
.bd-hints{list-style:none;margin:0 0 12px;padding:0;display:flex;gap:8px;flex-wrap:wrap}
.bd-hints li{background:var(--tint);border-radius:999px;padding:5px 12px;font-size:13px}
.bd-hints li[data-go]{cursor:pointer;text-decoration:underline dotted}
.bd-stage{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;padding:22px 10px 14px;border-radius:18px;background:var(--surface-2);border:1px solid var(--line);touch-action:pan-y}
.bd-stage.drop{outline:3px dashed var(--gold);outline-offset:-6px}
.bd-nav{flex:none;width:44px;height:44px;border-radius:50%;border:1px solid var(--line);background:var(--surface);font-size:26px;line-height:1;box-shadow:var(--shadow)}
.bd-nav:disabled{opacity:.3}
.bd-spread{--ratio:.7;display:flex;justify-content:center;align-items:flex-start;min-width:0;flex:1;perspective:1600px}
.bd-page{--cols:3;--rows:3;position:relative;width:min(100%,calc((100vh - 300px) * var(--ratio) + 24px));min-width:0;flex:0 1 auto;
  background:var(--surface);border-radius:6px;padding:12px 12px 6px;box-shadow:0 8px 20px #18241d26,inset 0 0 0 1px #0000000d}
.bd-spread.two .bd-page{width:min(calc(50% - 14px),calc((100vh - 300px) * var(--ratio) + 24px))}
.bd-spread.two .bd-page:first-child{border-radius:10px 3px 3px 10px}
.bd-spread.two .bd-page:last-child{border-radius:3px 10px 10px 3px}
.bd-ring{flex:none;width:28px;align-self:stretch;background:radial-gradient(circle at 50% 50%,#bfc4bd 0 5px,#8a918b 6px,transparent 7px) 50% 10%/28px 22% repeat-y;opacity:.9}
.bd-grid{position:relative;display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:6px}
.bd-pocket{position:relative;aspect-ratio:63/88;border-radius:4px;overflow:hidden;background:linear-gradient(160deg,#ffffff38,#ffffff08 45%,#00000008);
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fg) 16%,transparent),0 1px 2px #0001;outline-offset:1px}
.bd-pocket::after{content:"";position:absolute;inset:0;background:linear-gradient(125deg,#fff5 0,#fff0 32%,#fff0 70%,#fff3 100%);pointer-events:none}
.bd-pocket img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.bd-pocket.miss img{filter:grayscale(1);opacity:.32}
.bd-pocket.empty{background:color-mix(in srgb,var(--fg) 4%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fg) 14%,transparent)}
.bd-pocket[data-id]{cursor:pointer}
.bd-ph{position:absolute;inset:0;display:grid;place-content:center;text-align:center;padding:4px;font-size:10px;line-height:1.2;color:var(--muted);overflow:hidden}
.bd-ph small{display:block;font-family:var(--f-mono)}
.bd-miss{position:absolute;left:50%;bottom:8%;transform:translateX(-50%);background:var(--surface);color:var(--muted);font-size:9px;font-weight:600;padding:1px 6px;border-radius:999px;white-space:nowrap;box-shadow:var(--shadow)}
.bd-pocket:not(.miss):hover img{filter:brightness(1.05)}
.bd-foot{display:block;width:fit-content;margin:8px auto 0;font:500 11px var(--f-mono);color:var(--muted);background:color-mix(in srgb,var(--surface) 88%,transparent);padding:2px 10px;border-radius:999px}
.bd-where{text-align:center;color:var(--muted);font-size:12px;margin:8px 0 12px}
.bd-bar{position:sticky;bottom:10px;z-index:5;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;padding:8px;margin:0 auto;width:fit-content;max-width:100%;
  background:color-mix(in srgb,var(--surface) 92%,transparent);backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 24px #18241d26}
.bd-bar .btn{display:flex;align-items:center;gap:0;min-height:40px}
.bd-tip{text-align:center;color:var(--muted);font-size:12px;margin:10px 0 0}
.bd-stage{flex-wrap:wrap}
.bd-tray{flex:1 0 100%;order:5;margin-top:12px;padding:10px 12px;border-radius:12px;border:2px dashed var(--line);background:color-mix(in srgb,var(--surface) 80%,transparent);transition:border-color .15s,background .15s}
.bd-tray.target{border-color:var(--gold);background:color-mix(in srgb,var(--gold) 14%,var(--surface))}
.bd-tray-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;font-size:12px;color:var(--muted)}
.bd-tray-head b{color:var(--fg);font:700 13px var(--f-display)}
.bd-tray-cards{display:flex;gap:8px;overflow-x:auto;padding:8px 2px 2px;min-height:0}
.bd-tray.empty .bd-tray-cards{display:none}
.bd-tcard{position:relative;flex:none;width:64px;aspect-ratio:63/88;border-radius:5px;overflow:hidden;background:var(--surface-2);box-shadow:0 3px 8px #18241d30;touch-action:none;cursor:grab}
.bd-tcard img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.bd-tcard.miss img{filter:grayscale(1);opacity:.4}
.bd-tcard.pick{outline:3px solid var(--sel);outline-offset:1px;transform:translateY(-3px)}
.bd-tcard.lifted{opacity:.35}
.bd:not(.editing) .bd-tcard{cursor:pointer;touch-action:auto}
/* Collée en bas comme la barre d'actions (et par-dessus elle) : sur mobile, toucher une carte doit montrer
   ses actions sans faire défiler — sinon elles apparaissaient sous la navigation, hors de l'écran */
.bd-selbar{position:sticky;bottom:10px;z-index:6;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;margin:0 auto 10px;padding:8px 12px;border-radius:12px;
  background:linear-gradient(var(--tint),var(--tint)),var(--surface);border:1px solid var(--line);box-shadow:0 8px 24px #18241d26;width:fit-content;max-width:100%}
.bd-selbar.placing{outline:2px dashed var(--sel);outline-offset:2px}
.bd-hint{color:var(--muted);font-size:12px}
/* Mode édition */
.editing .bd-pocket{touch-action:none;cursor:grab}
.editing .bd-pocket.empty{background-image:repeating-linear-gradient(135deg,transparent 0 6px,color-mix(in srgb,var(--fg) 5%,transparent) 6px 7px)}
.bd-pocket.sel{outline:3px solid var(--sel)}
.bd-pocket.sel::before{content:"✓";position:absolute;z-index:2;top:4px;right:4px;width:20px;height:20px;border-radius:50%;background:var(--sel);color:var(--surface);font-size:12px;display:grid;place-items:center}
.bd-pocket.lifted{opacity:.35}
.bd-pocket.target{outline:3px dashed var(--gold);outline-offset:-2px;transform:scale(1.04)}
.bd-pocket.ghosty{background:color-mix(in srgb,var(--sel) 20%,var(--surface))}
.bd-dragging,.bd-dragging *{cursor:grabbing!important;user-select:none}
.bd-ghost{position:fixed;left:0;top:0;z-index:1000;pointer-events:none;aspect-ratio:63/88;border-radius:6px;overflow:hidden;box-shadow:0 18px 34px #0006;background:var(--surface)}
.bd-ghost img{width:100%;height:100%;object-fit:cover;display:block}
.bd-ghost .bd-miss{display:none}
.bd-count{position:absolute;top:6px;right:6px;background:var(--accent);color:var(--accent-ink);border-radius:999px;padding:1px 8px;font:700 13px var(--f-mono)}
.bd-h{position:absolute;z-index:3;background:var(--sel);opacity:.55;border-radius:4px;touch-action:none}
.bd-h:hover{opacity:1}
.h-r{right:-11px;top:20%;bottom:20%;width:6px;cursor:ew-resize}
.h-b{bottom:-11px;left:20%;right:20%;height:6px;cursor:ns-resize}
.h-c{right:-13px;bottom:-13px;width:14px;height:14px;border-radius:50%;cursor:nwse-resize;opacity:.8}
.bd-sizelabel{position:fixed;z-index:1000;pointer-events:none;background:var(--fg);color:var(--bg);padding:6px 10px;border-radius:8px;font-size:13px;box-shadow:0 6px 18px #0004}
/* Tourner les pages */
@keyframes bdflipnext{from{transform:rotateY(-14deg) translateX(14px);opacity:.4}}
@keyframes bdflipprev{from{transform:rotateY(14deg) translateX(-14px);opacity:.4}}
.flip-next .bd-page{animation:bdflipnext .32s cubic-bezier(.2,.75,.25,1);transform-origin:left center}
.flip-prev .bd-page{animation:bdflipprev .32s cubic-bezier(.2,.75,.25,1);transform-origin:right center}
/* Textures */
.pat-lin{background-image:repeating-linear-gradient(0deg,#0000000a 0 1px,transparent 1px 3px),repeating-linear-gradient(90deg,#0000000a 0 1px,transparent 1px 4px)!important}
.pat-pois{background-image:radial-gradient(#0000001a 1.5px,transparent 2px)!important;background-size:14px 14px!important}
.pat-carreaux{background-image:linear-gradient(#0000000f 1px,transparent 1px),linear-gradient(90deg,#0000000f 1px,transparent 1px)!important;background-size:16px 16px!important}
.pat-diagonales{background-image:repeating-linear-gradient(45deg,#00000010 0 2px,transparent 2px 10px)!important}
/* Dialogues du classeur */
.bd-choices{display:grid;gap:8px;margin:12px 0}
.bd-shared{max-width:560px;margin:24px auto;padding:20px;border:1px solid var(--line);border-radius:16px;background:var(--surface)}
.bd-shared h1{font:700 22px var(--f-display);margin:0 0 8px;overflow-wrap:anywhere}
.bd-shared-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}
.bd-shared-act .btn{min-height:44px;display:inline-flex;align-items:center}
.bd-shared-view{margin-top:18px}
.bd-shared-nav{display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:10px;font-size:14px}
.bd-shared-nav .btn{min-width:44px;min-height:44px;font-size:20px}
.bs-loose{display:grid;gap:4px;max-height:34vh;overflow:auto;margin:6px 0 10px;padding:6px 8px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)}
.bs-loose label{display:flex;align-items:center;gap:8px;min-height:36px;cursor:pointer}
.bd-choice{text-align:left;border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:12px 14px;display:grid;gap:2px}
.bd-choice:hover,.bd-choice[aria-pressed=true]{border-color:var(--sel)}
.bd-choice[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--sel)}
.bd-choice span{font-size:12px;color:var(--muted)}
.bp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:12px;max-height:65vh;overflow:auto;padding:4px;touch-action:none}
.bp-thumb{display:grid;gap:6px;border:2px solid transparent;background:none;border-radius:10px;padding:6px;font-size:11px;color:var(--muted)}
.bp-thumb.here{border-color:var(--line)}
.bp-thumb.target{border-color:var(--gold)}
.bp-thumb.lifted{opacity:.4}
.bp-mini{display:grid;grid-template-columns:repeat(var(--cols),1fr);gap:2px;padding:5px;background:var(--surface);border-radius:4px;box-shadow:0 3px 8px #18241d22}
.bp-mini i{aspect-ratio:63/88;border-radius:1px;background:color-mix(in srgb,var(--fg) 6%,transparent)}
.bp-mini i.own{background:var(--ok)}
.bp-mini i.miss{background:color-mix(in srgb,var(--fg) 20%,transparent)}
#bdDlg.bd-style{margin-right:0;margin-top:0;height:100%;max-height:100%;border-radius:16px 0 0 16px;max-width:min(400px,100vw);overflow:auto}
#bdDlg.bd-style::backdrop{background:#0000}
.bs-scope{margin-top:8px}
.bs-img{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.bs-img small{color:var(--muted)}
.bf-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:10px}
.bf-kpis>div{background:var(--surface-2);border-radius:12px;padding:10px 12px;display:grid}
.bf-kpis span{font-size:12px;color:var(--muted)}
.bf-kpis b{font:700 20px var(--f-mono)}
.bf-kpis small{font-size:11px;color:var(--muted)}
.bf-bar{height:6px;border-radius:3px;background:var(--slot);overflow:hidden;margin:12px 0}
.bf-bar i{display:block;height:100%;background:var(--ok)}
.bf-chart{margin:12px 0 0}
.bf-chart svg{width:100%;height:auto}
.bf-chart .line{fill:none;stroke:var(--ok);stroke-width:2}
.bf-chart .area{fill:color-mix(in srgb,var(--ok) 12%,transparent)}
.bf-chart circle{fill:var(--gold);stroke:var(--surface);stroke-width:1.5}
.bf-chart figcaption,.bf-nochart{font-size:11px;color:var(--muted)}
.bf-evos{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px}
.bf-evo{display:grid;border:1px solid var(--line);border-radius:12px;padding:8px 12px}
.bf-evo span,.bf-evo small{font-size:11px;color:var(--muted)}
.bf-evo b{font:700 17px var(--f-mono)}
.bf-evo.up b,.up{color:var(--ok)}
.bf-evo.down b,.down{color:var(--bad)}
.bf-inv{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.bf-inv input{width:120px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface);font-family:var(--f-mono)}
.bf-list{display:grid;grid-template-columns:auto 1fr;gap:6px 16px;margin:0}
.bf-list dt{color:var(--muted)}
.bf-list dd{margin:0}
.bf-rar{width:100%;border-collapse:collapse;font-size:13px}
.bf-rar th{text-align:left;font-weight:500}
.bf-rar td{text-align:right;font-family:var(--f-mono)}
.bf-rar tr+tr>*{border-top:1px solid var(--line)}
.bf-rar th,.bf-rar td{padding:5px 0}
.bf-note{font-size:11px;color:var(--muted);margin-top:16px}
@media (max-width:860px){
  .bw-s1,.bw-s3{grid-template-columns:minmax(0,1fr)}
  #bdDlg{padding:18px 14px}
  .bd-head{gap:10px}
  .bd-value{text-align:left}
  .bd-name{font-size:20px;flex-basis:calc(100% - 50px)}
  .bd-stage{padding:14px 4px 10px;gap:4px}
  .bd-nav{width:34px;height:34px;font-size:20px}
  .bd-page{width:100%;padding:8px 8px 4px}
  .bd-grid{gap:4px}
  .bd-bar,.bd-selbar{bottom:calc(78px + env(safe-area-inset-bottom))}
  /* Le bouton « Déplacer » se suffit : l'astuce (redite de l'aide sous le classeur) libère une ligne */
  .bd-selbar:not(.placing) .bd-hint{display:none}
  /* Texte masqué à l'œil mais lu par les lecteurs d'écran (display:none retirait le nom du bouton) */
  .bd-bar .btn span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}
  .bd-bar .btn .ico{margin:0}
  /* Libellé court visible sous l'icône (le libellé complet, masqué, reste le nom lu) ;
     « / "" » : texte décoratif, hors du nom accessible */
  .bd-bar .btn[data-short]{flex-direction:column;justify-content:center;gap:2px;min-width:52px;padding:4px 6px}
  .bd-bar .btn[data-short]::after{content:attr(data-short);content:attr(data-short) / "";font-size:10.5px;font-weight:600;line-height:1.1;white-space:nowrap}
  .bd-bar .btn.primary span{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;margin-left:6px}
  .bd-miss{font-size:8px;padding:0 4px}
  #bdDlg.bd-style{height:auto;max-height:75vh;margin:auto 0 0;border-radius:16px 16px 0 0;max-width:100vw}
}
@media (prefers-reduced-motion:reduce){.flip-next .bd-page,.flip-prev .bd-page,.bl-demo i{animation:none}}
`;

  /* ---------- Stockage (sauvegarde automatique, synchronisée avec le compte si connecté) ---------- */
  const store = {
    all() { return Object.values(binders || {}).map(B.normalize).filter(Boolean).sort((a, b) => a.created - b.created); },
    get(id) { const b = binders && binders[id]; return b ? B.normalize(b) : null; },
    save(b) { b.updated = Date.now(); binders = { ...binders, [b.id]: b }; LS.set("pk.binders", binders); shelvedChanged(); },
    remove(id) { const n = { ...binders }; delete n[id]; binders = n; LS.set("pk.binders", binders); oublierPage(id); shelvedChanged(); },
  };
  // Le résumé « N rangées en classeur · M à ranger » (index.html) suit chaque rangement
  function shelvedChanged() { if (typeof updateShelved === "function") updateShelved(); }
  // Page où chaque classeur a été laissé : rouvert (depuis « Classeurs » ou après un rechargement), il reprend là
  // (avocat : avant, toujours la page 1 — onze « › » pour revenir en page 12). Propre à cet appareil : ni synchro,
  // ni export (pas dans SYNC_KEYS, aucun tampon).
  const FACE_KEY = "pk.binderFace";
  const pagesLues = () => { const m = LS.get(FACE_KEY, {}); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; };
  function pageMemo(id) { const f = Object.prototype.hasOwnProperty.call(pagesLues(), id) ? pagesLues()[id] : 0; return Number.isInteger(f) && f > 0 ? f : 0; }
  function retenirPage(id, f) {
    if (!id || !Number.isInteger(f) || f < 0) return;
    const m = pagesLues();
    if (m[id] === f || (!f && !Object.prototype.hasOwnProperty.call(m, id))) return;   // rien de neuf : pas d'écriture
    const n = { ...m }; if (f) n[id] = f; else delete n[id];
    // Directement, sans LS.set : un simple marque-page ne doit jamais faire purger les caches hors ligne
    // (extensions, prix) quand la mémoire est pleine — au pire il n'est pas retenu (relecteur)
    try { localStorage.setItem(FACE_KEY, JSON.stringify(n)); } catch (e) {}
  }
  function oublierPage(id) { retenirPage(id, 0); }
  // Des cartes viennent d'être ajoutées à `b` à partir de la pochette `at` : il s'ouvrira sur elles (page retenue, et
  // posée tout de suite s'il est affiché) — ajout d'une extension, « Les ranger », « Déplacer », scan d'une page
  function ouvrirSur(b, at) {
    const face = Math.floor(at / B.perFace(b));
    retenirPage(b.id, face);
    if (ui.id === b.id) ui.face = face;
  }
  // Images personnelles et historique de valeur : sur cet appareil seulement (trop lourds pour la synchro)
  const imgKey = (id, scope) => `pk.binderImg.${id}.${scope}`;
  // Accès aux photos pour la logique pure (stockage plein : les caches réseau cèdent leur place, safeSet)
  const stockage = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { return C ? C.safeSet(localStorage, k, v) : (localStorage.setItem(k, v), true); } catch (e) { return false; } },
    remove: k => { try { localStorage.removeItem(k); } catch (e) { /* rien */ } },
  };
  const localImg = (id, scope) => { try { return localStorage.getItem(imgKey(id, scope)) || null; } catch (e) { return null; } };
  let hists = LS.get("pk.binderHist", {});

  /* ---------- Fiches des cartes (nom, image) ---------- */
  const meta = new Map();
  const learnedSets = new Set();
  function learn(cards, setName) {
    for (const c of cards || []) if (c && c.id) meta.set(c.id, { name: c.name, img: c.image || null, n: c.localId, set: c.subSet ? c.subSet.name : setName });
  }
  function learnFromCache(sid) {
    if (learnedSets.has(sid)) return true;
    for (const l of [lang, "en"]) {
      const c = LS.get(`pk.set.${l}.${sid}`, null);
      if (c && c.d && Array.isArray(c.d.cards)) { learn(c.d.cards.filter(x => !meta.has(x.id) || !meta.get(x.id).img), c.d.name); learnedSets.add(sid); }
    }
    return learnedSets.has(sid);
  }
  // Nom RÉEL d'une carte (fiche enregistrée ou extension apprise) — jamais le repli « Carte n° … » de l'affichage :
  // il deviendrait le nom enregistré d'une carte cochée hors ligne (relecteur, testeur)
  function nomConnu(id) {
    if (!meta.has(id)) learnFromCache(idSet(id));
    const n = (meta.get(id) || ownedMeta[id] || {}).name;
    return typeof n === "string" && n.trim() ? n : null;
  }
  function cardMeta(id) {
    const m = ownedMeta[id];
    if (m && m.img) return { name: m.name, img: m.img, n: m.n, set: m.set };
    if (!meta.has(id)) learnFromCache(idSet(id));
    return meta.get(id) || (m ? { name: m.name, img: m.img, n: m.n, set: m.set } : { name: "Carte n° " + id.slice(id.lastIndexOf("-") + 1), img: null, n: id.slice(id.lastIndexOf("-") + 1) });
  }
  // Charge en arrière-plan les extensions dont on ne connaît pas encore les cartes
  const fetching = new Set();
  function ensureMeta(b, onDone) {
    const lacking = B.allCards(b).filter(id => id && !(ownedMeta[id] && ownedMeta[id].img) && !meta.has(id));
    const need = [...new Set(lacking.map(idSet))].filter(sid => !learnFromCache(sid) && !fetching.has(sid));
    if (!need.length || navigator.onLine === false) return;
    need.forEach(sid => fetching.add(sid));
    Promise.all(need.map(sid => fetchSet(sid).then(s => { learn(s.cards, s.name); learnedSets.add(sid); }).catch(() => {})))
      .then(() => { need.forEach(sid => fetching.delete(sid)); onDone && onDone(); });
  }
  // Une extension complète, avec ses sous-extensions, dans l'ordre officiel
  async function loadSet(id) {
    if (PARENT_OF[id]) id = PARENT_OF[id];
    const set = await fetchSet(id);
    let cards = set.cards.map(c => ({ ...c }));
    const subs = SET_GROUPS[id] || [];
    for (const sid of subs) {
      try { const sub = await fetchSet(sid); cards = cards.concat(sub.cards.map(c => ({ ...c, sub: sid, subSet: { id: sub.id, name: sub.name } }))); }
      catch (e) { /* sous-extension indisponible */ }
    }
    const num = c => { const n = parseInt(c.localId, 10); return isNaN(n) ? 1e6 : n; };
    const subRank = c => (c.sub ? 1 + subs.indexOf(c.sub) : 0);
    cards.sort((a, b) => subRank(a) - subRank(b) || num(a) - num(b) || String(a.localId).localeCompare(String(b.localId)));
    learn(cards, set.name);
    return { id, name: set.name, official: (set.cardCount && set.cardCount.official) || 0, cards };
  }
  function allSets() {
    const out = [];
    for (const s of seriesData || []) for (const st of s.sets.slice().reverse()) if (!PARENT_OF[st.id]) out.push({ serie: s, set: st });
    return out;
  }

  /* ---------- Valorisation : contexte branché sur les prix de l'app ---------- */
  const ctx = {
    price: id => { const p = refPrice(id); return typeof p === "number" && p > 0 ? p : null; },
    qty: id => qty(id),
    conds: id => (owned[id] ? copyConds(id) : []),
    factor: c => C.conditionFactor(c),
    rarity: id => (prices[id] && prices[id].r) || null,
  };
  const pricedLine = s => s.unknownOwned ? `${plural(s.owned - s.unknownOwned, "carte estimée", "cartes estimées")} sur ${s.owned}` : "";
  function lastUpdate(b) {
    let t = 0;
    for (const id of new Set(B.allCards(b).filter(Boolean))) { const p = prices[id]; if (p && p.t > t) t = p.t; }
    return t ? new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : null;
  }

  /* ---------- Apparence ---------- */
  // Une image dans un attribut style="…" : entre apostrophes. Avec des guillemets, l'attribut était coupé et
  // ni la couverture ni le fond en photo ne s'affichaient jamais (trouvé par le testeur).
  // `&` aussi : dans un attribut HTML, « &#39; » redevient une apostrophe AVANT la lecture du CSS (testeur) ; \f :
  // fin de ligne en CSS.
  const cssUrl = u => "url('" + String(u).replace(/[&'"\\\n\r\f]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")) + "')";
  function coverStyle(b) {
    const img = localImg(b.id, "cover");
    const c = b.color || "#ae321f";
    const bg = img ? `center/cover no-repeat ${cssUrl(img)}` : c;
    const ink = /gradient/.test(c) ? "#fff" : B.inkOn(c);
    return `--bd-cover:${c};background:${bg};color:${ink}`;
  }
  function innerStyle(b, face) {
    const pb = face != null && b.pageBg ? b.pageBg[face] : null;
    const val = pb || b.bg;
    if (val === "img") { const img = localImg(b.id, pb ? "p" + face : "bg"); return img ? `background:center/cover no-repeat ${cssUrl(img)}` : ""; }
    return val ? `background:${val}` : "";
  }
  const patternClass = b => (b.pattern ? ` pat-${b.pattern}` : "");

  /* ---------- Rendu d'une pochette ---------- */
  function pocketHTML(id, state, k, opts) {
    const o = opts || {};
    if (!id) return `<div class="bd-pocket empty${o.sel && o.sel.has(k) ? " sel" : ""}" data-slot="${k}"${o.readonly ? ` role="img"` : ""} aria-label="Pochette vide"></div>`;
    const m = cardMeta(id);
    const own = state && state.own;
    const img = thumbHTML(id, m.img, m.name) || "";
    return `<div class="bd-pocket ${own ? "own" : "miss"}${o.sel && o.sel.has(k) ? " sel" : ""}" data-slot="${k}" data-id="${enc(id)}"
      ${o.readonly ? `role="img"` : `role="button" tabindex="0"`} aria-label="${enc(m.name)}${own ? "" : " (manquante)"}" title="${enc(m.name)}${m.n ? " · n° " + enc(m.n) : ""}${own ? "" : " — manquante"}">
      <span class="bd-ph">${enc(m.name)}<small>${m.n ? "n° " + enc(m.n) : ""}</small></span>${img}${own ? "" : `<span class="bd-miss">Manquante</span>`}</div>`;
  }
  function pageHTML(b, face, states, opts) {
    const o = opts || {};
    const n = B.perFace(b);
    const ids = b.slots.slice(face * n, (face + 1) * n);
    const st = states.slice(face * n, (face + 1) * n);
    const ps = B.stats(ids, o.ctx || ctx, st);   // o.ctx : classeur reçu, sans les prix de celui qui regarde
    const pockets = ids.map((id, i) => pocketHTML(id, st[i], face * n + i, o)).join("");
    const unk = ps.unknownOwned ? ` · ${ps.unknownOwned} sans estimation` : "";
    return `<section class="bd-page${patternClass(b)}" data-face="${face}" style="${innerStyle(b, face)};--cols:${b.cols};--rows:${b.rows}">
      <div class="bd-grid">${pockets}${o.handles ? `<span class="bd-h h-r" data-h="r" title="Tirer pour ajouter des colonnes"></span><span class="bd-h h-b" data-h="b" title="Tirer pour ajouter des lignes"></span><span class="bd-h h-c" data-h="c" title="Tirer pour changer les deux dimensions"></span>` : ""}</div>
      <footer class="bd-foot">Page ${face + 1} · ${ps.total ? `${ps.owned}/${ps.total} carte${ps.total > 1 ? "s" : ""}` : "vide"}${ps.owned && ps.priced ? " · " + eur(ps.value) : ""}${unk}</footer>
    </section>`;
  }

  /* ================= Page « Mes classeurs » ================= */
  function begin(kind) {
    try { view = kind; current = null; } catch (e) { /* globales absentes */ }
    try { renderSide(); } catch (e) { /* barre latérale pas prête */ }
  }
  // En tête des classeurs : seulement ce qu'il reste à ranger (les chiffres de la collection sont sur l'accueil)
  function summaryHTML(list) {
    const n = B.shelving(Object.keys(owned), list).loose.length;
    return n ? `<div class="bs"><span>${plural(n, "carte")} à ranger</span><button type="button" class="btn" data-act="shelve">Les ranger</button></div>` : "";
  }
  function bindSummary(root) {
    const shelve = root.querySelector("[data-act=shelve]");
    if (shelve) shelve.onclick = () => shelveDialog();
  }
  // Remis à jour sans redessiner la page ; rien ne bouge si le nombre n'a pas changé, pour ne pas perdre le focus
  function refreshSummary() {
    const el = document.querySelector(".bl #bsSlot");
    if (!el || location.hash !== "#classeurs") return;
    const html = summaryHTML(store.all());
    if (el.dataset.n === html) return;
    el.dataset.n = html; el.innerHTML = html;
    bindSummary(el);
  }
  function renderList() {
    const main = document.getElementById("main"); if (!main) return;
    begin("binders");
    const list = store.all();
    const tiles = list.map(b => {
      const s = B.stats(B.allCards(b), ctx);
      const cv = b.cover ? cardMeta(b.cover) : null;
      return `<a class="bl-item" href="#classeur-${enc(b.id)}" data-binder="${enc(b.id)}" aria-label="Ouvrir le classeur ${enc(b.name)}">
        <span class="bl-cover${patternClass(b)}" style="${coverStyle(b)}">
          <span class="bl-spine"></span>
          ${cv ? `<span class="bl-art">${thumbHTML(b.cover, cv.img, cv.name)}</span>` : ""}
          <span class="bl-name">${enc(b.name)}</span>
        </span>
        <span class="bl-meta"><b>${s.owned && s.priced ? eur(s.value) : "—"}</b><span>${s.owned}/${s.total} cartes · ${b.cols} × ${b.rows} · ${plural(B.faces(b), "face")}</span>
        <span class="bar${s.total && !s.missing ? " done" : ""}"><i style="width:${Math.round(s.progress * 100)}%"></i></span></span>
      </a>`;
    }).join("");
    main.innerHTML = `<div class="bl">
      <header class="bl-head">
        <h1>Mes classeurs</h1>
        <p class="bl-lead">Où sont rangées tes cartes, page par page. Un classeur ne change pas ce que tu possèdes.</p>
      </header>
      <div id="bsSlot"></div>
      ${list.length ? `<div class="bl-grid">${tiles}
        <button type="button" class="bl-new" data-act="new">${ICO.add}<span>Nouveau classeur</span></button></div>`
      : `<div class="bl-empty">
          <div class="bl-demo" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => `<i style="animation-delay:${i * 60}ms"></i>`).join("")}</div>
          <h2>Ton premier classeur en trois étapes</h2>
          <p>Choisis un format, ajoute une extension ou ta collection, et c'est rangé.</p>
          <button type="button" class="btn primary big" data-act="new">${ICO.add}Créer mon classeur</button>
        </div>`}
    </div>`;
    main.querySelectorAll("[data-act=new]").forEach(btn => btn.onclick = () => openWizard());
    refreshSummary();
    window.scrollTo({ top: 0 });
  }

  /* ================= Création en trois étapes ================= */
  let dlg = null;
  function getDlg() {
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "bdDlg";
    dlg.setAttribute("aria-labelledby", "bdDlgTitle");
    document.body.appendChild(dlg);
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("close", () => { dlg.className = ""; dlg.onclose2 && dlg.onclose2(); dlg.onclose2 = null; });
    return dlg;
  }
  function showDlg(cls, html) {
    const d = getDlg();
    d.className = cls || "";
    d.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>${html}`;
    d.querySelector(".close").onclick = () => d.close();
    if (!d.open) d.showModal();
    return d;
  }

  // Sélecteur de contenu, partagé par l'assistant et « Ajouter des cartes »
  function newContent(kind) { return { kind: kind || null, set: null, mode: "complete", picks: [], q: "", opts: { reserve: true, ownedFirst: false, newPage: true } }; }
  function ownedSorted() {
    const list = Object.keys(owned).map(id => ({ id, localId: (ownedMeta[id] && ownedMeta[id].n) || id.slice(id.lastIndexOf("-") + 1) }));
    return C.sortBySetThenNum(list, setRank).map(c => c.id);
  }
  function contentIds(c, per) {
    if (!c || !c.kind || c.kind === "empty") return [];
    if (c.kind === "set") {
      if (!c.set) return [];
      const base = B.setContent(c.set.cards, c.mode, isOwned, c.set.official);
      return B.arrange(base, { isOwned, reserve: c.mode === "owned" ? true : c.opts.reserve, ownedFirst: c.opts.ownedFirst });
    }
    if (c.kind === "collection") return B.arrange(ownedSorted(), { newPagePer: c.opts.newPage, per, groupOf: idSet });
    if (c.kind === "pick") { const p = new Set(c.picks); return ownedSorted().filter(id => p.has(id)); }
    return [];
  }
  function sourceOf(c) {
    if (!c || !c.kind) return { kind: "empty" };
    if (c.kind === "set" && c.set) return { kind: "set", setId: c.set.id, name: c.set.name, mode: c.mode };
    return { kind: c.kind };
  }
  const KINDS = {
    empty: ["Commencer avec un classeur vide", "Tu le rempliras plus tard, carte par carte.", `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="6" width="32" height="36" rx="3"/><path d="M14 6v36"/></svg>`],
    set: ["Ajouter une extension complète", "Dans l'ordre officiel, avec la place des manquantes.", `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M6 16 24 7l18 9-18 9z"/><path d="m6 24 18 9 18-9M6 32l18 9 18-9"/></svg>`],
    collection: ["Toutes mes cartes", "Toutes les cartes que tu possèdes, rangées par extension.", `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="8" y="12" width="18" height="26" rx="2" transform="rotate(-8 17 25)"/><rect x="22" y="10" width="18" height="26" rx="2" transform="rotate(8 31 23)"/></svg>`],
    pick: ["Choisir mes cartes", "Tu touches les cartes à ranger, une par une.", `<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="8" width="22" height="32" rx="2"/><path d="m24 30 5 5 10-12"/></svg>`],
  };
  function pickerHTML(c, kinds) {
    const tiles = kinds.map(k => `<button type="button" class="bw-kind" data-kind="${k}" aria-pressed="${c.kind === k}">${KINDS[k][2]}<b>${KINDS[k][0]}</b><span>${KINDS[k][1]}</span></button>`).join("");
    return `<div class="bw-kinds">${tiles}</div><div class="bw-sub" id="bwSub"></div>`;
  }
  const modesHTML = (set, actif, reserve) => {
    const modes = B.contentModes(set.cards, isOwned, set.official);
    return `<div class="bw-modes" role="radiogroup" aria-label="Cartes à ranger">${modes.map(m => `<button type="button" role="radio" class="bw-mode" data-mode="${m.mode}" aria-checked="${actif === m.mode}"${m.disabled ? " disabled" : ""}><b>${m.label}</b><span>${m.detail}</span></button>`).join("")}</div>
      ${reserve ? `<p class="bw-hint bw-res">Les cartes qui te manquent ont leur place réservée.</p>` : ""}`;
  };
  function subHTML(c, per) {
    if (c.kind === "set") {
      if (c.loading) return `<div class="loader"><span class="spin"></span>Chargement de l'extension…</div>`;
      if (!c.set) {
        const q = (c.q || "").trim().toLowerCase();
        const sets = allSets().filter(x => C.textMatches(q, x.set.name, x.set.id)).slice(0, 60);
        return `<label class="bw-search"><input type="search" id="bwSetQ" enterkeyhint="search" placeholder="Chercher une extension…" value="${enc(c.q)}" aria-label="Chercher une extension"></label>
          <div class="bw-sets">${sets.map(x => {
            const { n, total } = setProgress(x.set);
            return `<button type="button" class="bw-set" data-set="${enc(x.set.id)}">${setLogo(x.set, x.serie)}<span><b>${enc(x.set.name)}</b><small>${enc(x.serie.name)} · ${n}/${total}</small></span></button>`;
          }).join("") || `<p class="bw-none">Aucune extension trouvée.</p>`}</div>`;
      }
      const s = c.set;
      return `<div class="bw-chosen"><b>${enc(s.name)}</b><button type="button" class="linkbtn" data-act="reset-set">Changer d'extension</button></div>
        ${modesHTML(s, c.mode, c.mode !== "owned" && c.opts.reserve)}
        <details class="bw-more"><summary>Personnaliser le rangement</summary>
          <label class="bw-check"><input type="checkbox" data-opt="reserve"${c.opts.reserve ? " checked" : ""}${c.mode === "owned" ? " disabled" : ""}> Réserver la place des cartes manquantes</label>
          <label class="bw-check"><input type="checkbox" data-opt="ownedFirst"${c.opts.ownedFirst ? " checked" : ""}> Mes cartes d'abord, les manquantes à la fin</label>
        </details>`;
    }
    if (c.kind === "collection") {
      const n = Object.keys(owned).length;
      if (!n) return `<p class="bw-none">Tu n'as encore coché aucune carte. Commence par une extension ou un classeur vide.</p>`;
      return `<p class="bw-info">${plural(n, "carte possédée", "cartes possédées")}, rangées par extension puis par numéro.</p>
        <details class="bw-more"><summary>Personnaliser le rangement</summary>
          <label class="bw-check"><input type="checkbox" data-opt="newPage"${c.opts.newPage ? " checked" : ""}> Commencer chaque extension sur une nouvelle page</label>
        </details>`;
    }
    if (c.kind === "pick") {
      const all = ownedSorted();
      if (!all.length) return `<p class="bw-none">Tu n'as encore coché aucune carte.</p>`;
      const q = (c.q || "").trim().toLowerCase();
      const sel = new Set(c.picks);
      const shown = all.filter(id => { if (!q) return true; const m = cardMeta(id); return C.textMatches(q, m.name, m.set) || String(m.n) === q; }).slice(0, 240);
      return `<div class="bw-pickbar"><input type="search" id="bwPickQ" enterkeyhint="search" placeholder="Nom, extension ou numéro…" value="${enc(c.q)}" aria-label="Chercher dans mes cartes"><span>${plural(sel.size, "carte choisie", "cartes choisies")}</span></div>
        <div class="bw-picks">${shown.map(id => { const m = cardMeta(id); return `<button type="button" class="bw-pick" data-pick="${enc(id)}" aria-pressed="${sel.has(id)}" title="${enc(m.name)} · ${enc(m.set || "")}">${thumbHTML(id, m.img, m.name) || `<span class="bd-ph">${enc(m.name)}</span>`}<i>${ICO.check}</i></button>`; }).join("")}</div>`;
    }
    if (c.kind === "empty") return `<p class="bw-info">Un classeur tout neuf, prêt à accueillir tes cartes.</p>`;
    return "";
  }
  function bindPicker(root, c, per, onChange) {
    const sub = root.querySelector("#bwSub");
    const paint = () => { sub.innerHTML = subHTML(c, per); bindSub(); onChange(); };
    root.querySelectorAll(".bw-kind").forEach(t => t.onclick = () => {
      c.kind = t.dataset.kind; c.q = "";
      root.querySelectorAll(".bw-kind").forEach(x => x.setAttribute("aria-pressed", String(x === t)));
      paint();
    });
    function bindSub() {
      const q = sub.querySelector("#bwSetQ");
      if (q) q.oninput = () => { c.q = q.value; const pos = q.selectionStart; paint(); const n = sub.querySelector("#bwSetQ"); n.focus(); n.setSelectionRange(pos, pos); };
      sub.querySelectorAll(".bw-set").forEach(btn => btn.onclick = async () => {
        c.loading = true; paint();
        try { c.set = await loadSet(btn.dataset.set); }
        catch (e) { toast("Impossible de charger cette extension"); }
        c.loading = false; paint();
      });
      const rs = sub.querySelector("[data-act=reset-set]"); if (rs) rs.onclick = () => { c.set = null; paint(); };
      sub.querySelectorAll(".bw-mode").forEach(m => m.onclick = () => { c.mode = m.dataset.mode; paint(); });
      sub.querySelectorAll("[data-opt]").forEach(o => o.onchange = () => { c.opts[o.dataset.opt] = o.checked; const res = sub.querySelector(".bw-res"); if (res) res.hidden = !c.opts.reserve; onChange(); });
      const pq = sub.querySelector("#bwPickQ");
      if (pq) pq.oninput = () => { c.q = pq.value; const pos = pq.selectionStart; paint(); const n = sub.querySelector("#bwPickQ"); n.focus(); n.setSelectionRange(pos, pos); };
      sub.querySelectorAll(".bw-pick").forEach(p => p.onclick = () => {
        const id = p.dataset.pick, i = c.picks.indexOf(id);
        if (i >= 0) c.picks.splice(i, 1); else c.picks.push(id);
        p.setAttribute("aria-pressed", String(i < 0));
        const lab = sub.querySelector(".bw-pickbar span"); if (lab) lab.textContent = plural(c.picks.length, "carte choisie", "cartes choisies");
        onChange();
      });
      if (c.kind === "set" && c.set && c.set.cards.some(x => !priceFresh(x.id))) {
        // Prix des cartes de l'extension pour annoncer la valeur et le budget (en arrière-plan)
        const ids = c.set.cards.map(x => x.id).filter(id => !priceFresh(id));
        if (!c.pricing && navigator.onLine !== false) { c.pricing = true; priceQueue(ids, false, (id, done) => { if (done % 12 === 0 || done === ids.length) onChange(); }).then(onChange).catch(() => {}); }
      }
    }
    paint();
  }

  // Aperçu « réaliste » d'un classeur ouvert (deux faces)
  function miniBinder(w) {
    const per = w.cols * w.rows;
    const ids = w.preview || [];
    const face = f => `<div class="bw-face" style="--cols:${w.cols};--rows:${w.rows};${w.bg ? "background:" + w.bg : ""}">${Array.from({ length: per }, (_, i) => {
      const id = ids[f * per + i];
      if (!id) return `<i></i>`;
      const m = cardMeta(id);
      return `<i class="${owned[id] ? "own" : "miss"}">${per <= 30 ? (thumbHTML(id, m.img, "") || "") : ""}</i>`;
    }).join("")}</div>`;
    return `<div class="bw-book" style="--bd-cover:${/gradient/.test(w.color) ? "#555" : w.color}"><div class="bw-cover-edge" style="background:${w.color}"></div>${face(0)}${face(1)}</div>`;
  }

  function openWizard(pre) {
    const p = pre || {};
    const w = { step: p.step || 1, cols: 3, rows: 3, sheets: 10, duplex: true, autoFit: false, gridMax: 6,
      content: p.content || newContent(null), name: "", nameEdited: false, color: B.PALETTES[0].cover, bg: B.PALETTES[0].bg, cover: null, target: p.target || null };
    const d = showDlg("bw", `<h2 id="bdDlgTitle" class="bw-title" tabindex="-1"></h2>
      <ol class="bw-steps">${["Format", "Contenu", "Personnalisation"].map((s, i) => `<li><button type="button" data-step="${i + 1}"><b>${i + 1}</b>${s}</button></li>`).join("")}</ol>
      <div class="bw-body" id="bwBody"></div>
      <div class="bw-foot" id="bwFoot"></div>`);
    d.querySelectorAll("[data-step]").forEach(s => s.onclick = () => go(+s.dataset.step));
    // Changer d'étape : la fenêtre repart du haut et le focus va au titre, qui annonce l'étape. (Un simple redessin,
    // couleur choisie…, ne passe pas par ici : la position ne bouge pas.)
    function go(step) {
      w.step = step; paint();
      d.scrollTop = 0; d.querySelector("#bwBody").scrollTop = 0;
      d.querySelector("#bdDlgTitle").focus({ preventScroll: true });
    }
    const draft = () => {
      const per = w.cols * w.rows;
      const content = contentIds(w.content, per);
      const b = B.create({ cols: w.cols, rows: w.rows, sheets: w.sheets, duplex: w.duplex, autoFit: w.autoFit, content, name: w.name, color: w.color, bg: w.bg, cover: w.cover, source: sourceOf(w.content) });
      return { b, content };
    };
    const autoName = () => { if (!w.nameEdited) w.name = B.autoName(sourceOf(w.content)); };
    function paint() {
      autoName();
      d.querySelectorAll("[data-step]").forEach(s => s.setAttribute("aria-current", String(+s.dataset.step === w.step)));
      d.querySelector("#bdDlgTitle").innerHTML = `${["Format du classeur", "Contenu du classeur", "Personnaliser"][w.step - 1]} <small>Étape ${w.step} sur 3${w.step === 3 ? " · facultative" : ""}</small>`;
      const body = d.querySelector("#bwBody"), foot = d.querySelector("#bwFoot");
      if (w.step === 1) { body.innerHTML = step1HTML(w); bindStep1(body, w, () => updateStep1(body, w)); updateStep1(body, w); }
      if (w.step === 2) { body.innerHTML = `<div class="bw-s2">${pickerHTML(w.content, ["empty", "set", "collection", "pick"])}<p class="bw-split" id="bwSplit"></p></div>`; bindPicker(body, w.content, w.cols * w.rows, () => updateSplit()); }
      if (w.step === 3) { body.innerHTML = step3HTML(w, draft()); bindStep3(body, w, () => { const keep = document.activeElement && document.activeElement.id; paint(); if (keep === "bwName") { const n = d.querySelector("#bwName"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }); }
      foot.innerHTML = (w.step > 1 ? `<button type="button" class="btn" data-go="${w.step - 1}">Retour</button>` : `<span></span>`)
        + `<span class="bw-cap" id="bwCap"></span>`
        + (w.step === 1 ? `<button type="button" class="btn primary" data-go="2">Suivant : le contenu</button>`
          : w.step === 2 ? `<span class="bw-go"><button type="button" class="btn" data-go="3">Personnaliser</button><button type="button" class="btn primary" data-act="create">Créer mon classeur</button></span>`
          : `<button type="button" class="btn primary" data-act="create">Créer mon classeur</button>`);
      foot.querySelectorAll("[data-go]").forEach(g => g.onclick = () => go(+g.dataset.go));
      foot.querySelector("[data-act=create]") && (foot.querySelector("[data-act=create]").onclick = create);
      updateCap();
    }
    function updateCap() {
      const cap = d.querySelector("#bwCap"); if (!cap) return;
      const { b } = draft();
      cap.textContent = `${b.cols} × ${b.rows} · ${plural(b.sheets, "feuille")}${b.duplex ? " recto-verso" : ""} · ${plural(B.capacity(b), "emplacement")}`;
    }
    function updateSplit() {
      const el = d.querySelector("#bwSplit"); if (!el) return;
      const { b, content } = draft();
      const n = content.filter(Boolean).length;
      if (!n) { el.innerHTML = w.content.kind === "empty" ? `Classeur vide : ${plural(B.capacity(b), "emplacement disponible", "emplacements disponibles")}.` : ""; updateCap(); return; }
      const st = B.stats(content.filter(Boolean), ctx);
      const empty = B.create({ cols: w.cols, rows: w.rows, sheets: w.sheets, duplex: w.duplex, content: [] });
      const faces = B.facesFor(content.length, w.cols, w.rows), libres = B.capacity(empty) - content.length;
      el.innerHTML = `<b>Répartition :</b> ${plural(n, "carte")} sur ${plural(faces, "face")} de ${w.cols * w.rows}${w.autoFit ? ` · ${plural(b.sheets, "feuille")} (nombre adapté automatiquement)`
        : libres >= 0 ? ` · classeur de ${plural(B.faces(empty), "face")}, ${libres > 1 ? `${libres} places libres` : libres ? "1 place libre" : "plein"}` : ` · ${B.fitMessage(content.length, empty)}`}
        <span class="bw-money">${st.owned} possédée${st.owned > 1 ? "s" : ""}${st.priced ? ` · valeur actuelle ${eur(st.value)}` : ""}${st.missing ? ` · ${st.missing} manquante${st.missing > 1 ? "s" : ""}${st.budget ? ` · ${st.unknownMissing ? "sous-total connu pour terminer" : "budget pour terminer"} ${eur(st.budget)}` : ""}${st.unknownMissing ? ` (${st.unknownMissing} sans estimation)` : ""}` : ""}</span>`;
      updateCap();
    }
    function create() {
      const { b } = draft();
      if (!b.name.trim()) b.name = B.autoName(b.source);
      store.save(b);
      d.close();
      toast(`Classeur « ${b.name} » créé`);
      location.hash = "classeur-" + b.id;
    }
    paint();
  }

  function step1HTML(w) {
    const presets = B.PRESETS.map(p => `<button type="button" class="bw-preset" data-c="${p.cols}" data-r="${p.rows}" aria-pressed="${w.cols === p.cols && w.rows === p.rows}" title="${p.cols} × ${p.rows}">
      <span class="bw-pv" style="--cols:${p.cols};--rows:${p.rows}">${"<i></i>".repeat(p.cols * p.rows)}</span><b>${p.cols} × ${p.rows}</b><small>${p.label}</small></button>`).join("");
    return `<div class="bw-s1">
      <div class="bw-left">
        <h3>Choisis ton format</h3>
        <p class="bw-hint">${FINE ? "Survole et clique" : "Touche la grille"} (ou fais glisser) pour choisir les colonnes et les lignes d'une face.</p>
        <div class="bw-gridpick" id="bwGrid" role="grid" tabindex="0" aria-label="Dimensions d'une face : flèches pour ajuster"></div>
        <div class="bw-gridtools"><span class="bw-dims" id="bwDims" aria-live="polite"></span>
          <button type="button" class="linkbtn" id="bwGrow">Agrandir la grille</button></div>
        <div class="bw-presets">${presets}</div>
      </div>
      <div class="bw-right">
        <div id="bwMini"></div>
        <div class="bw-field">
          <span class="bw-lab" id="bwSheetsLab">Nombre de feuilles</span>
          <div class="bw-stepper" role="group" aria-labelledby="bwSheetsLab">
            <button type="button" class="btn" data-sh="-1" aria-label="Une feuille de moins">−</button>
            <input type="range" id="bwSheetsR" min="1" max="100" value="${w.sheets}" aria-label="Nombre de feuilles">
            <button type="button" class="btn" data-sh="1" aria-label="Une feuille de plus">+</button>
            <input type="number" id="bwSheetsN" min="1" max="${B.MAX_SHEETS}" value="${w.sheets}" inputmode="numeric" aria-label="Nombre de feuilles (saisie)">
          </div>
        </div>
        <label class="bw-switch"><input type="checkbox" id="bwDuplex" role="switch"${w.duplex ? " checked" : ""}><span></span>Recto-verso</label>
        <label class="bw-switch"><input type="checkbox" id="bwAuto" role="switch"${w.autoFit ? " checked" : ""}><span></span>Adapter automatiquement le nombre de pages à mes cartes</label>
        <p class="bw-total" id="bwTotal" aria-live="polite"></p>
      </div>
    </div>`;
  }
  function bindStep1(body, w, update) {
    const grid = body.querySelector("#bwGrid");
    let hover = null, dragging = false;
    const drawGrid = () => {
      grid.style.setProperty("--n", w.gridMax);
      grid.innerHTML = Array.from({ length: w.gridMax * w.gridMax }, (_, i) => {
        const c = i % w.gridMax + 1, r = Math.floor(i / w.gridMax) + 1;
        return `<span class="bw-cell" data-c="${c}" data-r="${r}" role="gridcell"></span>`;
      }).join("");
      paintCells();
    };
    const paintCells = () => {
      const hc = hover ? hover[0] : 0, hr = hover ? hover[1] : 0;
      grid.querySelectorAll(".bw-cell").forEach(el => {
        const c = +el.dataset.c, r = +el.dataset.r;
        el.classList.toggle("on", c <= w.cols && r <= w.rows);
        el.classList.toggle("hov", !!hover && c <= hc && r <= hr);
      });
      const [c, r] = hover || [w.cols, w.rows];
      body.querySelector("#bwDims").textContent = B.formatLine(c, r);
    };
    const cellAt = e => { const el = document.elementFromPoint(e.clientX, e.clientY); return el && el.classList && el.classList.contains("bw-cell") && grid.contains(el) ? [+el.dataset.c, +el.dataset.r] : null; };
    const pick = (c, r) => { w.cols = c; w.rows = r; if (c >= w.gridMax - 1 || r >= w.gridMax - 1) { w.gridMax = Math.min(B.MAX_COLS, w.gridMax + 1); drawGrid(); } update(); paintCells(); };
    grid.addEventListener("pointerdown", e => { const at = cellAt(e); if (!at) return; e.preventDefault(); dragging = true; grid.setPointerCapture(e.pointerId); pick(...at); });
    grid.addEventListener("pointermove", e => {
      const at = cellAt(e);
      if (dragging && at) { pick(...at); return; }
      if (e.pointerType === "mouse") { hover = at; paintCells(); }
    });
    grid.addEventListener("pointerup", () => { dragging = false; });
    grid.addEventListener("pointercancel", () => { dragging = false; });
    grid.addEventListener("pointerleave", () => { hover = null; paintCells(); });
    grid.addEventListener("keydown", e => {
      const k = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
      if (!k) return;
      e.preventDefault();
      pick(Math.max(1, Math.min(B.MAX_COLS, w.cols + k[0])), Math.max(1, Math.min(B.MAX_ROWS, w.rows + k[1])));
    });
    body.querySelector("#bwGrow").onclick = () => { w.gridMax = Math.min(B.MAX_COLS, w.gridMax + 2); drawGrid(); };
    body.querySelectorAll(".bw-preset").forEach(p => p.onclick = () => {
      body.querySelectorAll(".bw-preset").forEach(x => x.setAttribute("aria-pressed", String(x === p)));
      pick(+p.dataset.c, +p.dataset.r);
    });
    const setSheets = v => { w.sheets = Math.max(1, Math.min(B.MAX_SHEETS, Math.round(+v) || 1)); update(); };
    body.querySelectorAll("[data-sh]").forEach(b => b.onclick = () => setSheets(w.sheets + +b.dataset.sh));
    body.querySelector("#bwSheetsR").oninput = e => setSheets(e.target.value);
    body.querySelector("#bwSheetsN").onchange = e => setSheets(e.target.value);
    body.querySelector("#bwDuplex").onchange = e => { w.duplex = e.target.checked; update(); };
    body.querySelector("#bwAuto").onchange = e => { w.autoFit = e.target.checked; update(); };
    drawGrid();
  }
  function updateStep1(body, w) {
    const cap = w.cols * w.rows * w.sheets * (w.duplex ? 2 : 1);
    body.querySelector("#bwSheetsR").value = Math.min(100, w.sheets);
    body.querySelector("#bwSheetsN").value = w.sheets;
    ["#bwSheetsR", "#bwSheetsN", "[data-sh='-1']", "[data-sh='1']"].forEach(s => { body.querySelector(s).disabled = w.autoFit; });
    body.querySelector("#bwTotal").innerHTML = w.autoFit
      ? `<b>${w.cols} × ${w.rows}</b> · ${w.cols * w.rows} cartes par face${w.duplex ? " · recto-verso" : ""}<br>Le nombre de feuilles sera calculé selon le contenu choisi.`
      : `<b>${w.cols} × ${w.rows}</b> · ${plural(w.sheets, "feuille")} · recto-verso ${w.duplex ? "activé" : "désactivé"}<br><strong>${plural(cap, "emplacement disponible", "emplacements disponibles")}</strong>`;
    body.querySelector("#bwMini").innerHTML = miniBinder({ cols: w.cols, rows: w.rows, color: w.color, bg: w.bg });
    body.querySelectorAll(".bw-preset").forEach(x => x.setAttribute("aria-pressed", String(+x.dataset.c === w.cols && +x.dataset.r === w.rows)));
    const cap2 = body.closest("dialog") && body.closest("dialog").querySelector("#bwCap");
    if (cap2) cap2.textContent = w.autoFit ? `${w.cols} × ${w.rows} · feuilles adaptées au contenu` : `${w.cols} × ${w.rows} · ${plural(w.sheets, "feuille")}${w.duplex ? " recto-verso" : ""} · ${plural(cap, "emplacement")}`;
  }
  function step3HTML(w, dr) {
    const b = dr.b;
    const ownedIds = [...new Set(b.slots.filter(id => id && owned[id]))].slice(0, 24);
    const firstIds = [...new Set(b.slots.filter(Boolean))].slice(0, 24);
    const choices = ownedIds.length ? ownedIds : firstIds;
    const cv = w.cover ? cardMeta(w.cover) : null;
    return `<div class="bw-s3">
      <div class="bw-left">
        <div class="bw-cover${patternClass(b)}" style="${coverStyle({ ...b, id: "_draft" })}">
          <span class="bl-spine"></span>
          ${cv ? `<span class="bl-art">${thumbHTML(w.cover, cv.img, cv.name)}</span>` : ""}
          <input class="bw-name" id="bwName" value="${enc(w.name)}" maxlength="60" aria-label="Nom du classeur" spellcheck="false">
          <small>Touche le nom pour le modifier</small>
        </div>
        ${miniBinder({ cols: b.cols, rows: b.rows, color: w.color, bg: w.bg, preview: b.slots })}
      </div>
      <div class="bw-right">
        <h3>Couverture · ${B.colorName(w.color)}</h3>
        <div class="bw-swatches">${B.SWATCHES.map(c => `<button type="button" class="sw" data-color="${c}" style="background:${c};color:${B.inkOn(c)}" title="${B.colorName(c)}" aria-label="${B.colorName(c)}" aria-pressed="${w.color === c}"></button>`).join("")}
          <label class="sw sw-custom" title="Couleur personnalisée"><input type="color" id="bwColor" value="${/^#/.test(w.color) ? w.color : "#ae321f"}" aria-label="Couleur personnalisée"></label></div>
        <h3>Palette</h3>
        <div class="bw-palettes">${B.PALETTES.map(p => `<button type="button" class="pal" data-pal="${p.id}" aria-pressed="${w.color === p.cover && w.bg === p.bg}"><i style="background:${p.cover}"></i><i style="background:${p.bg}"></i>${p.name}</button>`).join("")}</div>
        <h3>Fond des pages · ${B.colorName(w.bg)}</h3>
        <div class="bw-swatches">${["#f3efe4", "#ffffff", "#e4efe8", "#e2eef0", "#eee8f6", "#1b2430", "#2a2a2a"].map(c => `<button type="button" class="sw" data-bg="${c}" style="background:${c};color:${B.inkOn(c)}" title="${B.colorName(c)}" aria-label="Fond ${B.colorName(c)}" aria-pressed="${w.bg === c}"></button>`).join("")}</div>
        <h3>Illustration de couverture</h3>
        ${choices.length ? `<div class="bw-covers"><button type="button" class="bw-cv${w.cover ? "" : " on"}" data-cover="">Aucune</button>${choices.map(id => { const m = cardMeta(id); return `<button type="button" class="bw-cv${w.cover === id ? " on" : ""}" data-cover="${enc(id)}" title="${enc(m.name)}">${thumbHTML(id, m.img, m.name) || enc(m.name)}</button>`; }).join("")}</div>`
          : `<p class="bw-none">Ajoute des cartes pour choisir une illustration.</p>`}
      </div>
    </div>`;
  }
  function bindStep3(body, w, repaint) {
    const name = body.querySelector("#bwName");
    name.oninput = () => { w.name = name.value; w.nameEdited = true; };
    body.querySelectorAll("[data-color]").forEach(s => s.onclick = () => { w.color = s.dataset.color; repaint(); });
    body.querySelector("#bwColor").oninput = e => { w.color = e.target.value; const cv = body.querySelector(".bw-cover"); cv.style.background = w.color; cv.style.color = B.inkOn(w.color); };
    body.querySelector("#bwColor").onchange = repaint;
    body.querySelectorAll("[data-pal]").forEach(s => s.onclick = () => { const p = B.PALETTES.find(x => x.id === s.dataset.pal); w.color = p.cover; w.bg = p.bg; repaint(); });
    body.querySelectorAll("[data-bg]").forEach(s => s.onclick = () => { w.bg = s.dataset.bg; repaint(); });
    body.querySelectorAll("[data-cover]").forEach(s => s.onclick = () => { w.cover = s.dataset.cover || null; repaint(); });
  }

  /* ================= Classeur ouvert ================= */
  // place : la sélection attend qu'on touche sa pochette d'arrivée (déplacement sans glisser, au doigt)
  const ui = { id: null, face: 0, edit: false, sel: new Set(), undo: [], pricing: null, trayPick: null, place: false };
  function snapshot(b) { ui.undo = B.pushUndo(ui.undo, b, 60); }
  // Cartes ajoutées depuis une autre page (ranger, ajouter une extension, scan) au classeur dont « Annuler »
  // garde la pile : une étape de plus, sinon annuler un geste d'avant ferait disparaître ces cartes.
  function avantAjout(b) { if (ui.id === b.id) snapshot(store.get(b.id) || b); }
  function commit(b, msg) { store.save(b); render(); if (msg) toast(msg); }

  function recordHist(b) {
    const st = B.slotStates(B.allCards(b), ctx);
    const cards = {};
    for (const s of st) if (s && s.own) { const e = cards[s.id] || (cards[s.id] = [ctx.price(s.id), 0]); e[1]++; }
    // Relu à chaque fois : un import (ici ou dans un autre onglet) a pu l'enrichir — l'ancien ne doit pas le réécrire
    hists = LS.get("pk.binderHist", {});
    if (!Object.keys(cards).length && !hists[b.id]) return;
    const prev = hists[b.id] && hists[b.id].snap;
    const sig = JSON.stringify(cards);
    if (prev && prev.d === C.localDay() && recordHist.sig === b.id + sig) return;
    recordHist.sig = b.id + sig;
    hists = { ...hists, [b.id]: B.record(hists[b.id], C.localDay(), cards) };
    LS.set("pk.binderHist", hists);
  }
  // Le classeur est-il encore à l'écran ? `ui.id` reste posé quand on part (Précédent, extension) : seul, il
  // laissait un rendu d'arrière-plan (prix, fiches) redessiner le classeur par-dessus la page suivante (testeur).
  const affiche = id => ui.id === id && decodeURIComponent(location.hash.slice(1)) === "classeur-" + id;
  // Prix des cartes du classeur : chargés en arrière-plan (possédées d'abord), une fois par jour
  function autoPrice(b) {
    if (ui.pricing === b.id || navigator.onLine === false) return;
    const uniq = [...new Set(B.allCards(b).filter(Boolean))].filter(id => !priceFresh(id));
    if (!uniq.length) return;
    uniq.sort((x, y) => (owned[y] ? 1 : 0) - (owned[x] ? 1 : 0));
    ui.pricing = b.id;
    let t = 0;
    const refresh = () => { clearTimeout(t); t = setTimeout(() => { if (affiche(b.id) && !drag) render(true); }, 500); };
    priceQueue(uniq, false, refresh, () => !affiche(b.id)).then(() => { ui.pricing = null; refresh(); }).catch(() => { ui.pricing = null; });
  }

  function openBinder(id) {
    const b = store.get(id);
    const main = document.getElementById("main"); if (!main) return;
    if (!b) { main.innerHTML = `<div class="error">Ce classeur n'existe plus. <a href="#classeurs">Voir mes classeurs</a></div>`; return; }
    if (ui.id !== id) { ui.id = id; ui.face = pageMemo(id); ui.edit = false; ui.sel = new Set(); ui.undo = []; ui.place = false; }
    begin("binder");
    render();
    window.scrollTo({ top: 0 });
    ensureMeta(b, () => { if (affiche(id)) render(true); });
    autoPrice(b);
  }

  // Renommage en cours : un rendu d'arrière-plan (prix qui arrivent, synchro, autre onglet) retirerait
  // le champ en pleine saisie — erreur DOM et nom à moitié tapé enregistré. Il attend la fin de la saisie.
  let renaming = false;
  function render(soft) {
    if (soft && renaming && document.getElementById("bdNameIn")) return;
    // Le mode « Déplacer » vit avec la sélection : vidée par n'importe quel chemin (bac, glisser,
    // retrait…), il s'arrête aussi — sinon la sélection suivante repartirait en déplacement.
    if (!ui.sel.size) ui.place = false;
    const b = store.get(ui.id);
    const main = document.getElementById("main");
    if (!b || !main) return;
    const two = wide();
    const f = B.faces(b);
    ui.face = Math.max(0, Math.min(f - 1, ui.face));
    retenirPage(b.id, ui.face);
    const spread = B.spreadOf(ui.face, two).filter(x => x < f);
    // Le bac compte dans la valeur et la progression : une carte mise de côté reste dans le classeur
    const stAll = B.slotStates(B.allCards(b), ctx);
    const st = stAll.slice(0, b.slots.length), trayStates = stAll.slice(b.slots.length);
    const all = B.stats(B.allCards(b), ctx, stAll);
    const others = store.all().filter(x => x.id !== b.id);
    const hints = B.hints(b, ctx, { elsewhere: B.elsewhere(b, others), max: 2 });
    recordHist(b);
    const prevFocus = soft && document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.slot : null;
    const sx = window.scrollY;
    main.innerHTML = `<div class="bd${ui.edit ? " editing" : ""}">
      <header class="bd-head">
        <a class="bd-back" href="#classeurs" aria-label="Mes classeurs">‹</a>
        <h1 class="bd-name">${enc(b.name)}</h1>
        <button type="button" class="bd-value" data-act="finance" title="Voir les statistiques financières">
          <b>${all.owned && all.priced ? eur(all.value) : all.owned ? "Prix à charger" : "0,00 €"}</b>
          <span>valeur actuelle${all.unknownOwned && all.priced ? ` · ${pricedLine(all)}` : ""}</span>
        </button>
        <div class="bd-prog" title="${all.missing} manquante${all.missing > 1 ? "s" : ""}"><span><b>${all.owned}</b> / ${all.total} cartes</span><span class="bar${all.total && !all.missing ? " done" : ""}"><i style="width:${Math.round(all.progress * 100)}%"></i></span></div>
        <div class="bd-tools">
          <button type="button" class="btn icon" data-act="style" title="Personnaliser les couleurs" aria-label="Personnaliser les couleurs">${ICO.palette}</button>
          <button type="button" class="btn icon" data-act="share" title="Partager" aria-label="Partager">${ICO.share}</button>
          <div class="bd-menu"><button type="button" class="btn icon" data-act="more" aria-haspopup="true" aria-expanded="false" title="Plus d'options" aria-label="Plus d'options">${ICO.more}</button>
            <div class="bd-pop" hidden>
              <button type="button" data-act="rename">Renommer</button>
              <button type="button" data-act="format">Modifier le format</button>
              <button type="button" data-act="invested">Montant investi</button>
              <button type="button" data-act="print">Imprimer les manquantes</button>
              <button type="button" data-act="dup">Dupliquer</button>
              <button type="button" data-act="delete" class="danger">Supprimer le classeur</button>
            </div></div>
        </div>
      </header>
      ${hints.length ? `<ul class="bd-hints">${hints.map(h => `<li${h.page != null ? ` data-go="${h.page}" role="button" tabindex="0"` : ""}>${enc(h.text)}</li>`).join("")}</ul>` : ""}
      <div class="bd-stage" style="${innerStyle(b)}">
        <button type="button" class="bd-nav prev" data-nav="-1" aria-label="Pages précédentes"${spread[0] === 0 ? " disabled" : ""}>‹</button>
        <div class="bd-spread${spread.length > 1 ? " two" : ""}" id="bdSpread" style="--ratio:${b.cols * 63 / (b.rows * 88)}">
          ${spread.map((face, i) => pageHTML(b, face, st, { sel: ui.sel, handles: ui.edit && i === 0 })).join(`<span class="bd-ring" aria-hidden="true"></span>`)}
        </div>
        <button type="button" class="bd-nav next" data-nav="1" aria-label="Pages suivantes"${spread[spread.length - 1] >= f - 1 ? " disabled" : ""}>›</button>
        ${trayHTML(b, trayStates)}
      </div>
      <p class="bd-where">${spread.length > 1 ? `Pages ${spread[0] + 1}–${spread[1] + 1}` : `Page ${spread[0] + 1}`} sur ${f}</p>
      ${ui.edit && ui.sel.size && ui.place ? `<div class="bd-selbar placing" role="toolbar" aria-label="Déplacement en cours">
        <b>${plural(ui.sel.size, "carte à déplacer", "cartes à déplacer")}</b>
        <span class="bd-hint" role="status">Touche la pochette d'arrivée${ui.sel.size > 1 ? " (la première carte s'y place, les suivantes à la suite)" : " : si elle est occupée, les deux cartes s'échangent"}.</span>
        <button type="button" class="btn" data-act="sel-place-cancel">Annuler le déplacement</button>
      </div>` : ui.edit && ui.sel.size ? `<div class="bd-selbar" role="toolbar" aria-label="Cartes sélectionnées">
        <b>${plural(ui.sel.size, "carte sélectionnée", "cartes sélectionnées")}</b>
        <span class="bd-hint">Glisse-les où tu veux, ou touche « Déplacer »</span>
        <button type="button" class="btn primary" data-act="sel-place">Déplacer</button>
        <button type="button" class="btn" data-act="sel-tray">Mettre de côté</button>
        <button type="button" class="btn" data-act="sel-move">Vers un autre classeur</button>
        <button type="button" class="btn" data-act="sel-remove">Retirer du classeur</button>
        <button type="button" class="btn" data-act="sel-clear">Désélectionner</button>
      </div>` : ""}
      <nav class="bd-bar" aria-label="Actions du classeur">
        ${ui.edit ? `
        <button type="button" class="btn" data-act="add" data-short="Ajouter">${ICO.add}<span>Ajouter des cartes</span></button>
        <button type="button" class="btn" data-act="fill" data-short="Remplir">${ICO.magic}<span>Remplir automatiquement</span></button>
        <button type="button" class="btn" data-act="reorg" data-short="Trier">${ICO.sort}<span>Réorganiser</span></button>
        <button type="button" class="btn" data-act="pages" data-short="Pages">${ICO.pages}<span>Voir les pages</span></button>
        <button type="button" class="btn" data-act="undo" data-short="Annuler"${ui.undo.length ? "" : " disabled"}>${ICO.undo}<span>Annuler</span></button>
        <button type="button" class="btn primary" data-act="done">${ICO.check}<span>Terminé</span></button>`
        : `<button type="button" class="btn" data-act="pages" data-short="Pages">${ICO.pages}<span>Voir les pages</span></button>
        <button type="button" class="btn primary" data-act="edit">${ICO.edit}<span>Modifier le classeur</span></button>`}
      </nav>
      ${ui.edit ? `<p class="bd-tip">Fais glisser une carte pour la déplacer ou l'échanger avec une autre — ou touche-la, puis « Déplacer » et la pochette d'arrivée. Touche des cartes pour en sélectionner plusieurs. Tire les poignées de la grille pour changer le format.</p>` : ""}
    </div>`;
    bind(main.querySelector(".bd"), b);
    if (soft) { window.scrollTo({ top: sx }); if (prevFocus) { const el = main.querySelector(`[data-slot="${prevFocus}"]`); if (el) el.focus({ preventScroll: true }); } }
  }

  function turn(dir) {
    const b = store.get(ui.id); if (!b) return;
    const step = wide() ? 2 : 1;
    const next = Math.max(0, Math.min(B.faces(b) - 1, ui.face + dir * step));
    if (B.spreadOf(next, wide())[0] === B.spreadOf(ui.face, wide())[0]) return false;
    ui.face = next;
    render(true);
    const sp = document.getElementById("bdSpread");
    if (sp && !REDUCE) { sp.classList.add(dir > 0 ? "flip-next" : "flip-prev"); }
    return true;
  }

  function bind(root, b) {
    root.querySelectorAll("[data-nav]").forEach(n => n.onclick = () => turn(+n.dataset.nav));
    root.querySelectorAll(".bd-hints [data-go]").forEach(h => h.onclick = h.onkeydown = e => {
      if (e.type === "keydown" && e.key !== "Enter") return;
      ui.face = +h.dataset.go; render(true);
    });
    const pop = root.querySelector(".bd-pop"), moreBtn = root.querySelector("[data-act=more]");
    root.addEventListener("click", e => {
      const a = e.target.closest("[data-act]");
      if (!a) { if (pop && !pop.hidden && !e.target.closest(".bd-menu")) { pop.hidden = true; moreBtn.setAttribute("aria-expanded", "false"); } return; }
      const act = a.dataset.act;
      if (act === "more") { pop.hidden = !pop.hidden; a.setAttribute("aria-expanded", String(!pop.hidden)); return; }
      if (pop) pop.hidden = true;
      actions[act] && actions[act](store.get(ui.id), a);
    });
    bindSpread(root.querySelector(".bd-stage"));
    // Ouvrir la fiche d'une carte (consultation), au clavier aussi
    root.querySelector(".bd-stage").addEventListener("keydown", e => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const t = e.target.closest(".bd-tcard");
      if (t && ui.edit) { e.preventDefault(); pickTray(+t.dataset.t); return; }
      const p = e.target.closest(".bd-pocket[data-slot]");
      if (!p || (!p.dataset.id && ui.trayPick == null && !(ui.place && ui.sel.size))) return;
      e.preventDefault();
      if (ui.edit) tapPocket(+p.dataset.slot); else openFiche(p.dataset.id);
    });
    // Déposer une extension sur le classeur ouvert
    const stage = root.querySelector(".bd-stage");
    stage.addEventListener("dragover", e => { if (hasSetDrag(e)) { e.preventDefault(); stage.classList.add("drop"); } });
    stage.addEventListener("dragleave", () => stage.classList.remove("drop"));
    stage.addEventListener("drop", e => { const sid = setFromDrag(e); stage.classList.remove("drop"); if (sid) { e.preventDefault(); addSetDialog(sid, ui.id); } });
  }
  function toggleSel(k) {
    if (ui.sel.has(k)) ui.sel.delete(k); else ui.sel.add(k);
    render(true);
  }
  // Toucher une pochette en mode édition : si une carte du bac est choisie, elle s'y place ; sinon sélection
  function tapPocket(k) {
    if (ui.trayPick != null) { placeFromTray(ui.trayPick, k); return; }
    if (ui.place && ui.sel.size) { placeSelection(k); return; }
    toggleSel(k);
  }
  // Déplacement au toucher (sans glisser) : même règle que le glisser-déposer — une carte s'échange
  // avec celle de la pochette visée ; plusieurs cartes se placent à la suite (B.moveMany). Annulable.
  function placeSelection(k) {
    const b = store.get(ui.id), sel = [...ui.sel].sort((x, y) => x - y);
    ui.place = false;
    if (!b || !sel.length || (sel.length === 1 && sel[0] === k)) { render(true); return; }
    snapshot(b);
    const next = sel.length > 1 ? B.moveMany(b.slots, sel, k) : B.swap(b.slots, sel[0], k);
    if (next.every((x, i) => x === b.slots[i])) { ui.undo.pop(); toast("Pas assez de place à partir d'ici"); render(true); return; }
    b.slots = next; ui.sel = new Set();
    store.save(b); render(true);
    toast(`${plural(sel.length, "carte déplacée", "cartes déplacées")} page ${Math.floor(k / B.perFace(b)) + 1}`);
  }
  function pickTray(t) {
    ui.trayPick = ui.trayPick === t ? null : t;
    ui.sel = new Set(); ui.place = false;
    render(true);
  }
  function placeFromTray(t, slot) {
    const b = store.get(ui.id);
    if (!b || t < 0 || t >= b.tray.length) return;
    snapshot(b);
    ui.trayPick = null; ui.sel = new Set();
    const name = cardMeta(b.tray[t]).name;
    store.save(B.fromTray(b, t, slot));
    render(true);
    toast(`${name} rangée page ${Math.floor(slot / B.perFace(b)) + 1}`);
  }
  function putInTray(idx) {
    const b = store.get(ui.id);
    const keep = idx.filter(i => b.slots[i]);
    if (!keep.length) return;
    if (b.tray.length + keep.length > B.MAX_TRAY) { toast(`Le bac est plein (${B.MAX_TRAY} cartes au plus) : range d'abord des cartes dans les pochettes`); render(true); return; }
    snapshot(b);
    ui.sel = new Set(); ui.trayPick = null;
    store.save(B.toTray(b, keep));
    render(true);
    toast(`${plural(keep.length, "carte mise", "cartes mises")} de côté : tourne les pages, puis glisse-${keep.length > 1 ? "les" : "la"} à sa place`);
  }
  // Bac « Mis de côté » : sous le classeur, toujours visible pendant qu'on tourne les pages
  function trayHTML(b, states) {
    const tray = b.tray || [];
    if (!ui.edit && !tray.length) return "";
    const cards = tray.map((id, t) => {
      const m = cardMeta(id), own = states[t] && states[t].own;
      return `<div class="bd-tcard${own ? "" : " miss"}${ui.trayPick === t ? " pick" : ""}" data-t="${t}" data-id="${enc(id)}"${ui.edit ? ` role="button" tabindex="0" aria-pressed="${ui.trayPick === t}"` : ""}
        aria-label="${enc(m.name)} (mise de côté)" title="${enc(m.name)}"><span class="bd-ph">${enc(m.name)}</span>${thumbHTML(id, m.img, m.name) || ""}</div>`;
    }).join("");
    const help = !ui.edit ? "Passe en mode « Modifier » pour les ranger."
      : ui.trayPick != null ? "Touche une pochette pour y placer la carte choisie."
      : tray.length ? "Glisse une carte d'ici vers sa pochette, ou touche-la puis touche la pochette."
      : "Pour emmener une carte loin : glisse-la ici, tourne les pages, puis glisse-la à sa place.";
    return `<div class="bd-tray${tray.length ? "" : " empty"}" data-tray aria-label="Cartes mises de côté">
      <div class="bd-tray-head"><b>Mis de côté${tray.length ? ` (${tray.length})` : ""}</b><span>${help}</span>${ui.edit && tray.length ? `<button type="button" class="linkbtn" data-act="tray-all">Tout ranger dans les pochettes libres</button>` : ""}</div>
      <div class="bd-tray-cards">${cards}</div>
    </div>`;
  }
  // Fiche d'une carte : on passe d'une carte à l'autre du classeur (ordre des pochettes) ou du bac « Mis de côté » ;
  // au retour, on signale si la carte (désormais possédée) termine une page
  function openFiche(id, deBac) {
    const b = store.get(ui.id);
    const before = b ? pageDone(b) : null;
    const suite = b ? [...new Set((deBac ? b.tray || [] : b.slots).filter(Boolean))] : [];
    // Même seule dans le classeur, la carte garde le nom que le classeur connaît (fiche provisoire hors ligne)
    openCard(id, suite.includes(id) ? { suite, noms: Object.fromEntries(suite.map(x => [x, nomConnu(x)]).filter(([, n]) => n)) } : {});
    const d = document.getElementById("dlg");
    d.addEventListener("close", () => {
      if (ui.id !== (b && b.id) || !location.hash.startsWith("#classeur-")) return;
      const nb = store.get(ui.id), vue = ficheFermee;
      // Après avoir défilé : le classeur s'ouvre à la page de la dernière carte vue, et le focus y revient
      const k = !deBac && vue && vue !== id && nb ? nb.slots.indexOf(vue) : -1;
      if (k >= 0) ui.face = Math.floor(k / B.perFace(nb));
      render(true);
      if (k >= 0) { const p = document.querySelector(`.bd-pocket[data-slot="${k}"]`); if (p) { p.focus({ preventScroll: true }); p.scrollIntoView({ block: "nearest" }); } }
      if (!nb || !before) return;
      const after = pageDone(nb);
      const done = after.findIndex((x, i) => x && !before[i]);
      if (done >= 0) toast(`Cette nouvelle carte complète ta page ${done + 1} !`);
    }, { once: true });
  }
  function pageDone(b) {
    const st = B.slotStates(b.slots, ctx), n = B.perFace(b);
    return Array.from({ length: B.faces(b) }, (_, i) => { const s = st.slice(i * n, (i + 1) * n).filter(Boolean); return s.length > 0 && s.every(x => x.own); });
  }

  /* ---------- Glisser-déposer, balayage, poignées de redimensionnement ---------- */
  let drag = null;
  function bindSpread(stage) {
    let swipe = null;
    stage.addEventListener("pointerdown", e => {
      if (e.button > 0) return;
      const h = e.target.closest(".bd-h");
      if (h && ui.edit) { startResize(e, h.dataset.h, stage.querySelector("#bdSpread")); return; }
      const tc = e.target.closest(".bd-tcard");
      const p = tc ? null : e.target.closest(".bd-pocket");
      if (ui.edit && (p || tc)) {
        if (e.pointerType !== "mouse") e.preventDefault();
        drag = { x: e.clientX, y: e.clientY, from: p ? +p.dataset.slot : -1, fromTray: tc ? +tc.dataset.t : null,
          id: (p || tc).dataset.id || null, el: p || tc, on: false, pointer: e.pointerId, over: null, overTray: false, turnT: 0 };
        // Écoute sur le document : le glisser continue même quand la page tourne (le classeur est redessiné)
        document.addEventListener("pointermove", dragMove);
        document.addEventListener("pointerup", dragEnd);
        document.addEventListener("pointercancel", dragEnd);
        return;
      }
      swipe = { x: e.clientX, y: e.clientY, p };
    });
    // Consultation : balayage pour tourner les pages, toucher pour ouvrir la fiche
    stage.addEventListener("pointerup", e => {
      if (ui.edit || !swipe) return;
      const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y, s = swipe; swipe = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) { turn(dx < 0 ? 1 : -1); return; }
      if (Math.hypot(dx, dy) < 8 && s.p && s.p.dataset.id) openFiche(s.p.dataset.id);
      else if (Math.hypot(dx, dy) < 8 && !s.p) { const tc = e.target.closest && e.target.closest(".bd-tcard"); if (tc) openFiche(tc.dataset.id, true); }
    });
  }
  function dragMove(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (!drag.id || Math.hypot(dx, dy) < 7) return;
      drag.on = true;
      if (drag.fromTray != null) ui.sel = new Set();
      else if (!ui.sel.has(drag.from)) ui.sel = new Set([drag.from]);
      ui.trayPick = null;
      const n = Math.max(1, ui.sel.size);
      const g = document.createElement("div");
      g.className = "bd-ghost";
      g.innerHTML = drag.el.innerHTML + (n > 1 ? `<b class="bd-count">${n}</b>` : "");
      g.style.width = drag.el.offsetWidth + "px";
      document.body.appendChild(g);
      drag.ghost = g;
      document.body.classList.add("bd-dragging");
      drag.el.classList.add("lifted");
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX - drag.ghost.offsetWidth / 2}px,${e.clientY - drag.ghost.offsetHeight * 0.6}px) rotate(-3deg)`;
    drag.cx = e.clientX; drag.cy = e.clientY;
    // Près du bord de l'écran, la page défile toute seule : le bac reste atteignable pendant le glisser
    const edge = 80, h = window.innerHeight;
    drag.vy = e.clientY > h - edge ? Math.ceil((e.clientY - h + edge) / 5) : e.clientY < edge ? -Math.ceil((edge - e.clientY) / 5) : 0;
    if (drag.vy && !drag.raf) drag.raf = requestAnimationFrame(autoScroll);
    aim(e.clientX, e.clientY);
  }
  function autoScroll() {
    if (!drag || !drag.vy) { if (drag) drag.raf = 0; return; }
    window.scrollBy(0, drag.vy);
    aim(drag.cx, drag.cy);
    drag.raf = requestAnimationFrame(autoScroll);
  }
  // Repère la cible sous le doigt : pochette, bac ou flèche de page
  function aim(x, y) {
    const under = document.elementFromPoint(x, y);
    const tray = under && under.closest && under.closest(".bd-tray");
    const pocket = !tray && under && under.closest && under.closest(".bd-pocket[data-slot]");
    const nav = under && under.closest && under.closest(".bd-nav:not([disabled])");
    $$(".bd-pocket.target,.bd-tray.target").forEach(x => x.classList.remove("target"));
    if (pocket) pocket.classList.add("target");
    if (tray && drag.fromTray == null) tray.classList.add("target");
    drag.over = pocket ? +pocket.dataset.slot : null;
    drag.overTray = !!tray;
    // Survoler une flèche tourne la page : on peut emmener une carte d'une page à l'autre
    if (nav && !drag.turnT) drag.turnT = setTimeout(() => { if (!drag) return; drag.turnT = 0; turn(+nav.dataset.nav); const s = drag.fromTray != null ? $m(`.bd-tcard[data-t="${drag.fromTray}"]`) : $$(".bd-pocket[data-slot]").find(x => +x.dataset.slot === drag.from); if (s) s.classList.add("lifted"); }, 550);
    if (!nav && drag.turnT) { clearTimeout(drag.turnT); drag.turnT = 0; }
  }
  function dragEnd(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const d = drag; drag = null;
    document.removeEventListener("pointermove", dragMove);
    document.removeEventListener("pointerup", dragEnd);
    document.removeEventListener("pointercancel", dragEnd);
    clearTimeout(d.turnT);
    if (d.raf) cancelAnimationFrame(d.raf);
    if (d.ghost) d.ghost.remove();
    document.body.classList.remove("bd-dragging");
    if (!d.on) { if (e.type === "pointerup") { if (d.fromTray != null) pickTray(d.fromTray); else tapPocket(d.from); } return; }
    if (e.type === "pointercancel") { render(true); return; }
    // Vers le bac : mettre de côté (la sélection entière si la carte en fait partie)
    if (d.overTray && d.fromTray == null) { putInTray(ui.sel.size ? [...ui.sel] : [d.from]); return; }
    // Depuis le bac : placer dans la pochette visée
    if (d.fromTray != null) { if (d.over != null) placeFromTray(d.fromTray, d.over); else render(true); return; }
    if (d.over == null || d.over === d.from) { render(true); return; }
    const b = store.get(ui.id);
    const sel = [...ui.sel].sort((x, y) => x - y);
    snapshot(b);
    if (sel.length > 1) {
      const next = B.moveMany(b.slots, sel, d.over);
      if (next.every((x, i) => x === b.slots[i])) { ui.undo.pop(); toast("Pas assez de place à partir d'ici"); render(true); return; }
      b.slots = next;
    } else b.slots = B.swap(b.slots, d.from, d.over);
    ui.sel = new Set();
    store.save(b); render(true);
  }

  function startResize(e, kind, spread) {
    e.preventDefault();
    const b = store.get(ui.id);
    const grid = spread.querySelector(".bd-grid");
    const pocket = grid.querySelector(".bd-pocket");
    const pw = pocket ? pocket.offsetWidth + 6 : 60, ph = pocket ? pocket.offsetHeight + 6 : 84;
    const x0 = e.clientX, y0 = e.clientY;
    let cols = b.cols, rows = b.rows;
    const label = document.createElement("div");
    label.className = "bd-sizelabel";
    document.body.appendChild(label);
    const page = grid.closest(".bd-page");
    const preview = () => {
      const r = B.resize(b, cols, rows, "keep").binder;
      page.style.setProperty("--cols", cols); page.style.setProperty("--rows", rows);
      grid.innerHTML = B.page(r, Math.min(ui.face, B.faces(r) - 1)).map((id, i) => `<div class="bd-pocket ${id ? "ghosty" : "empty"}">${id ? `<span class="bd-ph">${enc(cardMeta(id).name)}</span>${thumbHTML(id, cardMeta(id).img, "") || ""}` : ""}</div>`).join("")
        + `<span class="bd-h h-r"></span><span class="bd-h h-b"></span><span class="bd-h h-c"></span>`;
      label.innerHTML = `<b>${cols} × ${rows}</b> · ${cols * rows} cartes par face · ${plural(B.capacity(r), "emplacement")}`;
    };
    const move = ev => {
      const dc = kind === "b" ? 0 : Math.round((ev.clientX - x0) / pw), dr = kind === "r" ? 0 : Math.round((ev.clientY - y0) / ph);
      const c = Math.max(1, Math.min(B.MAX_COLS, b.cols + dc)), r = Math.max(1, Math.min(B.MAX_ROWS, b.rows + dr));
      label.style.left = ev.clientX + 14 + "px"; label.style.top = ev.clientY + 14 + "px";
      if (c !== cols || r !== rows) { cols = c; rows = r; preview(); }
    };
    const up = () => {
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
      label.remove();
      if (cols === b.cols && rows === b.rows) { render(true); return; }
      confirmResize(b, cols, rows);
    };
    preview();
    label.style.left = e.clientX + 14 + "px"; label.style.top = e.clientY + 14 + "px";
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }
  function confirmResize(b, cols, rows) {
    const keep = B.resize(b, cols, rows, "keep"), reorg = B.resize(b, cols, rows, "reorg");
    const more = r => r.addedSheets ? ` ${plural(r.addedSheets, "feuille")} ${r.addedSheets > 1 ? "seront ajoutées" : "sera ajoutée"}.` : "";
    const d = showDlg("bd-small", `<h2 id="bdDlgTitle">Nouveau format : ${cols} × ${rows}</h2>
      <p>${B.formatLine(cols, rows)} · ${plural(B.capacity(keep.binder), "emplacement")}. Aucune carte ne sera perdue.</p>
      <div class="bd-choices">
        <button type="button" class="bd-choice" data-m="keep"><b>Conserver l'ordre actuel</b><span>Les cartes et les pochettes vides gardent leur ordre.${more(keep)}</span></button>
        <button type="button" class="bd-choice" data-m="reorg"><b>Réorganiser automatiquement</b><span>Les cartes se suivent, sans pochette vide entre elles.${more(reorg)}</span></button>
        <button type="button" class="bd-choice" data-m="cancel"><b>Annuler</b><span>Garder le format ${b.cols} × ${b.rows}.</span></button>
      </div>`);
    d.onclose2 = () => render(true);
    d.querySelectorAll("[data-m]").forEach(x => x.onclick = () => {
      const m = x.dataset.m;
      d.onclose2 = null;
      d.close();
      if (m === "cancel") { render(true); return; }
      snapshot(b);
      const r = m === "keep" ? keep : reorg;
      ui.sel = new Set();
      commit(r.binder, r.addedSheets ? `Format ${cols} × ${rows} · ${plural(r.addedSheets, "feuille ajoutée", "feuilles ajoutées")}` : `Format ${cols} × ${rows}`);
    });
  }

  /* ---------- Actions ---------- */
  const actions = {
    edit() { ui.edit = true; render(true); },
    done(b) {
      if (b.tray && b.tray.length) { trayDoneDialog(b); return; }
      ui.edit = false; ui.sel = new Set(); ui.trayPick = null; ui.place = false; render(true);
    },
    "sel-tray"() { putInTray([...ui.sel]); },
    "tray-all"(b) {
      snapshot(b);
      const n = b.tray.length;
      ui.trayPick = null;
      commit(B.emptyTray(b), `${plural(n, "carte rangée", "cartes rangées")} dans les pochettes libres`);
    },
    undo() {
      const r = B.popUndo(ui.undo, store.get(ui.id));
      if (!r.state) return;
      const renvoi = r.state._renvoi; delete r.state._renvoi;
      // Un déplacement de page annulé : ses photos refont le chemin inverse (avant la sauvegarde ; refusé → rien)
      const pages = r.state._pages; delete r.state._pages;
      if (pages && !B.movePhotos(stockage, ui.id, B.faces(r.state), pages.to, pages.from)) { toast("Stockage plein : annulation impossible", 4000); return; }
      // … et ses couleurs de page aussi, à partir de l'état ACTUEL : une photo ou une couleur posée depuis le déplacement
      // (sans instantané) revient avec sa page au lieu d'être masquée par l'ancienne couleur (relecteur)
      if (pages) r.state.pageBg = B.movePageBg((store.get(ui.id) || {}).pageBg, B.faces(r.state), pages.to, pages.from);
      ui.undo = r.stack; ui.sel = new Set();
      store.save(B.normalize(r.state));
      let msg = "Modification annulée";
      const cible = renvoi && store.get(renvoi.to);
      if (cible) {
        const back = B.undoAppend(cible, renvoi.at, renvoi.ids, renvoi.sheets);
        const n = cible.slots.filter(Boolean).length - back.slots.filter(Boolean).length;
        // Un « Nouveau classeur » créé par ce geste et resté vide disparaît ; il est gardé s'il a reçu autre chose
        if (renvoi.created && B.isEmpty(back)) store.remove(cible.id);
        else if (n) store.save(B.normalize(back));   // rien à retirer : le classeur cible n'est pas réécrit
        // Le classeur cible retrouve la page où on l'avait laissé (le déplacement l'avait mise sur les cartes déplacées,
        // désormais reparties — testeur : il s'ouvrait sur une page vide)
        if (!renvoi.created && Number.isInteger(renvoi.face)) retenirPage(cible.id, renvoi.face);
        if (n) msg = `Déplacement annulé : ${plural(n, "carte revenue", "cartes revenues")} de « ${cible.name} »`;
      }
      render(true); toast(msg);
    },
    finance(b) { financeDialog(b); },
    style(b) { styleDialog(b); },
    pages(b) { pagesDialog(b); },
    add(b) { addDialog(b); },
    share(b) { share(b); },
    "sel-clear"() { ui.sel = new Set(); ui.trayPick = null; ui.place = false; render(true); },
    "sel-place"() { ui.place = true; ui.trayPick = null; render(true); },
    "sel-place-cancel"() { ui.place = false; render(true); },
    "sel-remove"(b) {
      snapshot(b);
      const n = ui.sel.size;
      ui.sel.forEach(k => { b.slots[k] = null; });
      ui.sel = new Set();
      commit(b, `${plural(n, "carte retirée", "cartes retirées")} du classeur (ta collection ne change pas)`);
    },
    "sel-move"(b) { moveToOther(b); },
    fill(b) {
      // Range les cartes possédées des extensions déjà présentes qui n'y sont pas encore, dans l'ordre officiel
      const sets = new Set(B.allCards(b).filter(Boolean).map(idSet));
      const have = new Set(B.allCards(b).filter(Boolean));
      const add = ownedSorted().filter(id => !have.has(id) && (sets.size ? sets.has(idSet(id)) : true));
      if (!add.length) { toast(sets.size ? "Rien à ajouter : toutes tes cartes de ces extensions sont déjà rangées" : "Aucune carte à ranger"); return; }
      snapshot(b);
      const p = B.append(b, add);
      commit({ ...b, slots: p.slots, sheets: p.sheets }, `${plural(add.length, "carte rangée", "cartes rangées")}${p.addedSheets ? ` · ${plural(p.addedSheets, "feuille ajoutée", "feuilles ajoutées")}` : ""}`);
    },
    reorg(b) {
      snapshot(b);
      const list = b.slots.filter(Boolean).map(id => ({ id, localId: cardMeta(id).n || id.slice(id.lastIndexOf("-") + 1) }));
      const sorted = C.sortBySetThenNum(list, setRank).map(c => c.id);
      commit(B.shrinkToFit({ ...b, slots: B.fit(sorted, b.slots.length) }), "Classeur réorganisé dans l'ordre officiel — « Annuler » pour revenir en arrière");
    },
    rename(b) {
      const h = document.querySelector(".bd-name"); if (!h) return;
      h.outerHTML = `<input class="bd-name bd-name-in" id="bdNameIn" value="${enc(b.name)}" maxlength="60" aria-label="Nom du classeur">`;
      const inp = document.getElementById("bdNameIn");
      inp.focus(); inp.select();
      renaming = true;
      // Une seule fin : Entrée ou perte du focus enregistrent, Échap annule. Le rendu qui suit retire le
      // champ, ce qui déclenche « blur » : sans le drapeau, la fin repartait (erreur, ou Échap enregistrait).
      // Classeur supprimé ou renommé ailleurs pendant la saisie (synchro, autre onglet) : on n'écrit que
      // si le nom a vraiment été changé ici, et jamais dans un classeur qui n'existe plus.
      const initial = inp.value;
      let fini = false;
      const done = ok => {
        if (fini) return; fini = true; renaming = false;
        const x = store.get(b.id), v = B.cutText(inp.value.trim(), 60);
        if (ok && x && v && v !== initial.trim()) store.save({ ...x, name: v });
        // On a pu quitter la page, champ ouvert (bouton retour) : ne pas redessiner le classeur par-dessus
        if (location.hash === "#classeur-" + b.id) render(true);
      };
      inp.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) done(true); if (e.key === "Escape") { e.preventDefault(); done(false); } };
      inp.onblur = () => done(true);
    },
    format(b) { formatDialog(b); },
    invested(b) { financeDialog(b, true); },
    print(b) {
      if (!window.PrintUI) return;
      const ids = [...new Set(B.allCards(b).filter(id => id && !owned[id]))];
      if (!ids.length) { toast("Aucune carte manquante dans ce classeur"); return; }
      const cards = ids.map(id => { const m = cardMeta(id); return { id, name: m.name, localId: m.n, image: m.img }; });
      PrintUI.open({ dlg: document.getElementById("dlg"), set: { id: b.id, name: b.name }, cards, total: "", setName: b.name, imgOf, fbImg, lang, toast, track: window.track });
    },
    dup(b) {
      const c = { ...JSON.parse(JSON.stringify(b)), id: B.newId(), name: B.cutText(b.name + " (copie)", 60), created: Date.now() };
      store.save(c);
      // Les photos (couverture, fond, pages) suivent la copie ; stockage plein : la copie est gardée, et on le dit
      let manque = 0;
      try {
        const cles = B.imageKeys(Object.keys(localStorage), b.id), pre = "pk.binderImg." + b.id + ".";
        for (const k of cles) {
          const v = localStorage.getItem(k);
          if (v != null && !C.safeSet(localStorage, "pk.binderImg." + c.id + "." + k.slice(pre.length), v)) manque++;
        }
      } catch (e) { manque++; }
      toast(manque ? "Classeur dupliqué, mais pas toutes ses images : le stockage de l'appareil est plein" : "Classeur dupliqué", manque ? 5000 : undefined);
      location.hash = "classeur-" + c.id;
    },
    delete(b) {
      let q = `Supprimer le classeur « ${b.name} » ? Tes cartes restent dans ta collection.`;
      try { q = B.questionSuppression(b, Object.keys(localStorage), stockage.get); } catch (e) { /* texte de base */ }
      if (!confirm(q)) return;
      store.remove(b.id);
      try { B.imageKeys(Object.keys(localStorage), b.id).forEach(k => localStorage.removeItem(k)); } catch (e) { /* rien */ }
      toast("Classeur supprimé"); location.hash = "classeurs";
    },
  };

  // « Terminé » alors que des cartes attendent dans le bac : on propose de les ranger, sans rien imposer
  function trayDoneDialog(b) {
    const n = b.tray.length;
    const d = showDlg("bd-small", `<h2 id="bdDlgTitle">${plural(n, "carte est", "cartes sont")} encore de côté</h2>
      <p>Elles font toujours partie du classeur et ne seront pas perdues.</p>
      <div class="bd-choices">
        <button type="button" class="bd-choice" data-td="place"><b>Les ranger dans les pochettes libres</b><span>À la première place vide, page après page.</span></button>
        <button type="button" class="bd-choice" data-td="keep"><b>Les garder de côté</b><span>Tu pourras les ranger plus tard en mode « Modifier ».</span></button>
        <button type="button" class="bd-choice" data-td="back"><b>Continuer à modifier</b><span>Pour les placer toi-même.</span></button>
      </div>`);
    d.querySelectorAll("[data-td]").forEach(x => x.onclick = () => {
      const m = x.dataset.td;
      d.close();
      if (m === "back") return;
      if (m === "place") { const cur = store.get(b.id); snapshot(cur); store.save(B.emptyTray(cur)); }
      ui.edit = false; ui.sel = new Set(); ui.trayPick = null; ui.place = false; render(true);
    });
  }

  // Le résumé s'accompagne d'un lien qui CONTIENT le classeur (fragment #voir-…, jamais envoyé à un
  // serveur) : la personne qui l'ouvre voit un aperçu et peut en ajouter une copie à ses classeurs.
  async function share(b) {
    // Comme le lien : les cartes rangées dans les pages, sans le bac (avant : 2/3 annoncé, 1/2 à l'arrivée)
    const s = B.stats(b.slots.filter(Boolean), ctx);
    const text = `${b.name} — ${s.owned}/${s.total} cartes${s.priced ? ` · valeur estimée ${eur(s.value)}` : ""} (Pokéclat)`;
    const url = location.href.split("#")[0] + "#voir-" + await packShare(b);
    // Dit ce que le lien révèle : les cartes rangées, et lesquelles tu possèdes (rien d'autre)
    const note = "il montre les cartes du classeur et celles que tu possèdes";
    if (navigator.share) navigator.share({ title: b.name, text, url }).then(() => toast(`Lien partagé : ${note}`), () => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(`${text}\n${url}`).then(() => toast(`Lien copié : ${note}`), () => toast(text));
    else toast(text);
  }

  /* ---------- Partage par lien ---------- */
  const MAX_SHARE = 256 * 1024;   // octets décompressés au plus : un lien piégé ne peut pas saturer la mémoire
  async function packShare(b) {
    const json = new TextEncoder().encode(JSON.stringify(B.shareData(b, (id) => !!owned[id])));
    if (typeof CompressionStream === "function") {
      try {
        const z = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer();
        return "z" + B.toB64u(new Uint8Array(z));
      } catch (e) { /* repli : lien non compressé */ }
    }
    return "j" + B.toB64u(json);
  }
  async function unpackShare(code) {
    const bytes = B.fromB64u(code.slice(1));
    if (!bytes || !bytes.length) return null;
    let raw = bytes;
    if (code[0] === "z") {
      if (typeof DecompressionStream !== "function") return null;
      try {
        const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
        const parts = []; let size = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > MAX_SHARE) { reader.cancel().catch(() => {}); return null; }
          parts.push(value);
        }
        raw = new Uint8Array(size); let off = 0;
        for (const p of parts) { raw.set(p, off); off += p.length; }
      } catch (e) { return null; }
    } else if (code[0] !== "j" || raw.length > MAX_SHARE) return null;
    try { return B.fromShare(JSON.parse(new TextDecoder().decode(raw)), B.newId()); } catch (e) { return null; }
  }
  async function openShared(code) {
    const main = document.getElementById("main"); if (!main) return;
    begin("binder"); ui.id = null;
    main.innerHTML = `<div class="bd-shared"><p class="sub">Ouverture du classeur partagé…</p></div>`;
    const got = await unpackShare(code);
    if (location.hash.slice(1) !== "voir-" + code) return;   // l'utilisateur est déjà ailleurs
    if (!got) {
      main.innerHTML = `<div class="error" role="alert">Ce lien de classeur est incomplet ou abîmé. Demande à la personne de te le renvoyer.
        <a href="#classeurs">Voir mes classeurs</a></div>`;
      return;
    }
    const nb = got.binder;
    main.innerHTML = `<section class="bd-shared" aria-labelledby="bdSharedTitle">
      <h1 id="bdSharedTitle">Classeur partagé : ${enc(nb.name)}</h1>
      <p>${enc(B.formatLine(nb.cols, nb.rows))} · ${plural(nb.sheets, "feuille")}${nb.duplex ? " recto verso" : ""}</p>
      <p><b>${got.owned}</b> / ${plural(got.cards, "carte")} dans la collection de la personne qui le partage.</p>
      <p class="sub">Feuillette-le ci-dessous. Ajoutes-en une copie pour voir ce que <b>toi</b> tu as déjà, et ce qu'il te manque. Ta collection ne change pas.</p>
      <div class="bd-shared-act"><button type="button" class="btn primary" data-act="add-shared">Ajouter une copie à mes classeurs</button>
        <a class="btn" href="#classeurs">Plus tard</a></div>
      <div class="bd-shared-view" id="bdSharedView"></div>
    </section>`;
    // Feuilleter sans copier : lecture seule, du point de vue du donneur ; rien n'est écrit, aucun prix
    const neutre = { price: () => null, qty: () => 0 }, f = B.faces(nb);
    let face = 0;
    // Tout redessin (flèche, ou noms des cartes arrivés du réseau) garde le clavier sur sa flèche,
    // ou sur l'autre si celle-ci devient inactive en bout de classeur
    const feuille = (vise) => {
      const v = main.querySelector("#bdSharedView"); if (!v) return;
      const avant = vise || (v.contains(document.activeElement) && document.activeElement.matches("button[data-face]") ? document.activeElement.dataset.face : null);
      v.innerHTML = `<div class="bd-shared-nav">
          <button type="button" class="btn" data-face="-1" aria-label="Page précédente"${face === 0 ? " disabled" : ""}>‹</button>
          <span role="status">Page ${face + 1} sur ${f}</span>
          <button type="button" class="btn" data-face="1" aria-label="Page suivante"${face >= f - 1 ? " disabled" : ""}>›</button></div>
        <div class="bd-spread" style="--ratio:${nb.cols * 63 / (nb.rows * 88)}">${pageHTML(nb, face, got.states, { readonly: true, ctx: neutre })}</div>`;
      // button[…] : la page elle-même porte aussi un data-face (son numéro)
      v.querySelectorAll("button[data-face]").forEach(x => x.onclick = () => {
        face = Math.max(0, Math.min(f - 1, face + +x.dataset.face)); feuille(x.dataset.face);
      });
      if (avant) { const b = v.querySelector(`button[data-face="${avant}"]:not([disabled])`) || v.querySelector("button[data-face]:not([disabled])"); if (b) b.focus(); }
    };
    feuille();
    ensureMeta(nb, () => { if (location.hash.slice(1) === "voir-" + code) feuille(); });   // noms et images des cartes
    main.querySelector("[data-act=add-shared]").onclick = () => {
      // Revérifié au toucher (une synchro a pu arriver entre-temps) : pas de deuxième copie identique
      const r = B.receiveShared(store.all(), nb);
      if (r.same) { toast(`Tu as déjà ce classeur : « ${r.same.name} »`); location.hash = "classeur-" + r.same.id; return; }
      const b = { ...nb, name: r.name, created: Date.now() };
      store.save(b);
      toast(r.name === nb.name ? "Copie ajoutée à tes classeurs" : `Copie ajoutée : « ${r.name} »`);
      location.hash = "classeur-" + b.id;
    };
  }

  function moveToOther(b) {
    const others = store.all().filter(x => x.id !== b.id);
    const sel = [...ui.sel].sort((x, y) => x - y).filter(k => b.slots[k]);
    if (!sel.length) return;
    const d = showDlg("bd-small", `<h2 id="bdDlgTitle">Déplacer ${plural(sel.length, "carte")}</h2>
      <p>Les cartes quittent ce classeur et sont rangées à la suite dans l'autre. Ta collection ne change pas.</p>
      <div class="bd-choices">${others.map(o => `<button type="button" class="bd-choice" data-to="${enc(o.id)}"><b>${enc(o.name)}</b><span>${B.fitMessage(sel.length, o)}</span></button>`).join("")}
        <button type="button" class="bd-choice" data-to=""><b>Un nouveau classeur</b><span>Créé avec ces cartes, au même format.</span></button></div>`);
    d.querySelectorAll("[data-to]").forEach(x => x.onclick = () => {
      const ids = sel.map(k => b.slots[k]);
      let target, renvoi;
      if (x.dataset.to) {
        const o = store.get(x.dataset.to); const p = B.append(o, ids);
        target = { ...o, slots: p.slots, sheets: p.sheets };
        renvoi = { to: o.id, at: p.at, ids, sheets: o.sheets, created: false, face: pageMemo(o.id) };   // page lue AVANT
        ouvrirSur(target, p.at);   // ouvert ensuite, l'autre classeur montre les cartes déplacées (avant : sa page retenue)
      } else {
        target = B.create({ cols: b.cols, rows: b.rows, sheets: 1, duplex: b.duplex, autoFit: true, content: ids, name: "Nouveau classeur", color: b.color, bg: b.bg });
        renvoi = { to: target.id, at: 0, ids, sheets: target.sheets, created: true };
      }
      // L'instantané d'« Annuler » emporte où sont parties les cartes : annuler les retire aussi du classeur cible
      // (avant, elles se retrouvaient dans les deux). Retiré avant tout enregistrement (jamais synchronisé).
      ui.undo = B.pushUndo(ui.undo, { ...b, _renvoi: renvoi }, 60);
      sel.forEach(k => { b.slots[k] = null; });
      store.save(b);
      store.save(target);
      ui.sel = new Set();
      d.close();
      render(true);
      toast(`${plural(ids.length, "carte déplacée", "cartes déplacées")} vers « ${target.name} »`);
    });
  }

  function formatDialog(b) {
    const d = showDlg("bd-small", `<h2 id="bdDlgTitle">Format du classeur</h2>
      <p class="bw-hint">Astuce : en mode « Modifier », tu peux aussi tirer les poignées autour de la grille.</p>
      <div class="bw-presets">${B.PRESETS.map(p => `<button type="button" class="bw-preset" data-c="${p.cols}" data-r="${p.rows}" aria-pressed="${b.cols === p.cols && b.rows === p.rows}"><span class="bw-pv" style="--cols:${p.cols};--rows:${p.rows}">${"<i></i>".repeat(p.cols * p.rows)}</span><b>${p.cols} × ${p.rows}</b></button>`).join("")}</div>
      <div class="bw-field"><span class="bw-lab">Feuilles</span><div class="bw-stepper">
        <button type="button" class="btn" data-sh="-1" aria-label="Une feuille de moins">−</button>
        <input type="number" id="fmSheets" min="1" max="${B.MAX_SHEETS}" value="${b.sheets}" aria-label="Nombre de feuilles">
        <button type="button" class="btn" data-sh="1" aria-label="Une feuille de plus">+</button></div></div>
      <label class="bw-switch"><input type="checkbox" id="fmDuplex" role="switch"${b.duplex ? " checked" : ""}><span></span>Recto-verso</label>
      <label class="bw-switch"><input type="checkbox" id="fmAuto" role="switch"${b.autoFit ? " checked" : ""}><span></span>Adapter automatiquement le nombre de pages</label>
      <p class="bw-total" id="fmTotal"></p>`);
    const upd = () => { const x = store.get(b.id); d.querySelector("#fmTotal").innerHTML = `${x.cols} × ${x.rows} · ${plural(x.sheets, "feuille")}${x.duplex ? " recto-verso" : ""} · <b>${plural(B.capacity(x), "emplacement")}</b>`; d.querySelector("#fmSheets").value = x.sheets; };
    const apply = nb => { snapshot(store.get(b.id)); store.save(nb); upd(); };
    d.querySelectorAll(".bw-preset").forEach(p => p.onclick = () => { d.close(); const x = store.get(b.id); if (+p.dataset.c !== x.cols || +p.dataset.r !== x.rows) confirmResize(x, +p.dataset.c, +p.dataset.r); });
    d.querySelectorAll("[data-sh]").forEach(s => s.onclick = () => { const x = store.get(b.id); const nb = B.setSheets({ ...x, autoFit: false }, x.sheets + +s.dataset.sh); if (nb.sheets === x.sheets && +s.dataset.sh < 0) toast("Les feuilles restantes contiennent des cartes"); apply(nb); d.querySelector("#fmAuto").checked = false; });
    d.querySelector("#fmSheets").onchange = e => { const x = store.get(b.id); apply(B.setSheets({ ...x, autoFit: false }, +e.target.value)); d.querySelector("#fmAuto").checked = false; };
    d.querySelector("#fmDuplex").onchange = e => apply(B.setDuplex(store.get(b.id), e.target.checked));
    d.querySelector("#fmAuto").onchange = e => apply(B.shrinkToFit({ ...store.get(b.id), autoFit: e.target.checked }));
    d.onclose2 = () => render(true);
    upd();
  }

  /* ---------- Ajouter des cartes / une extension ---------- */
  function addDialog(b) {
    const c = newContent("set");
    const d = showDlg("bw", `<h2 id="bdDlgTitle" class="bw-title">Ajouter des cartes</h2>
      <div class="bw-body">${pickerHTML(c, ["set", "collection", "pick"])}<p class="bw-split" id="bwSplit"></p></div>
      <div class="bw-foot"><label class="bw-check"><input type="checkbox" id="adNew" checked> Commencer sur une nouvelle page</label><button type="button" class="btn primary" id="adGo" disabled>Ajouter au classeur</button></div>`);
    const go = d.querySelector("#adGo");
    const upd = () => {
      const x = store.get(b.id);
      const have = new Set(x.slots.filter(Boolean));
      const ids = contentIds(c, B.perFace(x)).filter(id => id == null || c.kind === "set" || !have.has(id));
      const n = ids.filter(Boolean).length;
      go.disabled = !n;
      go.textContent = n ? `Ajouter ${plural(n, "carte")}` : "Ajouter au classeur";
      d.querySelector("#bwSplit").innerHTML = n ? previewHTML(x, ids, d.querySelector("#adNew").checked) : "";
      return ids;
    };
    d.querySelector("#adNew").onchange = upd;
    bindPicker(d, c, B.perFace(b), upd);
    go.onclick = () => {
      const x = store.get(b.id);
      const ids = upd();
      snapshot(x);
      const p = B.append(x, ids, { newPage: d.querySelector("#adNew").checked });
      const nb = { ...x, slots: p.slots, sheets: p.sheets };
      ouvrirSur(x, p.at);
      d.close();
      commit(nb, `${plural(ids.filter(Boolean).length, "carte ajoutée", "cartes ajoutées")}${p.addedSheets ? ` · ${plural(p.addedSheets, "feuille ajoutée", "feuilles ajoutées")}` : ""}`);
    };
  }
  // Aperçu avant validation : capacité, répartition, valeur, budget, pages supplémentaires
  function previewHTML(b, ids, newPage) {
    const p = B.append(b, ids, { newPage });
    const s = B.stats(ids.filter(Boolean), ctx);
    const page = Math.floor(p.at / B.perFace(b)) + 1;
    return `<b>Aperçu :</b> ${B.fitMessage(ids.length, b, { newPage })} Rangement à partir de la page ${page}.
      <span class="bw-money">${s.owned} possédée${s.owned > 1 ? "s" : ""}${s.priced ? ` · valeur actuelle ${eur(s.value)}` : ""}${s.unknownOwned ? ` (${s.unknownOwned} sans estimation)` : ""}${s.missing ? ` · ${s.missing} emplacement${s.missing > 1 ? "s" : ""} réservé${s.missing > 1 ? "s" : ""} pour les manquantes${s.budget ? ` · budget restant ${eur(s.budget)}` : ""}${s.unknownMissing ? ` (${s.unknownMissing} sans estimation)` : ""}` : ""}</span>`;
  }
  // Depuis une extension (bouton ou glisser-déposer) : choisir le classeur, voir l'aperçu, valider
  // Ranger les cartes possédées qui ne sont dans aucun classeur : liste cochée, choix du classeur
  // (le premier d'office), « Ajouter » — deux touches depuis « N à ranger ». Nouveau classeur : assistant.
  function shelveDialog() {
    const loose = B.shelving(ownedSorted(), store.all()).loose;
    if (!loose.length) { toast("Toutes tes cartes sont déjà rangées"); return; }
    const list = store.all();
    const keep = new Set(loose);
    let target = (list[0] && list[0].id) || "";
    const d = showDlg("bd-small bd-shelve", "");
    const paint = () => {
      const ids = loose.filter(id => keep.has(id));
      const b = target ? store.get(target) : null;
      d.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
        <h2 id="bdDlgTitle">Ranger ${plural(loose.length, "carte")} dans un classeur</h2>
        <p class="bw-hint">${loose.length > 1 ? "Ces cartes de ta collection ne sont" : "Cette carte de ta collection n'est"} dans aucun classeur.</p>
        <div class="bs-loose" role="group" aria-label="Cartes à ranger">${loose.map(id => {
          const m = cardMeta(id);
          return `<label><input type="checkbox" data-id="${enc(id)}"${keep.has(id) ? " checked" : ""}> ${enc(m.name || id)} <span class="note">${enc(m.set || "")}${m.n ? " · n° " + enc(m.n) : ""}</span></label>`;
        }).join("")}</div>
        <h3>Dans quel classeur ?</h3>
        <div class="bd-choices">${list.map(x => `<button type="button" class="bd-choice" data-target="${enc(x.id)}" aria-pressed="${x.id === target}"><b>${enc(x.name)}</b><span>${B.fitMessage(ids.length, x, { newPage: true })}</span></button>`).join("")}
          <button type="button" class="bd-choice" data-target="" aria-pressed="${!target}"><b>Un nouveau classeur</b><span>Créé avec ces cartes, en trois étapes.</span></button></div>
        <p class="bw-split">${b && ids.length ? previewHTML(b, ids, true) : !ids.length ? "Coche au moins une carte." : ""}</p>
        <div class="bw-foot"><span></span><button type="button" class="btn primary" id="shGo"${ids.length ? "" : " disabled"}>${b ? "Ajouter au classeur" : "Créer un classeur"}</button></div>`;
      d.querySelector(".close").onclick = () => d.close();
      d.querySelectorAll(".bs-loose input").forEach(x => x.onchange = () => { if (x.checked) keep.add(x.dataset.id); else keep.delete(x.dataset.id); const id = x.dataset.id; paint(); [...d.querySelectorAll(".bs-loose input")].find(i => i.dataset.id === id)?.focus(); });
      d.querySelectorAll("[data-target]").forEach(x => x.onclick = () => { target = x.dataset.target; paint(); });
      d.querySelector("#shGo").onclick = () => {
        if (!b) { d.close(); openWizard({ content: { ...newContent("pick"), picks: ids } }); return; }
        const p = B.append(b, ids, { newPage: true });
        avantAjout(b);
        store.save({ ...b, slots: p.slots, sheets: p.sheets });
        d.close();
        toast(`${plural(ids.length, "carte rangée", "cartes rangées")} dans « ${b.name} »${p.addedSheets ? ` · ${plural(p.addedSheets, "feuille ajoutée", "feuilles ajoutées")}` : ""}`);
        // Ouvert sur les cartes ajoutées, même s'il était feuilleté ailleurs (page retenue)
        ouvrirSur(b, p.at);
        if (location.hash === "#classeur-" + b.id) render(true); else location.hash = "classeur-" + b.id;
      };
    };
    paint();
  }

  async function addSetDialog(setId, binderId) {
    const d = showDlg("bd-small bd-addset", `<div class="loader"><span class="spin"></span>Chargement de l'extension…</div>`);
    let set;
    try { set = await loadSet(setId); } catch (e) { d.close(); toast("Impossible de charger cette extension"); return; }
    const list = store.all();
    let mode = "complete", target = binderId || (list[0] && list[0].id) || "";
    const paint = () => {
      const ids = B.setContent(set.cards, mode, isOwned, set.official);
      const b = target ? store.get(target) : null;
      d.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
        <h2 id="bdDlgTitle">Ajouter « ${enc(set.name)} » à un classeur</h2>
        ${modesHTML(set, mode, mode !== "owned")}
        <h3>Dans quel classeur ?</h3>
        <div class="bd-choices">${list.map(x => `<button type="button" class="bd-choice" data-target="${enc(x.id)}" aria-pressed="${x.id === target}"><b>${enc(x.name)}</b><span>${B.fitMessage(ids.length, x, { newPage: true })}</span></button>`).join("")}
          <button type="button" class="bd-choice" data-target="" aria-pressed="${!target}"><b>Un nouveau classeur</b><span>Créé pour cette extension, en trois étapes.</span></button></div>
        <p class="bw-split">${b && ids.length ? previewHTML(b, ids, true) : !ids.length ? "Aucune carte à ajouter avec ce choix." : ""}</p>
        <div class="bw-foot"><span></span><button type="button" class="btn primary" id="asGo"${ids.length ? "" : " disabled"}>${b ? "Ajouter au classeur" : "Créer un classeur"}</button></div>`;
      d.querySelector(".close").onclick = () => d.close();
      d.querySelectorAll("[data-mode]").forEach(x => x.onclick = () => { mode = x.dataset.mode; paint(); });
      d.querySelectorAll("[data-target]").forEach(x => x.onclick = () => { target = x.dataset.target; paint(); });
      d.querySelector("#asGo").onclick = () => {
        if (!b) {
          const c = newContent("set"); c.set = set; c.mode = mode;
          d.close(); openWizard({ content: c, step: 1 }); return;
        }
        const p = B.append(b, ids, { newPage: true });
        avantAjout(b);
        store.save({ ...b, slots: p.slots, sheets: p.sheets });
        d.close();
        toast(`${plural(ids.length, "carte ajoutée", "cartes ajoutées")} à « ${b.name} »${p.addedSheets ? ` · ${plural(p.addedSheets, "feuille ajoutée", "feuilles ajoutées")}` : ""}`);
        // Ouvert sur les cartes ajoutées, même s'il était feuilleté ailleurs (page retenue)
        ouvrirSur(b, p.at);
        if (location.hash === "#classeur-" + b.id) render(true); else location.hash = "classeur-" + b.id;
      };
    };
    paint();
  }

  /* ---------- Voir et réorganiser les pages ---------- */
  function pagesDialog(b) {
    const paint = () => {
      const x = store.get(b.id);
      const st = B.slotStates(x.slots, ctx), n = B.perFace(x);
      const d = showDlg("bd-pages", `<h2 id="bdDlgTitle">Les pages de « ${enc(x.name)} »</h2>
        <p class="bw-hint">Touche une page pour l'ouvrir.${ui.edit ? " Fais-la glisser pour changer son ordre." : ""}</p>
        <div class="bp-grid">${Array.from({ length: B.faces(x) }, (_, i) => {
          const s = st.slice(i * n, (i + 1) * n);
          const ps = B.stats(x.slots.slice(i * n, (i + 1) * n), ctx, s);
          return `<button type="button" class="bp-thumb${B.spreadOf(ui.face, wide()).includes(i) ? " here" : ""}" data-face="${i}">
            <span class="bp-mini" style="--cols:${x.cols};${innerStyle(x, i)}">${s.map(e => `<i class="${e ? (e.own ? "own" : "miss") : ""}"></i>`).join("")}</span>
            <span>Page ${i + 1} · ${ps.owned}/${ps.total}${ps.owned && ps.priced ? " · " + eur(ps.value) : ""}</span></button>`;
        }).join("")}</div>`);
      const grid = d.querySelector(".bp-grid");
      let pd = null;
      grid.addEventListener("pointerdown", e => { const t = e.target.closest(".bp-thumb"); if (!t) return; pd = { from: +t.dataset.face, x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; if (ui.edit) grid.setPointerCapture(e.pointerId); });
      grid.addEventListener("pointermove", e => {
        if (!pd || !ui.edit) return;
        if (!pd.on && Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 8) { pd.on = true; grid.querySelector(`[data-face="${pd.from}"]`).classList.add("lifted"); }
        if (!pd.on) return;
        const under = document.elementFromPoint(e.clientX, e.clientY);
        const t = under && under.closest && under.closest(".bp-thumb");
        grid.querySelectorAll(".target").forEach(z => z.classList.remove("target"));
        if (t) t.classList.add("target");
        pd.to = t ? +t.dataset.face : null;
      });
      grid.addEventListener("pointerup", () => {
        const p = pd; pd = null;
        if (!p) return;
        if (!p.on) { ui.face = p.from; d.close(); render(true); return; }
        if (p.to == null || p.to === p.from) { paint(); return; }
        const cur = store.get(b.id), f = B.faces(cur);
        // Les photos de page d'abord : si l'appareil refuse de les réécrire, rien n'est déplacé (ni instantané)
        if (!B.movePhotos(stockage, b.id, f, p.from, p.to)) { toast("Stockage plein : la page n'a pas été déplacée", 4000); paint(); return; }
        ui.undo = B.pushUndo(ui.undo, { ...cur, _pages: { from: p.from, to: p.to } }, 60);   // « Annuler » remet aussi les photos
        store.save({ ...cur, slots: B.movePage(cur, p.from, p.to), pageBg: B.movePageBg(cur.pageBg, f, p.from, p.to) });
        toast(`Page ${p.from + 1} déplacée en position ${p.to + 1}`);
        paint();
      });
      d.onclose2 = () => render(true);
    };
    paint();
  }

  /* ---------- Statistiques financières ---------- */
  function financeDialog(b, focusInvested) {
    const v = B.valuation(b, ctx);
    hists = LS.get("pk.binderHist", {});   // relu : un import a pu l'enrichir
    const h = Object.prototype.hasOwnProperty.call(hists, b.id) ? hists[b.id] : null;
    const today = C.localDay();
    const perf = B.performance(v.value, b.invested);
    const evo = [[7, "7 jours"], [30, "30 jours"], [365, "1 an"]].map(([n, l]) => {
      const e = B.evolution(h, today, n);
      if (!e) return `<div class="bf-evo"><span>${l}</span><b>—</b><small>Historique en cours de constitution</small></div>`;
      const sign = x => (x > 0 ? "+" : x < 0 ? "−" : "") + eur(Math.abs(x));
      return `<div class="bf-evo ${e.delta > 0 ? "up" : e.delta < 0 ? "down" : ""}"><span>${l}${e.full ? "" : " (depuis le " + new Date(e.from).toLocaleDateString("fr-FR") + ")"}</span><b>${sign(e.delta)}</b><small>marché ${sign(e.market)} · cartes ajoutées ou retirées ${sign(e.cards)}</small></div>`;
    }).join("");
    const top = v.top ? cardMeta(v.top.id) : null;
    const upd = lastUpdate(b);
    const d = showDlg("bd-fin", `<h2 id="bdDlgTitle">Valeur de « ${enc(b.name)} »</h2>
      <div class="bf-kpis">
        <div><span>Valeur actuelle</span><b>${v.priced ? eur(v.value) : "—"}</b><small>${v.owned ? `${plural(v.priced, "carte estimée", "cartes estimées")} sur ${v.owned}` : "aucune carte possédée"}</small></div>
        <div><span>Progression</span><b>${v.owned} / ${v.total}</b><small>${v.missing} manquante${v.missing > 1 ? "s" : ""}</small></div>
        <div><span>Budget pour terminer</span><b>${v.missing ? eur(v.budget) : "—"}</b><small>${v.unknownMissing ? `${v.unknownMissing} carte${v.unknownMissing > 1 ? "s" : ""} sans estimation` : v.missing ? "selon les estimations disponibles" : "classeur complet"}</small></div>
        <div><span>Valeur estimée une fois complet</span><b>${v.priced || v.budget ? eur(v.completeValue) : "—"}</b><small>${v.unknownOwned + v.unknownMissing ? "hors cartes sans estimation" : ""}</small></div>
      </div>
      <div class="bf-bar"><i style="width:${Math.round(v.progress * 100)}%"></i></div>
      ${chartHTML(h)}
      <h3>Évolution</h3><div class="bf-evos">${evo}</div>
      <h3>Investissement</h3>
      <div class="bf-inv"><label>Montant total investi <input type="text" id="bfInv" inputmode="decimal" autocomplete="off" value="${typeof b.invested === "number" ? String(b.invested).replace(".", ",") : ""}" placeholder="non renseigné"> €</label>
        <span>${perf ? `Plus-value théorique : <b class="${perf.gain >= 0 ? "up" : "down"}">${perf.gain >= 0 ? "+" : "−"}${eur(Math.abs(perf.gain))} (${perf.pct >= 0 ? "+" : ""}${String(perf.pct).replace(".", ",")} %)</b>` : "Indique ce que tu as dépensé pour voir ta plus-value."}</span></div>
      <h3>Détail</h3>
      <dl class="bf-list">
        <dt>Carte la plus chère</dt><dd>${top ? `<button type="button" class="linkbtn" data-card="${enc(v.top.id)}">${enc(top.name)}</button> · ${eur(v.top.value)}` : "—"}</dd>
        <dt>Page la plus chère</dt><dd>${v.topPage ? `<button type="button" class="linkbtn" data-face="${v.topPage.page}">Page ${v.topPage.page + 1}</button> · ${eur(v.topPage.value)}` : "—"}</dd>
        <dt>Valeur moyenne par carte</dt><dd>${v.average != null ? eur(v.average) : "—"}</dd>
        <dt>Valeur des doubles</dt><dd>${v.doubles.count ? `${eur(v.doubles.value)} · ${plural(v.doubles.count, "exemplaire")} en plus de ceux rangés${v.doubles.unknown ? ` (${v.doubles.unknown} sans estimation)` : ""}` : "aucun double"}</dd>
        <dt>Budget restant</dt><dd>${v.missing ? `${eur(v.budget)} pour ${plural(v.missing - v.unknownMissing, "carte estimée", "cartes estimées")}` : "—"}</dd>
      </dl>
      ${v.byRarity.length ? `<h3>Répartition par rareté</h3><table class="bf-rar"><tbody>${v.byRarity.map(r => `<tr><th>${enc(r.rarity)}</th><td>${r.count}</td><td>${r.count > r.unknown ? eur(r.value) : "—"}${r.unknown ? ` <small>(${r.unknown} sans estimation)</small>` : ""}</td></tr>`).join("")}</tbody></table>` : ""}
      <p class="bf-note">${typeof MODE_LABEL === "object" ? enc(MODE_LABEL[priceMode] || "") : ""}${upd ? ` · prix actualisés le ${upd}` : ""}. Seuls les exemplaires possédés sont valorisés, une seule fois chacun, avec une décote selon leur état. La langue, la version et la gradation ne sont pas encore suivies : les cartes sont estimées au prix de leur version standard. Un prix inconnu n'est jamais compté comme zéro.</p>
      <div class="bw-foot"><span></span><button type="button" class="btn" id="bfRefresh">Actualiser les prix</button></div>`);
    const inv = d.querySelector("#bfInv");
    // Lu pareil quelle que soit la langue du navigateur ; une saisie illisible n'efface plus le montant (avant :
    // le champ numérique la rendait vide → montant effacé, sans un mot — avocat). Seul un champ vidé l'efface.
    inv.onchange = () => {
      const p = C.parseEuros(inv.value);
      if (!p.ok) { toast("Montant non compris. Exemple : 4,50 ou 1200,50."); return; }
      const x = store.get(b.id); x.invested = p.value != null && p.value > 0 ? p.value : null; store.save(x); financeDialog(x);
    };
    if (focusInvested) inv.focus();
    d.querySelectorAll("[data-card]").forEach(x => x.onclick = () => { d.close(); openFiche(x.dataset.card, !b.slots.includes(x.dataset.card)); });   // absente des pochettes : du bac
    d.querySelectorAll("[data-face]").forEach(x => x.onclick = () => { ui.face = +x.dataset.face; d.close(); render(true); });
    d.querySelector("#bfRefresh").onclick = async e => {
      const btn = e.currentTarget; btn.disabled = true;
      const ids = [...new Set(B.allCards(b).filter(Boolean))];
      await priceQueue(ids, true, (id, n) => { btn.textContent = `Prix… ${n}/${ids.length}`; });
      if (d.open) financeDialog(store.get(b.id));
      if (affiche(b.id)) render(true);   // fenêtre fermée et page quittée pendant le chargement : rien par-dessus
    };
  }
  function chartHTML(h) {
    const days = (h && h.days) || [];
    if (days.length < 2) return `<p class="bf-nochart">Le graphique de la valeur apparaîtra au fil des jours, à chaque ouverture du classeur.</p>`;
    const W = 560, H = 120, vs = days.map(x => x.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
    const t0 = Date.parse(days[0].d), t1 = Date.parse(days[days.length - 1].d) || t0 + 1;
    const pt = x => [((Date.parse(x.d) - t0) / (t1 - t0 || 1)) * W, H - 8 - ((x.v - lo) / span) * (H - 16)];
    const line = days.map((x, i) => (i ? "L" : "M") + pt(x).map(n => n.toFixed(1)).join(" ")).join("");
    const marks = days.filter(x => Math.abs(x.ch || 0) >= 0.01).map(x => { const [px, py] = pt(x); return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5"><title>${x.d} : cartes ${x.ch > 0 ? "ajoutées" : "retirées"} (${eur(x.ch)})</title></circle>`; }).join("");
    return `<figure class="bf-chart"><svg viewBox="-4 0 ${W + 8} ${H}" role="img" aria-label="Évolution de la valeur du classeur, de ${eur(days[0].v)} à ${eur(days[days.length - 1].v)}">
      <path d="${line}L${W} ${H}L0 ${H}Z" class="area"/><path d="${line}" class="line"/>${marks}</svg>
      <figcaption>${new Date(days[0].d).toLocaleDateString("fr-FR")} → aujourd'hui · les points marquent les jours où des cartes ont été ajoutées ou retirées ; le reste de la courbe suit le marché.</figcaption></figure>`;
  }

  /* ---------- Personnalisation des couleurs ---------- */
  function styleDialog(b) {
    let scope = "cover";
    const faceNow = ui.face;
    const paint = () => {
      const x = store.get(b.id);
      const d = showDlg("bd-style", `<h2 id="bdDlgTitle">${ICO.palette} Personnaliser</h2>
        <div class="seg bs-scope" role="group" aria-label="Appliquer à">${[["cover", "Couverture"], ["inside", "Tout le classeur"], ["page", `Page ${faceNow + 1}`]].map(([k, l]) => `<button type="button" data-scope="${k}" aria-pressed="${scope === k}">${l}</button>`).join("")}</div>
        <h3>Palettes</h3>
        <div class="bw-palettes">${B.PALETTES.map(p => `<button type="button" class="pal" data-pal="${p.id}"><i style="background:${p.cover}"></i><i style="background:${p.bg}"></i>${p.name}</button>`).join("")}</div>
        <h3>Couleurs</h3>
        <div class="bw-swatches">${B.SWATCHES.concat(["#f3efe4", "#ffffff"]).map(c => `<button type="button" class="sw" data-val="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join("")}
          <label class="sw sw-custom" title="Couleur personnalisée"><input type="color" id="bsColor" value="#ae321f" aria-label="Couleur personnalisée"></label></div>
        <h3>Dégradés</h3>
        <div class="bw-swatches">${B.GRADIENTS.map(g => `<button type="button" class="sw" data-val="${g}" style="background:${g}" aria-label="Dégradé"></button>`).join("")}</div>
        <h3>Assortir à mes cartes</h3>
        <div class="bw-swatches" id="bsMatch"><button type="button" class="btn" id="bsMatchBtn">Trouver les couleurs de mes cartes</button></div>
        <h3>Textures</h3>
        <div class="bw-swatches">${[null].concat(B.PATTERNS).map(p => `<button type="button" class="sw tex${p ? " pat-" + p : ""}" data-pat="${p || ""}" aria-pressed="${(x.pattern || null) === p}" aria-label="${p ? "Texture " + p : "Sans texture"}">${p ? "" : "∅"}</button>`).join("")}</div>
        <h3>Image personnelle</h3>
        <div class="bs-img"><label class="btn">Choisir une image<input type="file" id="bsFile" accept="image/*" hidden></label><button type="button" class="linkbtn" id="bsNoImg">Retirer l'image</button><small>Gardée sur cet appareil et dans tes sauvegardes exportées.</small></div>`);
      // Photo de couverture (sur l'appareil, non synchronisée) : jamais effacée par une couleur sans accord. Avant, toucher
      // une pastille « pour voir » la détruisait, sans question ni « Annuler » (avocat, architecte)
      const photoCouverture = () => { try { return localStorage.getItem(imgKey(b.id, "cover")) != null; } catch (e) { return false; } };
      const lacherPhoto = (question = "Remplacer la photo de couverture par cette couleur ? La photo sera retirée de cet appareil.") => {
        if (!photoCouverture()) return true;
        if (!confirm(question)) return false;
        try { localStorage.removeItem(imgKey(b.id, "cover")); } catch (e) { /* rien */ }
        return true;
      };
      // Photos de fond ou de page qu'une couleur masquerait : on demande (elles ne s'afficheraient plus et sortiraient
      // des sauvegardes ; la photo reste sur l'appareil). Avant : masquées sans question (avocat, architecte)
      const garderPhotosDessous = (y, sc) => {
        const m = B.photosMasquees(y, sc, faceNow), t = B.photosMasqueesTexte(m);
        if (!t) return true;
        const plus = (m.fond ? 1 : 0) + m.pages.length > 1;
        return confirm(`Cette couleur va masquer ${t} : ${plus ? "elles ne s'afficheront plus et ne seront plus" : "elle ne s'affichera plus et ne sera plus"} dans tes sauvegardes. Continuer ?`);
      };
      const apply = val => {
        const y = store.get(b.id);
        if (scope === "cover") { if (!lacherPhoto()) return false; y.color = val; }
        else if (scope === "inside") { if (!garderPhotosDessous(y, "inside")) return false; y.bg = val; y.pageBg = {}; }
        else { if (!garderPhotosDessous(y, "page")) return false; y.pageBg = { ...(y.pageBg || {}), [faceNow]: val }; }
        store.save(y); render(true);
        return true;
      };
      d.querySelectorAll("[data-scope]").forEach(s => s.onclick = () => { scope = s.dataset.scope; d.querySelectorAll("[data-scope]").forEach(z => z.setAttribute("aria-pressed", String(z === s))); });
      // Palette : une seule question s'il y a des photos (couverture, fond, pages) ; « Annuler » : toutes les photos
      // restent, seules les couleurs changent (avocat : une question, deux choix clairs)
      d.querySelectorAll("[data-pal]").forEach(s => s.onclick = () => {
        const p = B.PALETTES.find(z => z.id === s.dataset.pal), y = store.get(b.id);
        const couv = photoCouverture(), dessous = B.photosMasqueesTexte(B.photosMasquees(y, "inside"));
        const ok = !(couv || dessous) || confirm(`Appliquer cette palette à tout le classeur ? ${[couv ? "La photo de couverture sera retirée de cet appareil." : "", dessous ? `${dessous[0].toUpperCase() + dessous.slice(1)} ne ${/^les | et /.test(dessous) ? "s'afficheront plus et ne seront plus" : "s'affichera plus et ne sera plus"} dans tes sauvegardes.` : ""].filter(Boolean).join(" ")}\n\nAnnuler : ${couv && !dessous ? "ta photo reste" : "tes photos restent"}, seules les couleurs changent.`);
        if (ok && couv) { try { localStorage.removeItem(imgKey(b.id, "cover")); } catch (e) { /* rien */ } }
        y.color = p.cover;
        if (ok) { y.bg = p.bg; y.pageBg = {}; }
        else {   // les photos de fond et de page gardent leur place ; le reste prend les couleurs de la palette
          if (y.bg !== "img") y.bg = p.bg;
          const pb = {}; for (const k of Object.keys(y.pageBg || {})) if (y.pageBg[k] === "img") pb[k] = "img";
          y.pageBg = pb;
        }
        store.save(y); render(true);
      });
      d.querySelectorAll("[data-val]").forEach(s => s.onclick = () => apply(s.dataset.val));
      // Refusée : le sélecteur revient à la couleur d'avant (sinon rechoisir la même ne redemanderait rien — testeur)
      d.querySelector("#bsColor").onchange = e => { if (apply(e.target.value)) e.target.defaultValue = e.target.value; else e.target.value = e.target.defaultValue; };
      d.querySelectorAll("[data-pat]").forEach(s => s.onclick = () => { const y = store.get(b.id); y.pattern = s.dataset.pat || null; store.save(y); render(true); d.querySelectorAll("[data-pat]").forEach(z => z.setAttribute("aria-pressed", String(z === s))); });
      d.querySelector("#bsMatchBtn").onclick = async e => {
        e.currentTarget.disabled = true; e.currentTarget.textContent = "Analyse des couleurs…";
        const cols = await matchColors(store.get(b.id));
        const box = d.querySelector("#bsMatch");
        box.innerHTML = cols.length ? cols.map(c => `<button type="button" class="sw" data-val="${c}" style="background:${c}" aria-label="Couleur ${c}"></button>`).join("")
          : `<small>Impossible de lire les couleurs des images (hors connexion ?).</small>`;
        box.querySelectorAll("[data-val]").forEach(s => s.onclick = () => apply(s.dataset.val));
      };
      d.querySelector("#bsFile").onchange = async e => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        const url = await downscale(f, 700);
        if (!url) { toast("Image illisible"); return; }
        const key = scope === "cover" ? "cover" : scope === "inside" ? "bg" : "p" + faceNow;
        // Stockage plein : les caches réseau cèdent leur place à l'image (safeSet), sinon on le dit
        let okImg = false;
        try { okImg = window.CardfolioCore ? CardfolioCore.safeSet(localStorage, imgKey(b.id, key), url) : (localStorage.setItem(imgKey(b.id, key), url), true); } catch (err) { okImg = false; }
        if (!okImg) { toast("Image trop lourde pour cet appareil"); return; }
        const y = store.get(b.id);
        if (scope === "inside") y.bg = "img"; else if (scope === "page") y.pageBg = { ...(y.pageBg || {}), [faceNow]: "img" };
        store.save(y); render(true);
      };
      // Seulement la partie choisie au-dessus (Couverture, Tout le classeur, Page N)
      d.querySelector("#bsNoImg").onclick = () => {
        const avant = store.get(b.id), { binder: y, part } = B.removeImage(avant, scope, faceNow);
        // Quelque chose à retirer : la photo sur cet appareil, ou la page (le fond) qui dit encore « image » — une
        // photo restée sur l'autre appareil : la page revient au fond du classeur, comme avant (relecteur)
        let avait = y.bg !== avant.bg || JSON.stringify(y.pageBg) !== JSON.stringify(avant.pageBg || {});
        try { avait = localStorage.getItem(imgKey(b.id, part)) != null || avait; localStorage.removeItem(imgKey(b.id, part)); } catch (e) { /* rien */ }
        if (!avait) { toast(scope === "cover" ? "Pas d'image sur la couverture : choisis au-dessus ce qu'il faut retirer." : scope === "inside" ? "Pas d'image de fond : choisis au-dessus ce qu'il faut retirer." : `Pas d'image sur la page ${faceNow + 1} : choisis au-dessus ce qu'il faut retirer.`, 4000); return; }
        store.save(y); render(true);
        toast("Image retirée");
      };
    };
    paint();
  }
  // Couleurs dominantes des cartes possédées du classeur, calculées sur l'appareil (canvas), sans IA
  async function matchColors(b) {
    const ids = [...new Set([b.cover].concat(b.slots.filter(id => id && owned[id])).filter(Boolean))].slice(0, 8);
    const all = [];
    await Promise.all(ids.map(id => new Promise(res => {
      const m = cardMeta(id); const src = m.img ? m.img + "/low.webp" : null;
      if (!src) return res();
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => {
        try {
          const cv = document.createElement("canvas"); cv.width = 40; cv.height = 56;
          const g = cv.getContext("2d"); g.drawImage(im, 0, 0, 40, 56);
          all.push(...g.getImageData(0, 0, 40, 56).data);
        } catch (e) { /* image non lisible (CORS) */ }
        res();
      };
      im.onerror = () => res();
      im.src = src;
      setTimeout(res, 6000);
    })));
    return all.length ? B.dominantColors(all, 6) : [];
  }
  function downscale(file, max) {
    return new Promise(res => {
      const r = new FileReader();
      r.onload = () => {
        const im = new Image();
        im.onload = () => {
          const k = Math.min(1, max / Math.max(im.width, im.height));
          const cv = document.createElement("canvas"); cv.width = Math.round(im.width * k); cv.height = Math.round(im.height * k);
          cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
          res(cv.toDataURL("image/jpeg", 0.8));
        };
        im.onerror = () => res(null);
        im.src = r.result;
      };
      r.onerror = () => res(null);
      r.readAsDataURL(file);
    });
  }

  // Bouton « Ajouter au classeur » de la page d'une extension
  document.addEventListener("click", e => {
    if (e.target.closest && e.target.closest("#addToBinder") && current && !current.virtual) addSetDialog(current.id);
  });
  // Clavier : flèches pour tourner les pages, Ctrl+Z pour annuler
  document.addEventListener("keydown", e => {
    if (!location.hash.startsWith("#classeur-") || (dlg && dlg.open) || document.getElementById("dlg").open) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement && document.activeElement.tagName)) return;
    if (e.key === "ArrowRight") turn(1);
    else if (e.key === "ArrowLeft") turn(-1);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && ui.edit) { e.preventDefault(); actions.undo(); }
  });

  /* ---------- Navigation ---------- */
  function route() {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h === "classeurs") { ui.id = null; renderList(); return true; }
    if (h.startsWith("classeur-")) { openBinder(h.slice(9)); return true; }
    if (h.startsWith("voir-")) { openShared(h.slice(5)); return true; }
    return false;
  }
  window.addEventListener("hashchange", route);
  let lastWide = wide();
  window.addEventListener("resize", () => { if (wide() !== lastWide) { lastWide = wide(); if (location.hash.startsWith("#classeur-")) render(true); } });
  if (/^#(classeurs?(-|$)|voir-)/.test(location.hash)) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", route, { once: true });
    else route();
  }
  // Après une synchro (collection ou classeurs modifiés sur un autre appareil)
  // La collection vient d'être remplacée (autre onglet, synchro) : une mémoire prise avant réécrirait
  // l'ancienne version. « Annuler », sélection et carte choisie du classeur ouvert sont vidés s'il a
  // changé ; une fenêtre de classeur ouverte est fermée ; un classeur ouvert supprimé ailleurs → liste.
  function replaced(prev) {
    const json = x => JSON.stringify(x ?? null), now = binders || {}, old = prev || {};
    const changed = id => json(old[id]) !== json(now[id]);
    if (ui.id && changed(ui.id)) { ui.undo = []; ui.sel = new Set(); ui.trayPick = null; ui.place = false; }
    if (dlg && dlg.open && [...new Set([...Object.keys(old), ...Object.keys(now)])].some(changed)) {
      dlg.close();
      toast("Tes classeurs ont changé ailleurs : la fenêtre a été fermée, rien n'a été modifié.", 6000);
    }
    if (location.hash === "#classeur-" + ui.id && !store.get(ui.id)) {
      toast("Ce classeur a été supprimé ailleurs.", 6000);
      location.hash = "classeurs";
    }
  }
  function refresh() {
    if (location.hash === "#classeurs") renderList();
    else if (location.hash.startsWith("#classeur-") && !drag) render(true);
  }

  // Scan d'une page de classeur (js/multiscan.js) : range la page telle quelle (pochettes vides comprises),
  // dans un nouveau classeur au même format ou sur une nouvelle page d'un classeur existant.
  function importPage(slots, o) {
    const ids = (slots || []).map(s => (typeof s === "string" && s ? s : null));
    if (!ids.some(Boolean)) return null;
    let b = o && o.to ? store.get(o.to) : null;
    // Classeur existant : il s'ouvrira sur la page scannée (avant : sa page retenue, souvent la 1re)
    if (b) { const p = B.append(b, ids, { newPage: true }); avantAjout(b); b = { ...b, slots: p.slots, sheets: p.sheets }; ouvrirSur(b, p.at + Math.max(0, ids.findIndex(Boolean))); }   // la 1re carte (pas une case vide du scan — relecteur)
    else b = B.create({ cols: o.cols, rows: o.rows, sheets: 1, autoFit: true, content: ids, source: { kind: "pick" },
      name: `Scan du ${new Date().toLocaleDateString("fr-FR")}` });
    store.save(b);
    refresh();
    return { id: b.id, name: b.name };
  }
  const list = () => store.all().map(b => ({ id: b.id, name: b.name, cols: b.cols, rows: b.rows }));

  window.BinderUI = { route, refresh, replaced, refreshSummary, addSet: addSetDialog, openWizard, shelve: shelveDialog, importPage, list };
  shelvedChanged();   // index.html a calculé ses totaux avant le chargement de ce module
  const CSS = STYLES;
  injectStyles();

  function injectStyles() {
    if (document.getElementById("binderStyles")) return;
    const st = document.createElement("style");
    st.id = "binderStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }
})();
