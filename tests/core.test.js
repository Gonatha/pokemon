// Tests de la logique pure — lancer avec : node --test tests/
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../js/core.js");

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const meta = (name, setId, n) => ({ name, set: setId.toUpperCase(), setId, n, img: null });

/* ---------------- Synchro : tampons & fusion ---------------- */
test("stampChanges tamponne les cartes, prix perso et préférences modifiés", () => {
  const prev = { owned: { "a-1": true, "a-2": true }, items: { "a-1": { q: 1, c: "", t: 0 } }, custom: {}, prefs: {} };
  const next = { owned: { "a-1": true, "a-3": true }, items: { "a-1": { q: 2, c: "", t: 1 } }, custom: { "a-3": 4 }, prefs: { wantPrefs: { excluded: ["b"] } } };
  const stamps = {};
  const n = C.stampChanges(prev, next, stamps, 100);
  assert.equal(n, 5);
  // + un tampon par extension exclue (fusion élément par élément des préférences de recherche)
  assert.deepEqual(stamps, { "a-1": 100, "a-2": 100, "a-3": 100, "$a-3": 100, "#wantPrefs": 100, "#want:x:b": 100 });
});

test("stampChanges : un classeur jamais vu ici (import d'une vieille sauvegarde) prend sa propre date", () => {
  const vieux = { id: "b9", name: "Vieux", updated: 100 };
  const st = {};
  assert.equal(C.stampChanges({ prefs: {} }, { prefs: { "binder:b9": vieux } }, st, 1000), 1);
  assert.equal(st["#binder:b9"], 100, "sa date, pas « maintenant »");
  // La version plus récente d'un autre appareil, pas encore reçue ici, gagne la fusion (avant : écrasée)
  const ici = { owned: {}, prefs: { "binder:b9": vieux }, stamps: st, updatedAt: 1000 };
  const cloud = { owned: {}, prefs: { "binder:b9": { id: "b9", name: "Récent", updated: 500 } }, stamps: { "#binder:b9": 500 }, updatedAt: 500 };
  assert.equal(C.mergeCollections(ici, cloud).prefs["binder:b9"].name, "Récent");
  // Contrôle : avec « maintenant », la vieille version l'emportait
  assert.equal(C.mergeCollections({ ...ici, stamps: { "#binder:b9": 1000 } }, cloud).prefs["binder:b9"].name, "Vieux");
  // Absent du cloud : l'import reste
  assert.equal(C.mergeCollections(ici, { owned: {}, prefs: {}, stamps: {}, updatedAt: 0 }).prefs["binder:b9"].name, "Vieux");
});

test("stampChanges : date absente, future ou invalide bornée ; classeur supprimé ici, modifié ou autre préférence → maintenant", () => {
  const t = (prev, next, stamps = {}) => { C.stampChanges(prev, next, stamps, 1000); return stamps; };
  assert.equal(t({ prefs: {} }, { prefs: { "binder:a": { id: "a" } } })["#binder:a"], 1, "sans date : le plus ancien possible");
  assert.equal(t({ prefs: {} }, { prefs: { "binder:a": { id: "a", updated: 9e15 } } })["#binder:a"], 1000, "date future bornée à maintenant");
  assert.equal(t({ prefs: {} }, { prefs: { "binder:a": { id: "a", updated: "x" } } })["#binder:a"], 1);
  assert.equal(t({ prefs: {} }, { prefs: { "binder:a": { id: "a", updated: 0 } } })["#binder:a"], 1, "jamais 0 (0 = jamais modifié)");
  // Supprimé ici (pierre tombale) puis réimporté : maintenant, pour que la restauration tienne
  assert.equal(t({ prefs: {} }, { prefs: { "binder:a": { id: "a", updated: 5 } } }, { "#binder:a": 800 })["#binder:a"], 1000);
  // Modifié (déjà présent) : maintenant
  assert.equal(t({ prefs: { "binder:a": { id: "a", updated: 5 } } }, { prefs: { "binder:a": { id: "a", name: "N", updated: 6 } } })["#binder:a"], 1000);
  // Supprimé : maintenant (la suppression doit l'emporter)
  assert.equal(t({ prefs: { "binder:a": { id: "a", updated: 5 } } }, { prefs: {} })["#binder:a"], 1000);
  // Autre préférence nouvelle : maintenant
  assert.equal(t({ prefs: {} }, { prefs: { wantPrefs: { updated: 5 } } })["#wantPrefs"], 1000);
});

test("fusion : la pierre tombale d'un classeur supprimé des deux côtés survit aux synchros suivantes", () => {
  const d = { owned: { "x-1": true }, prefs: {}, stamps: { "x-1": 800, "#binder:b9": 800 }, updatedAt: 800 };
  const m = C.mergeCollections(d, JSON.parse(JSON.stringify(d)));
  assert.equal(m.stamps["#binder:b9"], 800, "toujours là après une 2e synchro");
  // L'appareil resté hors ligne revient avec l'ancien classeur : la suppression l'emporte
  const horsLigne = { owned: {}, prefs: { "binder:b9": { id: "b9", name: "Vieux", updated: 300 } }, stamps: { "#binder:b9": 300 }, updatedAt: 300 };
  assert.equal(C.mergeCollections(horsLigne, m).prefs["binder:b9"], undefined, "pas de résurrection");
  // Et un réimport ici (pierre tombale connue) est daté de maintenant : la restauration tient face à l'autre appareil
  const st = { ...m.stamps };
  C.stampChanges({ prefs: {} }, { prefs: { "binder:b9": { id: "b9", updated: 300 } } }, st, 2000);
  assert.equal(st["#binder:b9"], 2000);
});

test("stampChanges ne tamponne rien si rien ne change", () => {
  const doc = { owned: { x: true }, items: { x: { q: 1, c: "NM", t: 0 } }, custom: { x: 1 }, prefs: { p: 1 } };
  const stamps = {};
  assert.equal(C.stampChanges(doc, JSON.parse(JSON.stringify(doc)), stamps, 5), 0);
  assert.deepEqual(stamps, {});
});

/* ---- Stockage plein : jamais de tampon neuf enregistré sans sa donnée (stampsToPersist) ---- */
test("stampsToPersist : sans échec d'écriture, les tampons sont enregistrés tels quels", () => {
  const coll = { owned: { "a-1": true }, items: { "a-1": { q: 2, c: "", t: 0 } }, custom: { "a-1": 3 }, prefs: { wantPrefs: {} } };
  const stamps = { "a-1": 50, "$a-1": 50, "#wantPrefs": 40, "z-9": 10 };
  const out = C.stampsToPersist(coll, JSON.parse(JSON.stringify(coll)), stamps, { "a-1": 5 });
  assert.deepEqual(out, stamps);
  assert.notEqual(out, stamps, "copie : les tampons en mémoire ne sont pas touchés");
});

test("stampsToPersist : carte cochée non enregistrée → pas de tampon neuf, et la fusion rend la version du cloud", () => {
  // En mémoire (et envoyée au cloud) : a-1 cochée à t=100. Sur l'appareil, pk.owned n'a pas pu s'écrire.
  const mem = { owned: { "a-1": true, "b-2": true }, items: {}, custom: {}, prefs: {} };
  const disk = { owned: { "b-2": true }, items: {}, custom: {}, prefs: {} };
  const stamps = { "a-1": 100, "b-2": 100 };
  const out = C.stampsToPersist(mem, disk, stamps, { "b-2": 100 });
  assert.equal(hasOwn(out, "a-1"), false, "aucun tampon pour une carte jamais enregistrée");
  assert.equal(out["b-2"], 100);
  assert.deepEqual(stamps, { "a-1": 100, "b-2": 100 }, "la mémoire garde son tampon (envoyé au cloud)");
  // Rechargement : l'appareil (sans la carte) fusionne avec le cloud (avec la carte, t=100)
  const cloud = { ...mem, stamps, updatedAt: 100 };
  const m = C.mergeCollections({ ...disk, stamps: out, updatedAt: 100 }, cloud);
  assert.equal(m.owned["a-1"], true, "la carte n'est pas effacée du cloud");
  // Contrôle : avec le tampon neuf enregistré (l'ancien comportement), la carte disparaît
  const avant = C.mergeCollections({ ...disk, stamps, updatedAt: 100 }, cloud);
  assert.equal(avant.owned["a-1"], undefined);
});

test("stampsToPersist : retrait, quantité, prix perso, classeur non enregistrés → ancien tampon gardé", () => {
  const disk = { owned: { "a-1": true, "c-3": true }, items: { "c-3": { q: 1, c: "", t: 0 } }, custom: { "c-3": 2 },
    ownedMeta: {}, prefs: { "binder:x": { name: "A" } } };
  const mem = { owned: { "c-3": true }, items: { "c-3": { q: 4, c: "", t: 0 } }, custom: { "c-3": 9 },
    ownedMeta: {}, prefs: { "binder:x": { name: "B" } } };
  const stamps = { "a-1": 200, "c-3": 200, "$c-3": 200, "#binder:x": 200 };
  const old = { "a-1": 10, "c-3": 20, "$c-3": 30, "#binder:x": 40 };
  const out = C.stampsToPersist(mem, disk, stamps, old);
  assert.deepEqual(out, old);
  // Un retrait plus récent venu du cloud reste appliqué au rechargement
  const m = C.mergeCollections({ ...disk, stamps: out, updatedAt: 200 }, { ...mem, stamps, updatedAt: 200 });
  assert.equal(m.owned["a-1"], undefined);
  assert.equal(m.items["c-3"].q, 4);
  assert.equal(m.custom["c-3"], 9);
  assert.equal(m.prefs["binder:x"].name, "B");
});

test("stampsToPersist : une fiche (infos d'affichage) non enregistrée garde son ancien tampon", () => {
  const disk = { owned: { "a-1": true }, ownedMeta: { "a-1": { name: "Pika" } } };
  const mem = { owned: { "a-1": true }, ownedMeta: { "a-1": { name: "Pikachu" } } };
  const out = C.stampsToPersist(mem, disk, { "a-1": 5, "@a-1": 300 }, { "a-1": 5 });
  assert.deepEqual(out, { "a-1": 5 });
});

test("fusion : chaque carte garde sa version la plus récente (modifs sur deux appareils)", () => {
  // Téléphone : coche a-1 à t=10. Ordinateur : coche a-2 à t=20. Les deux doivent survivre.
  const phone = { owned: { "a-1": true }, items: {}, ownedMeta: { "a-1": meta("Pika", "a", "1") }, stamps: { "a-1": 10 }, updatedAt: 10 };
  const desk = { owned: { "a-2": true }, items: {}, ownedMeta: { "a-2": meta("Bulbi", "a", "2") }, stamps: { "a-2": 20 }, updatedAt: 20 };
  const m = C.mergeCollections(phone, desk);
  assert.deepEqual(Object.keys(m.owned).sort(), ["a-1", "a-2"]);
  assert.equal(m.ownedMeta["a-1"].name, "Pika");
  assert.equal(m.updatedAt, 20);
});

test("fusion : une suppression plus récente l'emporte sur une carte possédée plus ancienne", () => {
  const local = { owned: {}, stamps: { "a-1": 50 }, updatedAt: 50 };
  const remote = { owned: { "a-1": true }, items: { "a-1": { q: 3 } }, stamps: { "a-1": 40 }, updatedAt: 40 };
  const m = C.mergeCollections(local, remote);
  assert.equal(m.owned["a-1"], undefined);
  assert.equal(m.items["a-1"], undefined);
  assert.equal(m.stamps["a-1"], 50);
});

test("fusion : une suppression plus ancienne ne fait pas disparaître une carte recochée", () => {
  const local = { owned: {}, stamps: { "a-1": 30 } };
  const remote = { owned: { "a-1": true }, items: { "a-1": { q: 2, c: "EX", t: 1 } }, stamps: { "a-1": 31 } };
  const m = C.mergeCollections(local, remote);
  assert.equal(m.owned["a-1"], true);
  assert.deepEqual(m.items["a-1"], { q: 2, c: "EX", t: 1 });
});

test("fusion : prix perso et préférences fusionnés séparément", () => {
  const local = { custom: { x: 2 }, prefs: { wantPrefs: { excluded: ["s1"] } }, stamps: { "$x": 10, "#wantPrefs": 30 } };
  const remote = { custom: { x: 5 }, prefs: { wantPrefs: { excluded: [] } }, stamps: { "$x": 20, "#wantPrefs": 25 } };
  const m = C.mergeCollections(local, remote);
  assert.equal(m.custom.x, 5);
  assert.deepEqual(m.prefs.wantPrefs, { excluded: ["s1"] });
});

test("fusion : prix perso supprimé plus récemment", () => {
  const m = C.mergeCollections({ custom: {}, stamps: { "$x": 9 } }, { custom: { x: 3 }, stamps: { "$x": 1 } });
  assert.equal(m.custom.x, undefined);
});

test("fusion : ancienne sauvegarde sans tampons → sa date globale sert de tampon", () => {
  const legacy = { owned: { "a-1": true, "a-2": true }, updatedAt: 100 };
  const fresh = { owned: { "a-1": true }, stamps: { "a-2": 200 }, updatedAt: 200 };   // a-2 décochée après
  const m = C.mergeCollections(legacy, fresh);
  assert.deepEqual(Object.keys(m.owned), ["a-1"]);
});

test("fusion : égalité de tampons → la version locale gagne, et la fusion est idempotente", () => {
  const local = { owned: { k: true }, items: { k: { q: 1, c: "NM", t: 0 } }, stamps: { k: 5 } };
  const remote = { owned: { k: true }, items: { k: { q: 4, c: "", t: 0 } }, stamps: { k: 5 } };
  const m = C.mergeCollections(local, remote);
  assert.equal(m.items.k.q, 1);
  assert.ok(C.sameContent(C.mergeCollections(m, remote), m));
});

test("ensureStamps : migre une collection sans tampons", () => {
  const c = C.ensureStamps({ owned: { a: true }, custom: { b: 2 }, prefs: { wantPrefs: {} }, updatedAt: 7 });
  assert.deepEqual(c.stamps, { a: 7, "$b": 7, "#wantPrefs": 7 });
  assert.equal(C.ensureStamps({ owned: { a: true }, stamps: { a: 3 } }, 9).stamps.a, 3);
});

test("sameContent ignore la date globale", () => {
  assert.ok(C.sameContent({ owned: { a: true }, updatedAt: 1 }, { owned: { a: true }, updatedAt: 9 }));
  assert.ok(!C.sameContent({ owned: { a: true } }, { owned: { b: true } }));
});

/* ---------------- Synchro : infos d'affichage d'une carte (ownedMeta) ---------------- */
const M1 = { name: "Pikachu", set: "EV", setId: "sv01", n: "1", img: "a" }, M2 = { ...M1, img: "b" };

test("stampChanges : un changement des infos d'affichage a son propre tampon, pas celui de la carte", () => {
  const prev = { owned: { x: true }, items: { x: { q: 2, c: "NM", t: 0 } }, ownedMeta: { x: M1 } };
  const next = { ...prev, ownedMeta: { x: M2 } };
  const stamps = {};
  assert.equal(C.stampChanges(prev, next, stamps, 50), 1);
  assert.deepEqual(stamps, { "@x": 50 }, "la carte elle-même n'est pas re-datée");
});

test("sameContent voit une différence des infos d'affichage (sinon elle ne serait jamais envoyée)", () => {
  const a = { owned: { x: true }, ownedMeta: { x: M1 }, stamps: { x: 1 } };
  assert.equal(C.sameContent(a, { ...a, ownedMeta: { x: M2 } }), false);
  assert.equal(C.sameContent(a, { ...a }), true);
});

test("fusion : rafraîchir les infos d'affichage ne fait pas perdre une vraie modification de l'autre appareil", () => {
  // A a changé la quantité (t=20) ; B a seulement rafraîchi l'image plus tard (t=30)
  const A = { owned: { x: true }, items: { x: { q: 3, c: "NM", t: 0 } }, ownedMeta: { x: M1 }, stamps: { x: 20 } };
  const B = { owned: { x: true }, items: { x: { q: 1, c: "", t: 0 } }, ownedMeta: { x: M2 }, stamps: { x: 10, "@x": 30 } };
  for (const out of [C.mergeCollections(A, B), C.mergeCollections(B, A)]) {
    assert.deepEqual(out.items.x, { q: 3, c: "NM", t: 0 }, "la quantité de A gagne");
    assert.deepEqual(out.ownedMeta.x, M2, "l'image la plus récente gagne");
    assert.deepEqual(out.stamps, { x: 20, "@x": 30 });
  }
});

test("fusion : sans tampon d'infos (anciennes données), comportement inchangé ; carte retirée → pas d'infos", () => {
  const A = { owned: { x: true }, ownedMeta: { x: M1 }, stamps: { x: 20 } };
  const B = { owned: { x: true }, ownedMeta: { x: M2 }, stamps: { x: 10 } };
  assert.deepEqual(C.mergeCollections(A, B).ownedMeta.x, M1, "celles du gagnant de la carte");
  assert.deepEqual(C.mergeCollections({ ...A, ownedMeta: {} }, B).ownedMeta.x, M2, "secours si le gagnant n'en a pas");
  const retire = { owned: {}, ownedMeta: {}, stamps: { x: 40 } };
  const out = C.mergeCollections(retire, { ...B, stamps: { x: 10, "@x": 50 } });
  assert.equal(out.owned.x, undefined); assert.equal(out.ownedMeta.x, undefined);
});

/* ---------------- Listes d'échange ---------------- */
const coll = {
  owned: { "s1-1": true, "s1-2": true, "s2-7": true },
  items: { "s1-1": { q: 3, c: "EX", t: 2 }, "s1-2": { q: 1, c: "", t: 0 }, "s2-7": { q: 2, c: "", t: 5 } },
  ownedMeta: { "s1-1": meta("Salamèche", "s1", "1"), "s1-2": meta("Carapuce", "s1", "2"), "s2-7": meta("Évoli", "s2", "7") },
};

test("computeOffers : uniquement les exemplaires à échanger, plafonnés à la quantité", () => {
  const offers = C.computeOffers(coll);
  assert.deepEqual(offers.map(o => [o.card_id, o.qty, o.cond]), [["s1-1", 2, "EX"], ["s2-7", 2, ""]]);
  assert.equal(offers[0].name, "Salamèche");
  assert.equal(offers[0].set_id, "s1");
});

test("computeWants : cartes manquantes des extensions commencées seulement, exclusions et priorités", () => {
  const setCards = {
    s1: { name: "Set 1", cards: [{ id: "s1-1", name: "Salamèche", localId: "1" }, { id: "s1-2", name: "Carapuce", localId: "2" }, { id: "s1-3", name: "Bulbizarre", localId: "3", image: "img" }] },
    s2: { name: "Set 2", cards: [{ id: "s2-7", name: "Évoli", localId: "7" }, { id: "s2-8", name: "Aquali", localId: "8" }] },
    s3: { name: "Set 3 (pas commencé)", cards: [{ id: "s3-1", name: "Mew", localId: "1" }] },
  };
  const wants = C.computeWants(coll, setCards, { priority: { "s2-8": true } });
  assert.deepEqual(wants.map(w => w.card_id), ["s1-3", "s2-8"]);
  assert.equal(wants[0].img, "img");
  assert.equal(wants[1].priority, true);
  const excl = C.computeWants(coll, setCards, { excluded: ["s1"] });
  assert.deepEqual(excl.map(w => w.card_id), ["s2-8"]);
});

test("startedSets s'appuie sur l'extension enregistrée (sous-extensions) ou l'identifiant", () => {
  const c = { owned: { "cel25cc-4": true, "sv01-1": true }, ownedMeta: { "cel25cc-4": { setId: "cel25cc" } } };
  assert.deepEqual(C.startedSets(c), ["cel25cc", "sv01"]);
  assert.equal(C.idSet("swsh12.5-GG01"), "swsh12.5");
});

test("matchLists : ce que chacun peut donner à l'autre", () => {
  const mine = { offers: [{ card_id: "a" }, { card_id: "b" }], wants: [{ card_id: "x", priority: true }, { card_id: "y" }] };
  const theirs = { offers: [{ card_id: "x" }, { card_id: "z" }], wants: [{ card_id: "b" }] };
  const m = C.matchLists(mine, theirs);
  assert.deepEqual(m.iGive.map(c => c.card_id), ["b"]);
  assert.deepEqual(m.iGet.map(c => c.card_id), ["x"]);
  assert.equal(m.iGet[0].priority, true);
  assert.equal(m.mutual, true);
  assert.equal(C.matchLists({ offers: [], wants: [] }, theirs).mutual, false);
});

/* ---------------- Valeur ---------------- */
test("cardValue applique la décote d'état ; sans prix → null", () => {
  assert.equal(C.cardValue(10, "NM"), 10);
  assert.equal(C.cardValue(10, ""), 10);
  assert.equal(C.cardValue(10, "EX"), 8.5);
  assert.equal(C.cardValue(10, "PO"), 2.5);
  assert.equal(C.cardValue(null, "NM"), null);
  assert.equal(C.cardValue(0, "NM"), null);
  assert.equal(C.cardValue(3.333, "LP"), 2);
});

test("marketPrice ignore les prix perso et préfère la moyenne 30 jours", () => {
  assert.equal(C.marketPrice({ cm: { avg30: 4, trend: 9 } }), 4);
  assert.equal(C.marketPrice({ cm: { avg30: 0, avg7: null, avg: 3 } }), 3);
  assert.equal(C.marketPrice({}), null);
  assert.equal(C.marketPrice(null), null);
});

test("tradeBalance : écart, pourcentage et seuil (10 % ou 1 € minimum)", () => {
  const b = C.tradeBalance([10, 5], [14], 0.1);
  assert.equal(b.give, 15); assert.equal(b.receive, 14); assert.equal(b.gap, 1);
  assert.ok(b.balanced); assert.equal(b.favours, "them");
  assert.ok(!C.tradeBalance([30], [20], 0.1).balanced);
  assert.ok(C.tradeBalance([0.5], [1.4], 0.1).balanced);      // petites cartes : 1 € d'écart toléré
  assert.ok(C.tradeBalance([30], [20], 0.4).balanced);
});

/* ---------------- Proposition automatique ---------------- */
const cand = (id, value, priority = false) => ({ card_id: id, value, priority });

test("proposeTrade : trouve un échange équilibré qui maximise le nombre de cartes", () => {
  const give = [cand("g1", 10), cand("g2", 5), cand("g3", 5), cand("g4", 40)];
  const get = [cand("r1", 9), cand("r2", 6), cand("r3", 100)];
  const p = C.proposeTrade(give, get, { tolerance: 0.1 });
  assert.ok(p.balanced, JSON.stringify(p));
  assert.deepEqual(p.receive.sort(), ["r1", "r2"]);         // 15 €
  assert.equal(p.give.length, 2);                            // g1 + (g2 ou g3) = 15 €
  assert.ok(p.give.includes("g1"));
  assert.equal(p.gap, 0);
});

test("proposeTrade : respecte toujours le seuil quand une solution existe (essais aléatoires)", () => {
  let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 40; k++) {
    const give = Array.from({ length: 2 + Math.floor(rnd() * 8) }, (_, i) => cand("g" + i, Math.round((0.2 + rnd() * 30) * 100) / 100));
    const get = Array.from({ length: 2 + Math.floor(rnd() * 8) }, (_, i) => cand("r" + i, Math.round((0.2 + rnd() * 30) * 100) / 100));
    const p = C.proposeTrade(give, get, { tolerance: 0.1 });
    assert.ok(p && p.give.length && p.receive.length);
    const vg = p.give.reduce((s, id) => s + give.find(c => c.card_id === id).value, 0);
    const vr = p.receive.reduce((s, id) => s + get.find(c => c.card_id === id).value, 0);
    assert.equal(p.giveValue, Math.round(vg * 100) / 100);
    assert.equal(p.receiveValue, Math.round(vr * 100) / 100);
    assert.equal(p.gap, Math.round(Math.abs(vg - vr) * 100) / 100);
    // Brute force : si une paire équilibrée existe, la proposition doit l'être aussi (marge d'arrondi d'une unité)
    if (give.length <= 6 && get.length <= 6) {
      let exists = false;
      for (let a = 1; a < 1 << give.length && !exists; a++) for (let b = 1; b < 1 << get.length && !exists; b++) {
        const sa = give.reduce((s, c, i) => s + (a >> i & 1 ? c.value : 0), 0), sb = get.reduce((s, c, i) => s + (b >> i & 1 ? c.value : 0), 0);
        if (Math.abs(sa - sb) <= C.allowedGap(sa, sb, 0.1)) exists = true;
      }
      if (exists) assert.ok(p.gap <= C.allowedGap(vg, vr, 0.1) + 0.2, `cas ${k} : ${JSON.stringify(p)}`);
    }
  }
});

test("proposeTrade : les cartes prioritaires sont privilégiées à nombre égal", () => {
  const give = [cand("g1", 10)];
  const get = [cand("rA", 10), cand("rB", 10, true)];
  const p = C.proposeTrade(give, get, { tolerance: 0.1 });
  assert.deepEqual(p.receive, ["rB"]);
});

test("proposeTrade : écarte les cartes sans prix, renvoie null s'il manque un côté", () => {
  assert.equal(C.proposeTrade([cand("g", null)], [cand("r", 3)]), null);
  assert.equal(C.proposeTrade([], [cand("r", 3)]), null);
  const p = C.proposeTrade([cand("g", 3), cand("gx", null)], [cand("r", 3)]);
  assert.deepEqual(p.give, ["g"]);
});

test("proposeTrade : sans solution équilibrée, renvoie la plus proche (balanced = false)", () => {
  const p = C.proposeTrade([cand("g", 100)], [cand("r1", 5), cand("r2", 6)], { tolerance: 0.1 });
  assert.equal(p.balanced, false);
  assert.deepEqual(p.receive.sort(), ["r1", "r2"]);
  assert.equal(p.gap, 89);
});

test("proposeTrade : limite le nombre de cartes par côté", () => {
  const give = Array.from({ length: 30 }, (_, i) => cand("g" + i, 1));
  const get = Array.from({ length: 30 }, (_, i) => cand("r" + i, 1));
  const p = C.proposeTrade(give, get, { maxPerSide: 5 });
  assert.equal(p.give.length, 5); assert.equal(p.receive.length, 5);
  assert.ok(p.balanced);
});

/* ---------------- Cycle de vie & application ---------------- */
const T0 = { proposer: "A", recipient: "B", status: "pending", give: [{ card_id: "a1" }], receive: [{ card_id: "b1" }] };

test("tradeActions : qui peut faire quoi selon le statut", () => {
  assert.deepEqual(C.tradeActions(T0, "B"), ["accept", "decline", "counter"]);
  assert.deepEqual(C.tradeActions(T0, "A"), ["cancel"]);
  assert.deepEqual(C.tradeActions(T0, "Z"), []);
  const acc = { ...T0, status: "accepted", proposer_done: true };
  assert.deepEqual(C.tradeActions(acc, "A"), ["cancel"]);
  assert.deepEqual(C.tradeActions(acc, "B"), ["done", "cancel"]);
  const done = { ...T0, status: "completed", proposer_applied: true };
  assert.deepEqual(C.tradeActions(done, "A"), []);
  assert.deepEqual(C.tradeActions(done, "B"), ["apply"]);
  for (const s of ["declined", "cancelled", "countered"]) assert.deepEqual(C.tradeActions({ ...T0, status: s }, "B"), []);
});

test("tradeSides : inverse les côtés pour le destinataire", () => {
  assert.deepEqual(C.tradeSides(T0, "A"), { give: T0.give, receive: T0.receive, partner: "B" });
  assert.deepEqual(C.tradeSides(T0, "B"), { give: T0.receive, receive: T0.give, partner: "A" });
});

test("restoreContent : les cartes reviennent à la date ; aucun classeur absent de la sauvegarde n'est supprimé", () => {
  const cur = { owned: { "a-1": true, "a-2": true }, items: { "a-2": { q: 2, c: "", t: 0 } }, custom: {}, ownedMeta: {},
    prefs: { wantPrefs: { priority: { "a-9": true } }, "binder:A": { id: "A", name: "A modifié" }, "binder:B": { id: "B", name: "B récent" } } };
  const sauv = { owned: { "a-1": true }, items: {}, custom: {}, ownedMeta: {}, prefs: { "binder:A": { id: "A", name: "A ancien" }, "binder:C": { id: "C", name: "C supprimé depuis" } } };
  const r = C.restoreContent(cur, sauv);
  assert.deepEqual(r.owned, { "a-1": true }, "cartes à la date de la sauvegarde");
  assert.equal(r.prefs["binder:A"].name, "A ancien", "classeur sauvegardé : sa version sauvegardée");
  assert.equal(r.prefs["binder:B"].name, "B récent", "classeur absent de la sauvegarde : gardé");
  assert.equal(r.prefs["binder:C"].name, "C supprimé depuis", "supprimé depuis : il revient");
  assert.deepEqual(r.prefs.wantPrefs, { priority: { "a-9": true } }, "préférences absentes de la sauvegarde gardées");
  // Avec la datation : aucune pierre tombale de classeur
  const st = {}; C.stampChanges(cur, r, st, 1000);
  assert.equal(st["#binder:B"], undefined);
  // Sauvegarde antérieure aux classeurs : tous gardés
  assert.equal(C.restoreContent(cur, { owned: {} }).prefs["binder:B"].name, "B récent");
  // Sauvegarde illisible : rien
  for (const x of [null, "x", {}, { owned: [] }, { owned: "x" }]) assert.equal(C.restoreContent(cur, x), null, JSON.stringify(x));
});

test("applyTrade garde les classeurs et préférences : puis stampChanges ne les supprime pas", () => {
  const coll = { owned: { "a-1": true }, items: { "a-1": { q: 2, c: "", t: 1 } }, custom: {}, ownedMeta: {},
    prefs: { wantPrefs: { priority: {} }, "binder:b1": { id: "b1", name: "Mon classeur" } } };
  const t = { proposer: "moi", recipient: "toi", give: [{ card_id: "a-1", cond: null }], receive: [{ card_id: "a-2", cond: "NM", name: "Deux" }] };
  const { collection: next } = C.applyTrade(coll, t, "moi");
  assert.deepEqual(next.prefs["binder:b1"], { id: "b1", name: "Mon classeur" }, "le classeur est gardé");
  const stamps = {};
  C.stampChanges(coll, next, stamps, 1000);
  assert.equal(stamps["#binder:b1"], undefined, "aucune pierre tombale de classeur");
  assert.equal(typeof stamps["a-2"], "number");
});

test("applyTrade : retire les cartes données, ajoute les cartes reçues", () => {
  const mine = {
    owned: { "s-1": true, "s-2": true }, items: { "s-1": { q: 2, c: "NM", t: 1 }, "s-2": { q: 1, c: "", t: 1 } },
    ownedMeta: { "s-1": meta("A", "s", "1"), "s-2": meta("B", "s", "2") },
  };
  const t = { proposer: "me", recipient: "you", status: "completed",
    give: [{ card_id: "s-1" }, { card_id: "s-2" }, { card_id: "s-404" }],
    receive: [{ card_id: "s-9", name: "Mew", set_name: "S", set_id: "s", num: "9", cond: "EX" }, { card_id: "s-1" }] };
  const { collection: c, summary } = C.applyTrade(mine, t, "me");
  assert.deepEqual(c.items["s-1"], { q: 2, c: "NM", t: 0 });        // 2 −1 donné +1 reçu
  assert.equal(c.owned["s-2"], undefined);                          // dernier exemplaire donné
  assert.equal(c.owned["s-9"], true);
  assert.deepEqual(c.items["s-9"], { q: 1, c: "EX", t: 0 });
  assert.equal(c.ownedMeta["s-9"].name, "Mew");
  assert.deepEqual(summary, { removed: 2, added: 2, missing: ["s-404"], deja: [] });
  assert.equal(mine.owned["s-2"], true, "la collection d'origine n'est pas modifiée");
});

test("applyTrade côté destinataire", () => {
  const { collection: c } = C.applyTrade({ owned: { b1: true } }, T0, "B");
  assert.equal(c.owned.b1, undefined);
  assert.equal(c.owned.a1, true);
});

/* ---------------- État de chaque exemplaire ---------------- */
test("copyConds : sans état propre, les doubles ont l'état du 1er exemplaire", () => {
  assert.deepEqual(C.copyConds({ q: 3, c: "NM", t: 0 }), ["NM", "NM", "NM"]);
  assert.deepEqual(C.copyConds({ q: 3, c: "NM", t: 0, x: [null, "PL"] }), ["NM", "NM", "PL"]);
  assert.deepEqual(C.copyConds(undefined), [""]);
  assert.deepEqual(C.copyConds({ q: 2, c: "NM", x: ["EX", "PO", "GD"] }), ["NM", "EX"], "x tronqué à q-1");
});

test("normalizeItem : n'ajoute rien aux anciennes données, nettoie x", () => {
  assert.deepEqual(C.normalizeItem({ q: 2, c: "", t: 1 }), { q: 2, c: "", t: 1 });
  assert.deepEqual(C.normalizeItem({ q: 3, c: "NM", t: 9, x: ["NM", "zz", null] }), { q: 3, c: "NM", t: 3 });
  assert.deepEqual(C.normalizeItem({ q: 3, c: "NM", t: 0, x: ["EX", null] }), { q: 3, c: "NM", t: 0, x: ["EX"] });
  assert.deepEqual(C.normalizeItem({ q: 0, c: "??" }), { q: 1, c: "", t: 0 });
});

test("setCopyCond : chaque exemplaire a son état ; le 1er entraîne ceux qui le suivent", () => {
  let it = { q: 3, c: "NM", t: 0 };
  it = C.setCopyCond(it, 2, "PL");
  assert.deepEqual(C.copyConds(it), ["NM", "NM", "PL"]);
  it = C.setCopyCond(it, 0, "EX");                    // le 2e suit le 1er, le 3e garde son état
  assert.deepEqual(C.copyConds(it), ["EX", "EX", "PL"]);
  it = C.setCopyCond(it, 2, "EX");                    // redevient comme le 1er : plus d'état propre
  assert.deepEqual(it, { q: 3, c: "EX", t: 0 });
  assert.deepEqual(C.setCopyCond(it, 5, "PO"), it, "exemplaire hors limite ignoré");
  assert.deepEqual(C.copyConds(C.setCopyCond({ q: 2, c: "NM" }, 1, "bidon")), ["NM", ""]);
});

test("addCopy / removeCopy : le nouvel exemplaire prend l'état du 1er par défaut", () => {
  let it = C.addCopy({ q: 1, c: "NM", t: 0 });
  assert.deepEqual(it, { q: 2, c: "NM", t: 0 });
  it = C.addCopy(it, "GD");
  assert.deepEqual(C.copyConds(it), ["NM", "NM", "GD"]);
  it = C.addCopy(C.setCopyCond(it, 1, "EX"));
  assert.deepEqual(C.copyConds(it), ["NM", "EX", "GD", "NM"]);
  assert.deepEqual(C.copyConds(C.removeCopy(it)), ["NM", "EX", "GD"], "par défaut, le dernier");
  assert.deepEqual(C.copyConds(C.removeCopy(it, "EX")), ["NM", "GD", "NM"], "celui dans l'état demandé");
  assert.deepEqual(C.copyConds(C.removeCopy(it, "NM")), ["NM", "EX", "GD"], "le 1er n'est retiré qu'en dernier");
  assert.equal(C.removeCopy({ q: 1, c: "NM" }), null);
  assert.equal(C.removeCopy({ q: 3, c: "", t: 3 }).t, 2);
  assert.equal(C.addCopy({ q: 999, c: "" }).q, 999);
});

test("tradeCond et computeOffers : état des exemplaires mis à l'échange (les derniers)", () => {
  assert.equal(C.tradeCond({ q: 3, c: "NM", t: 0 }), "NM");
  assert.equal(C.tradeCond({ q: 3, c: "NM", t: 1, x: [null, "PL"] }), "PL");
  assert.equal(C.tradeCond({ q: 4, c: "NM", t: 3, x: ["EX", "EX", "PL"] }), "EX");
  const offers = C.computeOffers({ owned: { "s-1": true }, items: { "s-1": { q: 2, c: "NM", t: 1, x: ["LP"] } } });
  assert.equal(offers[0].cond, "LP");
});

test("applyTrade : donne l'exemplaire dans l'état proposé, garde l'état de celui reçu", () => {
  const mine = { owned: { "s-1": true }, items: { "s-1": { q: 3, c: "NM", t: 1, x: ["LP"] } } };
  const t = { proposer: "me", recipient: "you", status: "completed",
    give: [{ card_id: "s-1", cond: "LP" }], receive: [{ card_id: "s-1", cond: "PO" }] };
  const { collection: c } = C.applyTrade(mine, t, "me");
  assert.deepEqual(C.copyConds(c.items["s-1"]), ["NM", "NM", "PO"]);
  assert.equal(c.items["s-1"].t, 0);
});

test("addCopy à une place donnée ; keepCopy insère avant les exemplaires à l'échange", () => {
  const it = { q: 3, c: "NM", t: 1, x: [null, "PL"] };       // NM, NM, PL (le PL est à l'échange)
  assert.deepEqual(C.copyConds(C.addCopy(it, "EX", 1)), ["NM", "EX", "NM", "PL"]);
  assert.deepEqual(C.copyConds(C.addCopy(it, "EX", 0)), ["NM", "EX", "NM", "PL"], "le 1er ne bouge jamais");
  assert.deepEqual(C.copyConds(C.addCopy(it, "EX", 99)), ["NM", "NM", "PL", "EX"]);
  const k = C.keepCopy(it, "GD");
  assert.deepEqual(C.copyConds(k), ["NM", "NM", "GD", "PL"]);
  assert.equal(k.t, 1);
  assert.equal(C.tradeCond(k), "PL", "l'exemplaire à l'échange reste le même");
  assert.deepEqual(C.copyConds(C.keepCopy({ q: 2, c: "NM", t: 0 }, "LP")), ["NM", "NM", "LP"], "sans échange : à la fin");
  // Tout est à l'échange (t == q) : le 1er ne bouge pas, la carte reçue se place juste après lui.
  const all = C.keepCopy({ q: 2, c: "NM", t: 2, x: ["PL"] }, "EX");
  assert.deepEqual(C.copyConds(all), ["NM", "EX", "PL"]);
  assert.equal(all.t, 2);
});

test("applyTrade : une carte reçue n'est pas remise à l'échange", () => {
  const mine = { owned: { "s-1": true, "s-2": true },
    items: { "s-1": { q: 2, c: "NM", t: 0 }, "s-2": { q: 3, c: "NM", t: 2, x: [null, "PL"] } } };
  const t = { proposer: "me", recipient: "you", status: "completed",
    give: [{ card_id: "s-1", cond: "NM" }], receive: [{ card_id: "s-2", cond: "EX" }] };
  const { collection: c } = C.applyTrade(mine, t, "me");
  assert.deepEqual(C.copyConds(c.items["s-2"]), ["NM", "EX", "NM", "PL"]);
  assert.equal(c.items["s-2"].t, 2);
  assert.equal(C.tradeCond(c.items["s-2"]), "PL", "les mêmes exemplaires restent proposés");
});

test("propriété : toute suite d'opérations garde q états et des entrées normalisées", () => {
  let seed = 42;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 200; run++) {
    let it = { q: 1, c: "", t: 0 };
    for (let step = 0; step < 30; step++) {
      const cond = C.COND_CODES[rnd(C.COND_CODES.length)];
      switch (rnd(5)) {
        case 0: it = C.addCopy(it, rnd(2) ? cond : null, rnd(2) ? rnd(it.q + 2) : undefined); break;
        case 1: it = C.keepCopy(it, cond); break;
        case 2: it = C.removeCopy(it, rnd(2) ? cond : null) || { q: 1, c: "", t: 0 }; break;
        case 3: it = C.setCopyCond(it, rnd(it.q + 1), cond); break;
        default: it = C.normalizeItem({ ...it, t: rnd(it.q + 2) });
      }
      assert.equal(C.copyConds(it).length, it.q);
      assert.ok(it.t >= 0 && it.t <= it.q);
      assert.deepEqual(C.normalizeItem(it), it, "normalizeItem est idempotent");
      if (it.x) assert.ok(it.x.length <= it.q - 1 && it.x[it.x.length - 1] != null && !it.x.includes(it.c));
    }
  }
});

test("spareDoubles / offerAllDoubles : propose les doubles en gardant 1 exemplaire", () => {
  const coll = {
    owned: { "s-1": true, "s-2": true, "s-3": true, "s-4": true },
    items: { "s-1": { q: 3, c: "NM", t: 0, x: [null, "PL"] }, "s-2": { q: 1, c: "", t: 0 },
             "s-3": { q: 2, c: "", t: 1 }, "s-4": { q: 4, c: "", t: 1 }, "s-9": { q: 5, c: "", t: 0 } },
  };
  assert.deepEqual(C.spareDoubles(coll), { cards: 2, copies: 4, ids: ["s-1", "s-4"] }, "s-9 n'est pas possédée");
  const items = C.offerAllDoubles(coll);
  assert.deepEqual(items["s-1"], { q: 3, c: "NM", t: 2, x: [null, "PL"] }, "les états sont conservés");
  assert.equal(items["s-4"].t, 3);
  assert.deepEqual(items["s-2"], coll.items["s-2"]);
  assert.deepEqual(items["s-3"], coll.items["s-3"]);
  assert.deepEqual(items["s-9"], coll.items["s-9"]);
  assert.equal(coll.items["s-1"].t, 0, "l'original n'est pas modifié");
  assert.deepEqual(C.spareDoubles({ ...coll, items }), { cards: 0, copies: 0, ids: [] });
  // Un réglage déjà au maximum (t == q) n'est jamais baissé
  assert.deepEqual(C.spareDoubles({ owned: { a: true }, items: { a: { q: 2, c: "", t: 2 } } }).cards, 0);
  // Collection vide, carte cochée sans entrée, quantités malformées
  assert.deepEqual(C.spareDoubles({}), { cards: 0, copies: 0, ids: [] });
  assert.deepEqual(C.offerAllDoubles({}), {});
  assert.deepEqual(C.spareDoubles({ owned: { a: true } }).cards, 0);
  const odd = { owned: { a: true, b: true, d: true }, items: { a: { q: 0 }, b: { q: -3, t: 1 }, d: { q: "4", t: "1" } } };
  assert.deepEqual(C.spareDoubles(odd), { cards: 1, copies: 2, ids: ["d"] });
  assert.equal(C.offerAllDoubles(odd).d.t, 3);
});

/* ---------------- Lecture du scanner (texte lu par l'OCR) ---------------- */
// Comportement figé lors du déplacement depuis index.html (aucun changement de comportement)
const LECTURE = {"parseNums": [["025/165", [{"num": "025", "total": 165, "raw": "025/165"}]], ["O25/I65", [{"num": "025", "total": 165, "raw": "025/165"}, {"num": "25", "total": null, "raw": "25/I65"}]], ["TG05/TG30", [{"num": "TG05", "total": null, "raw": "TG05/TG30"}]], ["GG12/GG70", [{"num": "GG12", "total": null, "raw": "GG12/GG70"}]], ["SWSH050", [{"num": "SWSH050", "total": null, "promo": "swshp", "raw": "SWSH 050"}]], ["SVP 085", [{"num": "SVP085", "total": null, "promo": "svp", "raw": "SVP 085"}]], ["Pikachu 058/198 HP", [{"num": "058", "total": 198, "raw": "058/198"}]], ["12/4", []], ["abc", []], ["025 / 165 et 026/165", [{"num": "025", "total": 165, "raw": "025/165"}, {"num": "026", "total": 165, "raw": "026/165"}]], ["H12/H32", [{"num": "H12", "total": null, "raw": "H12/H32"}]], ["SV100/SV122", [{"num": "SV100", "total": null, "raw": "SV100/SV122"}]], ["|25\\102", [{"num": "25", "total": 102, "raw": "25/102"}]], ["MEP 012", [{"num": "MEP012", "total": null, "promo": "mep", "raw": "MEP 012"}]], ["1/102", [{"num": "1", "total": 102, "raw": "1/102"}]]], "nameSim": [["Pikachu", "Pikachu ex 025/165", 1], ["Dracaufeu", "Dracaufe", 0.889], ["Évoli", "evoli", 1], ["Mew", "Mewtwo", 1], ["Ronflex", "zzz", 0], ["A", "A", 0], ["Salamèche", "", 0]], "normNum": [["025", "25"], ["TG05", "TG5"], [" sv 007 ", "SV7"], ["0", "0"], ["SWSH050", "SWSH50"]], "normTxt": [["Évoli-ex", "evoliex"], ["Mr. Mime", "mrmime"], [null, ""]], "lev": [["kitten", "sitting", 3], ["", "abc", 3], ["abc", "abc", 0]], "totalVariants": [[198, [188, 190, 193, 195, 196, 798]], [102, [107, 162, 182, 702]], [30, [36, 38, 80]], [165, [155, 166, 168, 185, 765]]]};

test("parseNums : numéros de carte lus (comportement figé lors de l'extraction)", () => {
  for (const [texte, attendu] of LECTURE.parseNums) assert.deepEqual(C.parseNums(texte), attendu, texte);
});
test("nameSim, normNum, normTxt, lev, totalVariants : comportement figé lors de l'extraction", () => {
  for (const [nom, texte, s] of LECTURE.nameSim) assert.equal(Math.round(C.nameSim(nom, texte) * 1000) / 1000, s, `${nom} / ${texte}`);
  for (const [x, y] of LECTURE.normNum) assert.equal(C.normNum(x), y, x);
  for (const [x, y] of LECTURE.normTxt) assert.equal(C.normTxt(x), y, String(x));
  for (const [a, b, d] of LECTURE.lev) assert.equal(C.lev(a, b), d, `${a}/${b}`);
  for (const [t, v] of LECTURE.totalVariants) assert.deepEqual([...C.totalVariants(t)].sort((a, b) => a - b), v, String(t));
});
test("parseNums : O et I lus à la place de 0 et 1 en tête de nombre ne font plus perdre le total", () => {
  // Avant : « O25/I65 » donnait seulement 25/? (O et I pris pour des préfixes) — total 165 perdu.
  // La lecture corrigée passe en tête ; l'ancienne reste en secours (si la lettre était une trace).
  assert.deepEqual(C.parseNums("O25/I65"), [{ num: "025", total: 165, raw: "025/165" }, { num: "25", total: null, raw: "25/I65" }]);
  assert.deepEqual(C.parseNums("I25/165").map(n => n.num), ["125", "25"], "les deux numéros restent cherchés");
  assert.deepEqual(C.parseNums("I5/1O2")[0], { num: "15", total: 102, raw: "15/102" });
  // Les vrais préfixes ne bougent pas
  assert.equal(C.parseNums("TG05/TG30")[0].num, "TG05");
  assert.equal(C.parseNums("H12/H32")[0].num, "H12");
  assert.equal(C.parseNums("SV100/SV122")[0].num, "SV100");
  // Pas plus de 3 chiffres : « LO25 » garde la lecture d'avant
  assert.equal(C.parseNums("LO25/165")[0].num, "25");
});

test("lecture du scanner : ce qui compte pour reconnaître une carte", () => {
  assert.deepEqual(C.parseNums("025/165"), [{ num: "025", total: 165, raw: "025/165" }]);
  assert.equal(C.parseNums("Pikachu 058/198 HP")[0].total, 198, "numéro trouvé au milieu du texte");
  assert.deepEqual(C.parseNums("025 / 165 et 026/165").map(n => n.num), ["025", "026"]);
  assert.equal(C.parseNums("SWSH050")[0].promo, "swshp", "promo reconnue");
  assert.equal(C.parseNums("TG05/TG30")[0].num, "TG05", "galerie de dresseurs");
  assert.deepEqual(C.parseNums("12/4"), [], "total trop petit : bruit");
  assert.equal(C.normNum("025"), C.normNum("25"), "zéros de tête ignorés");
  assert.equal(C.nameSim("Dracaufeu", "Dracaufe") > 0.8, true, "faute d'OCR tolérée");
  assert.equal(C.nameSim("Ronflex", "zzz"), 0);
  assert.ok(C.totalVariants(198).has(188), "8 ↔ 9 confondus");
});

test("validPseudo", () => {
  for (const ok of ["Sacha", "ash_99", "Pi-ka"]) assert.ok(C.validPseudo(ok), ok);
  for (const ko of ["ab", "a".repeat(21), "avec espace", "é-lève", "", null]) assert.ok(!C.validPseudo(ko), String(ko));
});

/* ---------------- Journal d'utilisation ---------------- */
test("sanitizeEvent : noms connus, propriétés simples et courtes", () => {
  assert.equal(C.sanitizeEvent("pirate", {}), null);
  const e = C.sanitizeEvent("set_open", { set: "sv01", name: "x".repeat(100), n: 1.2345, ok: true, obj: { a: 1 }, "Bad-Key": 1, fn: () => 1 }, 0);
  assert.deepEqual(e.props, { set: "sv01", name: "x".repeat(60), n: 1.23, ok: true });
  assert.equal(e.at, "1970-01-01T00:00:00.000Z");
  assert.equal(C.sanitizeEvent("error", { msg: "y".repeat(500) }).props.msg.length, 160);
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ["k" + "abcdefghijklmnopqrst"[i], i]));
  assert.equal(Object.keys(C.sanitizeEvent("app_open", many).props).length, 8);
});

test("les noms d'événements de l'app sont ceux acceptés par le serveur", () => {
  const sql = require("node:fs").readFileSync(require("node:path").join(__dirname, "../supabase-setup.sql"), "utf8");
  const list = /any \(array\[([\s\S]*?)\]\)/.exec(sql)[1].match(/'([a-z_]+)'/g).map(x => x.slice(1, -1));
  assert.deepEqual([...list].sort(), [...C.EVENT_NAMES].sort());
});

test("chaque événement envoyé par l'app est un nom accepté (sinon il est jeté sans bruit)", () => {
  const fs = require("node:fs"), path = require("node:path");
  const root = path.join(__dirname, "..");
  const files = ["index.html", ...fs.readdirSync(path.join(root, "js")).map(f => "js/" + f)];
  const used = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), "utf8");
    for (const m of src.matchAll(/\btrack\??\.?\(\s*"([a-z_]+)"/g)) used.add(m[1]);
  }
  assert.ok(used.has("set_open") && used.has("print_missing"), "la recherche trouve bien les appels");
  for (const name of used) assert.ok(C.EVENT_NAMES.includes(name), `événement inconnu : ${name}`);
});

test("newDeviceId : 24 caractères acceptés par le serveur", () => {
  const id = C.newDeviceId();
  assert.match(id, /^[a-z0-9]{24}$/);
  assert.notEqual(id, C.newDeviceId());
});

/* ---------------- Images ---------------- */
test("pickThumb choisit la vignette comme srcset, la petite en économie de données", () => {
  const im = { s: "petite", l: "grande", w: [245, 600] };
  assert.equal(C.pickThumb(im, 200, 1), "petite", "écran standard : 200 px suffisent");
  assert.equal(C.pickThumb(im, 200, 2), "grande", "écran haute densité : 400 px nécessaires");
  assert.equal(C.pickThumb(im, 122, 2), "petite", "limite exacte : 244 px tiennent dans 245");
  assert.equal(C.pickThumb(im, 200, 3, true), "petite", "économie de données");
  assert.equal(C.pickThumb({ s: "seule", w: [245, 600] }, 500, 2), "seule", "pas de grande image");
  assert.equal(C.pickThumb({ ...im, m: "moyenne" }, 200, 2), "moyenne", "la taille moyenne suffit à une vignette");
  assert.equal(C.pickThumb(null, 200, 1), null);
  assert.equal(C.pickThumb(im, 200, undefined), "petite", "densité inconnue = 1");
});

/* ---------------- Exploration : un Pokémon, un illustrateur ---------------- */
test("parseExploreHash / exploreHash : aller-retour et adresses invalides", () => {
  assert.deepEqual(C.parseExploreHash("pokemon-25"), { kind: "pokemon", dexId: 25 });
  assert.deepEqual(C.parseExploreHash("illustrateur-Atsuko Nishida"), { kind: "illustrator", name: "Atsuko Nishida" });
  for (const bad of ["", null, "pokemon-", "pokemon-0", "pokemon-abc", "pokemon-12345", "illustrateur-", "illustrateur-  ", "set-sv01"])
    assert.equal(C.parseExploreHash(bad), null, String(bad));
  const q = { kind: "illustrator", name: "\"Big Mama\" Tagawa & co/1" };
  assert.deepEqual(C.parseExploreHash(decodeURIComponent(C.exploreHash(q))), q);
  assert.equal(C.exploreHash({ kind: "pokemon", dexId: 151 }), "pokemon-151");
});

test("mergeLangCards : une carte par id, la langue choisie d'abord, l'image de secours comble un manque", () => {
  const fr = [{ id: "a-1", name: "Pikachu" }, { id: "a-2", name: "Raichu", image: "fr2" }];
  const en = [{ id: "a-1", name: "Pikachu", image: "en1" }, { id: "a-2", name: "Raichu", image: "en2" }, { id: "b-3", name: "Pichu" }];
  const out = C.mergeLangCards([fr, en, "pas une liste", null]);
  assert.deepEqual(out, [
    { id: "a-1", name: "Pikachu", en: false, image: "en1" },
    { id: "a-2", name: "Raichu", image: "fr2", en: false },
    { id: "b-3", name: "Pichu", en: true },
  ]);
  assert.equal(fr[0].image, undefined, "les listes d'origine ne sont pas modifiées");
  assert.deepEqual(C.mergeLangCards([]), []);
});

test("pokemonName : le nom le plus fréquent, le plus court à égalité", () => {
  const cards = n => n.map((name, i) => ({ id: "x-" + i, name }));
  assert.equal(C.pokemonName(cards(["Pikachu V", "Pikachu", "Pikachu", "Pikachu VMAX"])), "Pikachu");
  assert.equal(C.pokemonName(cards(["Mew ex", "Mew"])), "Mew");
  assert.equal(C.pokemonName(cards(["Bb", "Aa"])), "Aa");
  assert.equal(C.pokemonName([]), null);
});

test("findIllustrators : accents et casse ignorés, exact puis début puis début d'un mot, sans doublon", () => {
  const list = ["Atsuko Nishida", "atsuko nishida", "Kagemaru Himeno", "Naoki Saito", "Yoshinobu Saito", "Ryota Saito", "Saitô Taro", "Mitsuhiro Arima"];
  assert.deepEqual(C.findIllustrators(list, "ATSUKO NISHIDA"), ["Atsuko Nishida"]);
  assert.deepEqual(C.findIllustrators(list, "saito"), ["Saitô Taro", "Naoki Saito", "Ryota Saito", "Yoshinobu Saito"]);
  assert.deepEqual(C.findIllustrators(list, "rima"), ["Mitsuhiro Arima"]);
  assert.deepEqual(C.findIllustrators(list, "saito", 2), ["Saitô Taro", "Naoki Saito"]);
  assert.deepEqual(C.findIllustrators(list, "  "), []);
  assert.deepEqual(C.findIllustrators(null, "x"), []);
});

test("bestNameMatch : « Mew » ne donne pas Mewtwo, sinon début puis contenu", () => {
  const cards = [{ id: "a", name: "Mewtwo" }, { id: "b", name: "Mew ex" }, { id: "c", name: "Mew" }, { id: "d", name: "Lien Spirituel Mewtwo" }];
  assert.equal(C.bestNameMatch(cards, "mew").id, "c");
  assert.equal(C.bestNameMatch(cards, "mewt").id, "a");
  assert.equal(C.bestNameMatch(cards, "spirituel").id, "d");
  assert.equal(C.bestNameMatch([{ id: "e", name: "Évoli" }], "evoli").id, "e");
  assert.equal(C.bestNameMatch(cards, "pikachu"), null);
  assert.equal(C.bestNameMatch(cards, ""), null);
});

test("sortBySetThenNum : extension la plus ancienne d'abord, puis numéro ; inconnues à la fin", () => {
  const rank = { base1: 0, sv01: 5 };
  const cards = [{ id: "sv01-10", localId: "10" }, { id: "zz-1", localId: "1" }, { id: "base1-58", localId: "58" },
    { id: "sv01-2", localId: "2" }, { id: "sv01-TG01", localId: "TG01" }, { id: "base1-6", localId: "6" }];
  assert.deepEqual(C.sortBySetThenNum(cards, s => rank[s]).map(c => c.id),
    ["base1-6", "base1-58", "sv01-2", "sv01-10", "sv01-TG01", "zz-1"]);
});

test("rankCardsByName : nom exact d'abord, puis extension récente, sans doublon ni accent", () => {
  const cards = [{ id: "a-1", name: "Mewtwo" }, { id: "a-2", name: "Mew" }, { id: "b-3", name: "Mew" }, { id: "b-3", name: "Mew" }, { id: "b-4", name: "Mégamew" }, { id: "b-5", name: "Pikachu" }, null];
  const rang = id => ({ a: 0, b: 1 })[id];
  const r = C.rankCardsByName(cards, ["méw"], rang, 3);
  assert.deepEqual(r.cards.map(c => c.id), ["b-3", "a-2", "a-1"]);
  assert.equal(r.total, 4);
  assert.deepEqual(C.rankCardsByName(null, ["x"], rang, 3), { total: 0, cards: [] });
  assert.equal(C.rankCardsByName(cards, [""], rang, 3).total, 0, "texte vide : rien");
});
test("pokemonHints : un Pokémon tapé dans la recherche d'extensions (suffixes de carte ignorés)", () => {
  const names = [[6, "Dracaufeu", "Charizard"], [149, "Dracolosse", "Dragonite"], [133, "Évoli", "Eevee"],
    [25, "Pikachu", "Pikachu"], [151, "Mew", "Mew"], [150, "Mewtwo", "Mewtwo"], [884, "Duralugon", "Duraludon"], [1, "Bulbizarre", "Bulbasaur"]];
  const n = (t, max) => C.pokemonHints(names, t, "fr", max).map(x => x.name);
  assert.deepEqual(n("Dracaufeu"), ["Dracaufeu"]);
  assert.deepEqual(n("drac"), ["Dracaufeu", "Dracolosse"]);
  for(const t of ["Dracaufeu ex", "DRACAUFEU-GX", "dracaufeu vmax", "Dracaufeu V", "Dracaufeu VSTAR", "Dracaufeu ex  ", "Dracaufeu Légende", "Méga-Dracaufeu ex", "M Dracaufeu EX", "mega dracaufeu"]) assert.deepEqual(n(t), ["Dracaufeu"], t);
  assert.deepEqual(n("evoli"), ["Évoli"], "sans accent");
  assert.deepEqual(n("charizard"), ["Dracaufeu"], "nom anglais");
  assert.deepEqual(n("Mew"), ["Mew", "Mewtwo"], "nom exact d'abord");
  assert.deepEqual(n("Mew", 1), ["Mew"], "au plus max");
  // Ni une lettre, ni un nombre (numéro d'extension), ni un morceau au milieu d'un nom, ni une extension
  for(const t of ["", "p", "151", "sv01", "aufeu", "Écarlate et Violet", "Évolutions à Paldea", null]) assert.deepEqual(n(t), [], String(t));
  assert.equal(C.pokemonHints(names, "drac", "fr").length <= 3, true, "3 au plus par défaut");
  assert.deepEqual(C.pokemonHints(null, "drac", "fr"), [], "liste pas encore chargée");
});

test("withEnglish : images manquantes et cartes absentes reprises de l'anglais, sans rien modifier", () => {
  const fr = { id: "s", name: "FR", cardCount: { total: 2 }, cards: [{ id: "s-1", name: "Un", image: "fr1" }, { id: "s-2", name: "Deux" }] };
  const en = { id: "s", name: "EN", cardCount: { total: 3 }, cards: [{ id: "s-1", image: "en1" }, { id: "s-2", image: "en2" }, { id: "s-3", name: "Three", image: "en3" }] };
  const avant = JSON.stringify(fr);
  const r = C.withEnglish(fr, en);
  assert.equal(r.name, "FR", "la langue choisie reste");
  assert.deepEqual(r.cards.map(c => c.id), ["s-1", "s-2", "s-3"]);
  assert.equal(r.cards[0].image, "fr1", "une image française n'est pas remplacée");
  assert.equal(r.cards[1].image, "en2", "image manquante reprise");
  assert.equal(r.cards[2].en, true, "carte absente marquée anglaise");
  assert.equal(r.cardCount.total, 3);
  assert.equal(JSON.stringify(fr), avant, "l'extension d'origine n'est pas modifiée");
  assert.deepEqual(C.withEnglish(fr, null).cards.map(c => c.id), ["s-1", "s-2"]);
  assert.equal(C.withEnglish(fr, { cards: [], cardCount: { total: 1 } }).cardCount.total, 2, "total le plus grand");
});

test("progressOf : le total ne descend jamais sous les cartes connues ; sans liste, rien d'inventé", () => {
  const ids = ["s-1", "s-2", "s-3", "s-4", "s-5", "s-6"];
  const own = o => Object.fromEntries(o.map(id => [id, true]));
  assert.deepEqual(C.progressOf(4, ids, own(["s-1", "s-2", "s-3", "s-4"]), "s"), { n: 4, total: 6 }, "4/6, pas 4/4");
  assert.deepEqual(C.progressOf(4, ids.slice(0, 5), own(["s-1", "s-5"]), "s"), { n: 2, total: 5 });
  assert.deepEqual(C.progressOf(8, ids, own(["s-1"]), "s"), { n: 1, total: 8 }, "un total officiel plus grand est gardé");
  assert.deepEqual(C.progressOf(4, [], own(["s-1"]), "s"), { n: 0, total: 4 });
  // Sans liste connue : par préfixe, sans les sous-extensions, total officiel tel quel
  assert.deepEqual(C.progressOf(4, null, own(["cel25-1", "cel25-2", "cel25cc-1", "x-1"]), "cel25", ["cel25cc"]), { n: 2, total: 4 });
  assert.deepEqual(C.progressOf(undefined, null, {}, "s"), { n: 0, total: 0 });
  assert.deepEqual(C.progressOf(2, ["s-1"], { "s-1": false }, "s"), { n: 0, total: 2 }, "une carte décochée ne compte pas");
});

test("setIdsToSave : une lecture incomplète ne réduit jamais la liste ; une lecture complète la remplace", () => {
  const avant = ["s-1", "s-2", "s-3", "s-4", "s-5", "s-6"], fr = ["s-1", "s-2", "s-3", "s-4"];
  assert.deepEqual(C.setIdsToSave(avant, fr, false), avant, "anglais absent : les 6 restent");
  assert.deepEqual(C.setIdsToSave(avant, [...fr, "s-7"], false), [...avant, "s-7"], "une carte nouvelle s'ajoute");
  assert.equal(C.setIdsToSave(null, fr, false), null, "sans liste connue : rien à écrire");
  assert.equal(C.setIdsToSave("abîmé", fr, false), null);
  assert.deepEqual(C.setIdsToSave(avant, fr, true), fr, "lecture complète plus courte : liste raccourcie");
  assert.deepEqual(C.setIdsToSave(null, fr, true), fr);
  assert.deepEqual(C.setIdsToSave(avant, null, true), []);
});

test("suggestPokemon : complétion en français, en anglais ou par numéro", () => {
  const names = [[25, "Pikachu", "Pikachu"], [26, "Raichu", "Raichu"], [6, "Dracaufeu", "Charizard"], [133, "Évoli", "Eevee"],
    [122, "M. Mime", "Mr. Mime"], [150, "Mewtwo", "Mewtwo"], [151, "Mew", "Mew"], [172, "Pichu", "Pichu"], "abîmé", [0, "x", "x"]];
  assert.deepEqual(C.suggestPokemon(names, "pi", "fr"), [{ dexId: 172, name: "Pichu", other: null }, { dexId: 25, name: "Pikachu", other: null }]);
  assert.deepEqual(C.suggestPokemon(names, "evo", "fr"), [{ dexId: 133, name: "Évoli", other: "Eevee" }]);
  assert.deepEqual(C.suggestPokemon(names, "chariz", "fr"), [{ dexId: 6, name: "Dracaufeu", other: "Charizard" }], "nom anglais accepté");
  assert.deepEqual(C.suggestPokemon(names, "chariz", "en"), [{ dexId: 6, name: "Charizard", other: "Dracaufeu" }]);
  assert.deepEqual(C.suggestPokemon(names, "mew", "fr").map(x => x.dexId), [151, 150], "le nom exact d'abord");
  assert.deepEqual(C.suggestPokemon(names, "mime", "fr").map(x => x.dexId), [122], "début d'un mot");
  assert.deepEqual(C.suggestPokemon(names, "chu", "fr").map(x => x.dexId), [172, 25, 26], "contenu");
  for (const t of ["25", "n°25", "#025", " N° 25 "]) assert.deepEqual(C.suggestPokemon(names, t, "fr").map(x => x.dexId), [25], t);
  assert.deepEqual(C.suggestPokemon(names, "999", "fr"), []);
  assert.deepEqual(C.suggestPokemon(names, "", "fr"), []);
  const more = names.concat([[16, "Roucool", "Pidgey"]]);
  assert.deepEqual(C.suggestPokemon(more, "pi", "fr").map(x => x.dexId), [172, 25, 16], "nom français d'abord, puis anglais");
  assert.deepEqual(C.suggestPokemon(more, "pi", "en").map(x => x.dexId), [172, 16, 25], "en anglais : ordre alphabétique anglais");
  assert.deepEqual(C.suggestPokemon(null, "pi", "fr"), []);
  assert.deepEqual(C.suggestPokemon(names, "pi", "fr", 1).length, 1);
});

test("rankByText : exact, début, début d'un mot, contenu", () => {
  const r = C.rankByText(["Les Saito", "Saitoh", "Naoki Saito", "Saito", "Tsaito", "Autre"], "saito", x => x);
  assert.deepEqual(r, ["Saito", "Saitoh", "Les Saito", "Naoki Saito", "Tsaito"]);
});

/* ---------------- Historique de la valeur ---------------- */
test("recordValue : un état par jour, la veille devient la référence", () => {
  let h = C.recordValue(null, "2026-12-19", { "a-1": [2, 1], "a-2": [1.5, 2] }, "avg30");
  assert.equal(h.ref, null, "premier jour : pas encore de référence");
  assert.deepEqual(h.days, [{ d: "2026-12-19", v: 5 }]);
  h = C.recordValue(h, "2026-12-19", { "a-1": [2, 1], "a-2": [1.5, 2], "a-3": [10, 1] }, "avg30");
  assert.equal(h.ref, null, "même jour : on met à jour l'état du jour, sans référence");
  assert.deepEqual(h.days, [{ d: "2026-12-19", v: 15 }]);
  h = C.recordValue(h, "2026-12-20", { "a-1": [2, 1], "a-2": [1.5, 2], "a-3": [10, 1] }, "avg30");
  assert.equal(h.ref.d, "2026-12-19", "le dernier état de la veille sert de référence");
  assert.deepEqual(h.days.map(x => x.d), ["2026-12-19", "2026-12-20"]);
  // Un jour dans le passé (horloge reculée) n'écrase pas la référence par un état « futur »
  const back = C.recordValue(h, "2026-12-18", { "a-1": [2, 1] }, "avg30");
  assert.equal(back.ref.d, "2026-12-19");
});

test("valueChange : ajouts du jour, hausses et baisses séparées", () => {
  let h = C.recordValue(null, "2026-12-19", { "a-1": [2, 1], "a-2": [5, 2], "a-3": [1, 1] }, "avg30");
  h = C.recordValue(h, "2026-12-20", {
    "a-1": [2, 1],        // inchangée
    "a-2": [4.1, 2],      // baisse : -0,90 × 2
    "a-3": [1.25, 1],     // hausse : +0,25
    "a-4": [7, 1],        // ajoutée aujourd'hui
  }, "avg30");
  const ch = C.valueChange(h);
  assert.equal(ch.since, "2026-12-19");
  assert.equal(ch.from, 13);
  assert.equal(ch.to, 18.45);
  assert.equal(ch.delta, 5.45);
  assert.equal(ch.added.value, 7);
  assert.deepEqual(ch.added.cards, [{ id: "a-4", q: 1, price: 7, value: 7 }]);
  assert.equal(ch.up.value, 0.25);
  assert.equal(ch.down.value, -1.8);
  assert.deepEqual(ch.down.cards, [{ id: "a-2", q: 2, from: 5, to: 4.1, value: -1.8 }]);
  assert.equal(Math.round((ch.added.value + ch.removed.value + ch.up.value + ch.down.value + ch.priced.value) * 100) / 100, ch.delta,
    "les postes expliquent toute la variation");
  assert.deepEqual(C.droppedCards(h), { "a-2": { from: 5, to: 4.1 } });
});

test("valueChange : doubles ajoutés, cartes retirées, baisses triées de la plus forte à la plus faible", () => {
  let h = C.recordValue(null, "2026-12-19", { "a-1": [3, 1], "a-2": [8, 1], "a-3": [10, 1], "a-4": [6, 1] }, "avg30");
  h = C.recordValue(h, "2026-12-20", { "a-1": [3, 3], "a-3": [9.5, 1], "a-4": [4, 1] }, "avg30");
  const ch = C.valueChange(h);
  assert.deepEqual(ch.added.cards, [{ id: "a-1", q: 2, price: 3, value: 6 }], "deux exemplaires de plus");
  assert.deepEqual(ch.removed.cards, [{ id: "a-2", q: 1, price: 8, value: -8 }]);
  assert.deepEqual(ch.down.cards.map(c => c.id), ["a-4", "a-3"], "la plus forte baisse d'abord");
  assert.equal(ch.delta, ch.to - ch.from);
});

test("recordValue : un prix pas encore chargé reprend le dernier prix connu (pas de fausse baisse)", () => {
  let h = C.recordValue(null, "2026-12-19", { "a-1": [4, 1], "a-2": [null, 1] }, "avg30");
  h = C.recordValue(h, "2026-12-20", { "a-1": [null, 1], "a-2": [null, 1] }, "avg30");
  assert.deepEqual(h.cur.cards["a-1"], [4, 1]);
  let ch = C.valueChange(h);
  assert.equal(ch.delta, 0);
  assert.equal(ch.down.cards.length, 0);
  // Le prix de a-2 arrive enfin : ni hausse ni ajout, mais « nouveau prix connu »
  h = C.recordValue(h, "2026-12-20", { "a-1": [4, 1], "a-2": [2, 1] }, "avg30");
  ch = C.valueChange(h);
  assert.equal(ch.priced.value, 2);
  assert.equal(ch.up.cards.length, 0);
  assert.equal(ch.added.cards.length, 0);
});

test("recordValue : changer de mode de prix ne crée pas de fausse hausse ni baisse", () => {
  let h = C.recordValue(null, "2026-12-19", { "a-1": [4, 1], "a-2": [1, 1] }, "avg30");
  h = C.recordValue(h, "2026-12-20", { "a-1": [2, 1], "a-3": [5, 1] }, "low");
  const ch = C.valueChange(h);
  assert.equal(ch.up.cards.length + ch.down.cards.length, 0);
  assert.deepEqual(ch.added.cards.map(c => c.id), ["a-3"]);
  assert.deepEqual(ch.removed.cards.map(c => c.id), ["a-2"]);
});

test("historique : borné, robuste aux données abîmées, jour local", () => {
  let h = null;
  for(let i = 1; i <= 5; i++) h = C.recordValue(h, `2026-01-0${i}`, { "a-1": [i, 1] }, "avg30", 3);
  assert.deepEqual(h.days.map(x => x.v), [3, 4, 5], "on ne garde que les derniers jours");
  assert.deepEqual(C.normalizeHistory("n'importe quoi"), C.emptyHistory());
  assert.deepEqual(C.normalizeHistory({ ref: 3, cur: { d: "x" }, days: [null, { d: "2026-01-01", v: 1 }] }),
    { ref: null, cur: null, days: [{ d: "2026-01-01", v: 1 }] });
  const ch = C.valueChange(null);
  assert.equal(ch.since, null);
  assert.equal(ch.delta, 0);
  assert.equal(C.localDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  // Quantités nulles ou négatives ignorées, prix négatif = inconnu
  const z = C.recordValue(null, "2026-01-01", { "a-1": [2, 0], "a-2": [-3, 1] }, "avg30");
  assert.deepEqual(z.cur.cards, { "a-2": [null, 1] });
});

/* ---------------- Cartes prioritaires ---------------- */
test("togglePriority : bascule, force, ne mute rien et garde les autres préférences", () => {
  const prefs = Object.freeze({ excluded: ["s9"], priority: Object.freeze({ "s1-2": true }) });
  const a = C.togglePriority(prefs, "s1-5");
  assert.deepEqual(a, { excluded: ["s9"], priority: { "s1-2": true, "s1-5": true } });
  assert.deepEqual(prefs.priority, { "s1-2": true }, "l'entrée n'est pas modifiée");
  const b = C.togglePriority(a, "s1-5");
  assert.deepEqual(b.priority, { "s1-2": true }, "deuxième appui : retirée");
  assert.deepEqual(C.togglePriority(a, "s1-5", true).priority, a.priority, "forcer à vrai : inchangé");
  assert.deepEqual(C.togglePriority(prefs, "s1-7", false).priority, { "s1-2": true }, "forcer à faux une absente : inchangé");
  assert.equal(C.isPriority(a, "s1-5"), true);
  assert.equal(C.isPriority(b, "s1-5"), false);
});
test("togglePriority : préférences absentes, identifiants invalides ou dangereux", () => {
  assert.deepEqual(C.togglePriority(undefined, "s1-1"), { priority: { "s1-1": true } });
  assert.deepEqual(C.togglePriority(null, "s1-1"), { priority: { "s1-1": true } });
  for(const bad of ["", null, 42, "__proto__", "constructor", "prototype"]){
    assert.deepEqual(C.togglePriority({ priority: {} }, bad), { priority: {} }, String(bad));
  }
  assert.equal(C.isPriority({ priority: {} }, "toString"), false, "pas de clé héritée");
  assert.equal(C.isPriority(undefined, "s1-1"), false);
  assert.equal(Object.prototype.polluted, undefined);
});
test("togglePriority + computeWants : une carte marquée ressort prioritaire, plus après retrait", () => {
  const coll = { owned: { "s1-1": true }, ownedMeta: { "s1-1": meta("A", "s1", "1") }, items: {}, custom: {} };
  const setCards = { s1: { name: "S1", cards: [{ id: "s1-1", name: "A", localId: "1" }, { id: "s1-2", name: "B", localId: "2" }] } };
  const on = C.togglePriority({}, "s1-2");
  assert.deepEqual(C.computeWants(coll, setCards, on).map(w => [w.card_id, w.priority]), [["s1-2", true]]);
  assert.deepEqual(C.computeWants(coll, setCards, C.togglePriority(on, "s1-2")).map(w => [w.card_id, w.priority]), [["s1-2", false]]);
});

/* ---------------- Import d'une sauvegarde ---------------- */
const SAUVEGARDE = () => ({ app: "cardfolio", version: 1, date: "2026-01-01",
  owned: ["s1-1", "s1-2", "s1-3"],
  details: { "s1-1": meta("A (vieux)", "s1", "1"), "s1-2": meta("B", "s1", "2"), "s1-3": meta("C", "s1", "3") },
  customPrices: { "s1-1": 3, "s1-3": 7 },
  items: { "s1-1": { q: 1, c: "PL", t: 0 }, "s1-3": { q: 2, c: "EX", t: 1 } } });

test("importBackup : une vieille sauvegarde n'écrase rien de local (quantité, état, prix, fiche)", () => {
  const local = { owned: { "s1-1": true, "s1-9": true }, items: { "s1-1": { q: 5, c: "NM", t: 1 } },
    custom: { "s1-1": 10 }, ownedMeta: { "s1-1": meta("A", "s1", "1") } };
  const { coll, report } = C.importBackup(local, SAUVEGARDE());
  assert.deepEqual(coll.items["s1-1"], { q: 5, c: "NM", t: 1 }, "exemplaires locaux gardés");
  assert.equal(coll.custom["s1-1"], 10, "prix perso local gardé");
  assert.equal(coll.ownedMeta["s1-1"].name, "A", "fiche locale gardée");
  assert.equal(coll.owned["s1-9"], true, "rien n'est retiré");
  // Cartes nouvelles : ajoutées avec leurs données
  assert.equal(coll.owned["s1-2"], true); assert.equal(coll.owned["s1-3"], true);
  assert.deepEqual(coll.items["s1-3"], { q: 2, c: "EX", t: 1 });
  assert.equal(coll.custom["s1-3"], 7);
  assert.equal(coll.ownedMeta["s1-2"].name, "B");
  assert.deepEqual(report, { added: 2, kept: 1, prio: 0, excl: 0, details: 0, prix: 0 }, "détails et prix locaux gardés : rien de récupéré");
});
test("importBackup : complète une carte possédée sans exemplaires détaillés ; idempotent ; sans mutation", () => {
  const local = Object.freeze({ owned: Object.freeze({ "s1-3": true }), items: Object.freeze({}), custom: Object.freeze({}), ownedMeta: Object.freeze({}) });
  const b = SAUVEGARDE();
  const r1 = C.importBackup(local, b);
  assert.deepEqual(r1.coll.items["s1-3"], { q: 2, c: "EX", t: 1 }, "manque complété");
  assert.deepEqual(r1.report, { added: 2, kept: 1, prio: 0, excl: 0, details: 1, prix: 1 }, "la carte déjà là reçoit ses exemplaires et son prix : c'est compté");
  const r2 = C.importBackup(r1.coll, b);
  assert.deepEqual(r2.coll, r1.coll, "importer deux fois ne change rien");
  assert.deepEqual(r2.report, { added: 0, kept: 3, prio: 0, excl: 0, details: 0, prix: 0 }, "rien de plus au 2e import");
  assert.deepEqual(b, SAUVEGARDE(), "la sauvegarde n'est pas modifiée");
});
test("importBackup : fichiers invalides et entrées dangereuses", () => {
  for(const bad of [null, 42, "x", [], {}, { owned: "s1-1" }]) assert.throws(() => C.importBackup({}, bad), /format/);
  const b = JSON.parse('{"owned":["__proto__","constructor","", 7, "s1-1", "s1-1"],' +
    '"items":{"__proto__":{"q":9},"s1-1":{"q":"abc","c":"ZZ","t":-4}},"details":{"s1-1":"pas un objet"},' +
    '"customPrices":{"__proto__":5,"s1-1":-2,"s1-2":"8","s1-4":2.5}}');
  const { coll, report } = C.importBackup(undefined, b);
  assert.deepEqual(Object.keys(coll.owned), ["s1-1"], "seuls les identifiants valides, sans doublon");
  assert.deepEqual(coll.items["s1-1"], { q: 1, c: "", t: 0 }, "exemplaires nettoyés");
  assert.equal(hasOwn(coll.ownedMeta, "s1-1"), false, "fiche invalide ignorée");
  assert.deepEqual(coll.custom, { "s1-4": 2.5 }, "seuls les prix numériques positifs");
  assert.deepEqual(report, { added: 1, kept: 0, prio: 0, excl: 0, details: 0, prix: 1 }, "le prix de s1-4 (carte non possédée) est rendu");
  assert.equal({}.q, undefined, "aucune pollution du prototype");
});
test("importBackup + stampChanges : seuls les ajouts et compléments sont tamponnés (rien de local ne repart vers le cloud)", () => {
  const local = { owned: { "s1-1": true }, items: { "s1-1": { q: 5, c: "NM", t: 1 } }, custom: { "s1-1": 10 }, ownedMeta: {}, prefs: {} };
  const { coll } = C.importBackup(local, SAUVEGARDE());
  const stamps = {};
  C.stampChanges(local, { ...coll, prefs: {} }, stamps, 123);
  // s1-2, s1-3 ajoutées (+ fiches et prix) ; fiche de s1-1 complétée (absente en local)
  assert.deepEqual(Object.keys(stamps).sort(), ["$s1-3", "@s1-1", "@s1-2", "@s1-3", "s1-2", "s1-3"]);
  assert.equal(hasOwn(stamps, "s1-1") || hasOwn(stamps, "$s1-1"), false, "exemplaires et prix locaux non retamponnés");
});
test("importBackup : cartes prioritaires ajoutées, exclusions reprises seulement sur un appareil vierge", () => {
  const b = { ...SAUVEGARDE(), wantPrefs: { priority: { "s2-1": true, "s2-2": true }, excluded: ["s7", "s8"] } };
  // Appareil déjà réglé : étoiles en plus, exclusions du fichier ignorées (elles retireraient des cartes recherchées)
  const regle = { owned: {}, items: {}, custom: {}, ownedMeta: {}, wantPrefs: { priority: { "s2-1": true, "s3-3": true }, excluded: ["s9"] } };
  const r1 = C.importBackup(regle, b);
  assert.deepEqual(Object.keys(r1.coll.wantPrefs.priority), ["s2-1", "s3-3", "s2-2"], "local d'abord, nouvelle étoile ensuite");
  assert.deepEqual(r1.coll.wantPrefs.excluded, ["s9"]);
  assert.deepEqual([r1.report.prio, r1.report.excl], [1, 0]);
  assert.deepEqual(regle.wantPrefs.priority, { "s2-1": true, "s3-3": true }, "entrée non mutée");
  // Nouveau téléphone : tout revient
  const r2 = C.importBackup({}, b);
  assert.deepEqual(r2.coll.wantPrefs, { priority: { "s2-1": true, "s2-2": true }, excluded: ["s7", "s8"] });
  assert.deepEqual([r2.report.prio, r2.report.excl], [2, 2]);
  // Sauvegarde ancienne, sans wantPrefs : les préférences locales sont rendues telles quelles (même objet)
  const r3 = C.importBackup(regle, SAUVEGARDE());
  assert.equal(r3.coll.wantPrefs, regle.wantPrefs);
  assert.deepEqual([r3.report.prio, r3.report.excl], [0, 0]);
});
test("importBackup : préférences hostiles filtrées ; aucun tampon de synchro posé pour rien", () => {
  const b = JSON.parse('{"owned":[],"wantPrefs":{"priority":{"__proto__":true,"s1-1":"oui","s1-2":1,"s1-3":true,"":true},"excluded":["__proto__",42,"s5","s5"]}}');
  const r = C.importBackup({}, b);
  assert.deepEqual(r.coll.wantPrefs, { priority: { "s1-3": true }, excluded: ["s5"] });
  assert.equal({}.polluted, undefined);
  for (const bad of [{ owned: [], wantPrefs: "x" }, { owned: [], wantPrefs: { priority: [], excluded: "s1" } }]) {
    assert.deepEqual(C.importBackup({}, bad).report, { added: 0, kept: 0, prio: 0, excl: 0, details: 0, prix: 0 });
  }
  // Rien de nouveau : `#wantPrefs` n'est pas retamponné (sinon il serait propagé et écraserait l'autre appareil)
  const local = { owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { wantPrefs: { priority: { "s1-3": true } } } };
  const sansNeuf = C.importBackup({ ...local, wantPrefs: local.prefs.wantPrefs }, { owned: [], wantPrefs: { priority: { "s1-3": true } } });
  const stamps = {};
  C.stampChanges(local, { ...local, prefs: { wantPrefs: sansNeuf.coll.wantPrefs } }, stamps, 9);
  assert.deepEqual(stamps, {});
  const avecNeuf = C.importBackup({ ...local, wantPrefs: local.prefs.wantPrefs }, { owned: [], wantPrefs: { priority: { "s1-4": true } } });
  C.stampChanges(local, { ...local, prefs: { wantPrefs: avecNeuf.coll.wantPrefs } }, stamps, 9);
  // La nouvelle priorité est datée de maintenant ; l'ancienne, sans tampon, garde la date (inconnue → 1) d'avant
  assert.deepEqual(stamps, { "#wantPrefs": 9, "#want:p:s1-3": 1, "#want:p:s1-4": 9 });
});
test("priceTotal : un prix inconnu n'est jamais compté comme 0 ; arrondi au centime", () => {
  const prix = { a: 1.1, b: 2.2, c: null, d: 0, e: NaN, f: -3, g: "4", h: 0.335 };
  assert.deepEqual(C.priceTotal(["a", "b"], id => prix[id]), { total: 3.3, known: 2, unknown: 0 }, "pas d'erreur de flottant (3.3000000000000003)");
  assert.deepEqual(C.priceTotal(["a", "c", "d", "e", "f", "g", "zz"], id => prix[id]), { total: 1.1, known: 1, unknown: 6 });
  assert.deepEqual(C.priceTotal(["h", "h"], id => prix[id]), { total: 0.68, known: 2, unknown: 0 }, "chaque prix arrondi au centime");
  assert.deepEqual(C.priceTotal([], id => prix[id]), { total: 0, known: 0, unknown: 0 });
  assert.deepEqual(C.priceTotal("pas une liste", id => 1), { total: 0, known: 0, unknown: 0 });
  assert.deepEqual(C.priceTotal(["a"], null), { total: 0, known: 0, unknown: 1 });
});

/* ---------------- Stockage plein ---------------- */
// Faux localStorage à quota (en caractères, clés comprises), qui lève comme le vrai quand il déborde
function stockage(quota, init = {}){
  const m = new Map(Object.entries(init));
  const taille = () => [...m].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get length(){ return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => (m.has(k) ? m.get(k) : null),
    setItem(k, v){ const avant = m.get(k); m.set(k, String(v)); if(taille() > quota){ if(avant == null) m.delete(k); else m.set(k, avant); throw new Error("QuotaExceededError"); } },
    removeItem: k => { m.delete(k); }, cles: () => [...m.keys()].sort(),
  };
}
test("safeSet : stockage plein, les caches réseau cèdent leur place à la collection — jamais l'inverse", () => {
  const s = stockage(200, { "pk.owned": "{}", "pk.binders": "B".repeat(20), "pk.setids.sv01": "x", "pk.binderImg.b1.cover": "I".repeat(10),
    "pk.set.fr.sv01": "S".repeat(40), "pk.serie.fr.sv": "R".repeat(20), "pk.prices": "P".repeat(30) });
  assert.equal(C.safeSet(s, "pk.owned", JSON.stringify({ "sv01-001": true, "sv01-002": true })), true);
  assert.deepEqual(s.cles(), ["pk.binderImg.b1.cover", "pk.binders", "pk.owned", "pk.prices", "pk.serie.fr.sv", "pk.setids.sv01"],
    "extensions purgées d'abord ; séries gardées (hors ligne) ; prix gardés tant que ça suffit ; données de l'utilisateur intactes");
  // Il faut plus de place : les prix partent aussi, en dernier
  assert.equal(C.safeSet(s, "pk.items", "I".repeat(35)), true);   // 235 > 200 sans purge des prix ; 196 après
  assert.equal(s.getItem("pk.prices"), null);
  assert.equal(s.getItem("pk.binders"), "B".repeat(20));
  assert.equal(s.getItem("pk.binderImg.b1.cover"), "I".repeat(10), "images de classeur protégées");
  assert.equal(s.getItem("pk.serie.fr.sv"), "R".repeat(20), "séries jamais purgées (liste des collections hors ligne)");
});
test("safeSet : un cache qui ne tient pas ne purge rien ; échec honnête si même la purge ne suffit pas", () => {
  const s = stockage(80, { "pk.owned": "O".repeat(20), "pk.set.fr.sv01": "S".repeat(30) });
  assert.equal(C.safeSet(s, "pk.set.fr.sv02", "T".repeat(40)), false, "un cache de plus ne chasse pas un autre");
  assert.equal(s.getItem("pk.set.fr.sv01"), "S".repeat(30));
  assert.equal(C.safeSet(s, "pk.items", "I".repeat(200)), false, "trop gros même après purge : signalé");
  assert.equal(s.getItem("pk.owned"), "O".repeat(20), "rien de l'utilisateur n'a été touché");
  assert.equal(C.safeSet(s, "pk.owned", "court"), true, "écriture normale");
});
test("isCacheKey : seuls les caches re-téléchargeables", () => {
  for (const k of ["pk.set.fr.sv01", "pk.serie.fr.sv", "pk.series.fr", "pk.illus.x", "pk.prices"]) assert.equal(C.isCacheKey(k), true, k);
  for (const k of ["pk.owned", "pk.items", "pk.custom", "pk.ownedMeta", "pk.wantPrefs", "pk.binders", "pk.setids.sv01",
    "pk.binderImg.b1.cover", "pk.valueHist", "pk.binderHist", "pk.pricesX", "pk.settings", null, 42]) assert.equal(C.isCacheKey(k), false, String(k));
});

/* ---------------- Décocher puis recocher ---------------- */
test("retireCard / restoreCard : recocher rend exemplaires, états et échange, sans rien muter", () => {
  const coll = Object.freeze({ owned: Object.freeze({ "s1-1": true, "s1-2": true }), custom: { "s1-1": 9 },
    items: Object.freeze({ "s1-1": { q: 3, c: "NM", t: 1, x: [null, "PL"] } }), ownedMeta: Object.freeze({ "s1-1": meta("A", "s1", "1") }) });
  const r = C.retireCard(coll, "s1-1");
  assert.deepEqual([r.coll.owned, r.coll.items, Object.keys(r.coll.ownedMeta)], [{ "s1-2": true }, {}, []]);
  assert.equal(r.coll.custom["s1-1"], 9, "le prix perso n'est pas touché");
  assert.deepEqual(r.stash.item, { q: 3, c: "NM", t: 1, x: [null, "PL"] });
  assert.equal(coll.owned["s1-1"], true, "entrée non mutée");
  const back = C.restoreCard(r.coll, "s1-1", r.stash, null);
  assert.deepEqual(back.coll.items["s1-1"], { q: 3, c: "NM", t: 1, x: [null, "PL"] });
  assert.equal(back.coll.owned["s1-1"], true);
  assert.equal(back.coll.ownedMeta["s1-1"].name, "A", "fiche gardée en secours");
  assert.deepEqual(back.restored, { q: 3, c: "NM", t: 1, x: [null, "PL"] });
  // Une fiche fraîche l'emporte sur celle du stash
  assert.equal(C.restoreCard(r.coll, "s1-1", r.stash, meta("A (nouveau)", "s1", "1")).coll.ownedMeta["s1-1"].name, "A (nouveau)");
});
test("retireCard / restoreCard : rien à garder sans détails ; rien n'est écrasé", () => {
  const sans = C.retireCard({ owned: { "s1-1": true }, items: { "s1-1": { q: 1, c: "", t: 0 } }, ownedMeta: {} }, "s1-1");
  assert.equal(sans.stash, null, "un seul exemplaire sans état : rien à rétablir");
  const r = C.retireCard({ owned: { "s1-1": true }, items: { "s1-1": { q: 2, c: "", t: 0 } }, ownedMeta: {} }, "s1-1");
  // Déjà recochée entre-temps (autre geste) : inchangée
  const deja = { owned: { "s1-1": true }, items: { "s1-1": { q: 5, c: "MT", t: 0 } }, ownedMeta: {} };
  const b1 = C.restoreCard(deja, "s1-1", r.stash, null);
  assert.equal(b1.coll, deja); assert.equal(b1.restored, null);
  // Des détails donnés depuis ne sont pas écrasés
  const b2 = C.restoreCard({ owned: {}, items: { "s1-1": { q: 4, c: "EX", t: 0 } }, ownedMeta: {} }, "s1-1", r.stash, null);
  assert.deepEqual(b2.coll.items["s1-1"], { q: 4, c: "EX", t: 0 }); assert.equal(b2.restored, null);
  // Sans stash : simple coche
  const b3 = C.restoreCard({ owned: {}, items: {}, ownedMeta: {} }, "s1-9", undefined, null);
  assert.deepEqual([b3.coll.owned, b3.coll.items, b3.restored], [{ "s1-9": true }, {}, null]);
});
test("retireCard / restoreCard + stampChanges : le retrait comme le retour partent vers le cloud", () => {
  const avant = { owned: { "s1-1": true }, items: { "s1-1": { q: 3, c: "", t: 1 } }, custom: {}, ownedMeta: {}, prefs: {} };
  const r = C.retireCard(avant, "s1-1"), st = {};
  C.stampChanges(avant, r.coll, st, 1);
  assert.deepEqual(Object.keys(st), ["s1-1"]);
  const b = C.restoreCard(r.coll, "s1-1", r.stash, null), st2 = {};
  C.stampChanges(r.coll, b.coll, st2, 2);
  assert.deepEqual(st2, { "s1-1": 2 });
  assert.deepEqual(b.coll.items, avant.items, "état final identique à l'état de départ");
});

test("messageChargement : la cause en français, sans jargon, et un nouvel essai seulement quand il a du sens", () => {
  const reseau = new TypeError("Failed to fetch");
  const coupe = C.messageChargement("cette extension", reseau, false);
  assert.equal(coupe.texte, "Impossible de charger cette extension : pas de connexion internet. Nouvel essai automatique au retour du réseau ou sur l'app.");
  assert.equal(coupe.reessai, true);
  assert.doesNotMatch(C.messageChargement("cette extension", reseau, true).texte, /Failed|fetch/);
  assert.match(C.messageChargement("cette extension", reseau, true).texte, /le réseau ne répond pas/);
  const panne = C.messageChargement("ces cartes", Object.assign(new Error("HTTP 503"), { status: 503 }), true);
  assert.match(panne.texte, /^Impossible de charger ces cartes : le service des cartes ne répond pas/);
  assert.equal(panne.reessai, true);
  for (const st of [408, 429, 500]) assert.equal(C.messageChargement("x", { status: st }, true).reessai, true);
  const absente = C.messageChargement("cette extension", { status: 404 }, true);
  assert.equal(absente.reessai, false, "une extension introuvable le restera : pas de nouvel essai");
  assert.match(absente.texte, /introuvable/);
  assert.equal(C.messageChargement("x", { status: 403 }, true).texte, "Impossible de charger x (erreur 403). Réessaie plus tard.");
  assert.equal(C.messageChargement("x", null, undefined).reessai, true, "erreur sans détail : comme le réseau");
});

// Préférences de recherche (étoiles « je la cherche en priorité », extensions « ne pas chercher ») : fusion
// élément par élément. Avant : le bloc le plus récent gagnait en entier — une étoile posée sur un appareil
// neuf avant connexion effaçait toutes celles du cloud.
const prefsVides = () => ({ owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { wantPrefs: {} }, stamps: {} });
const editePrefs = (d, w, t) => { const n = { ...d, prefs: { wantPrefs: w }, stamps: { ...d.stamps } }; C.stampChanges(d, n, n.stamps, t); return n; };
const nuage = () => ({ ...prefsVides(), prefs: { wantPrefs: { priority: { a: true, b: true }, excluded: ["sv02"] } }, stamps: { "#wantPrefs": 1000 } });

test("priorités : une étoile posée sur un appareil neuf s'ajoute à celles du cloud, sans rien effacer", () => {
  const neuf = editePrefs(prefsVides(), { priority: { c: true } }, 5000);
  const m = C.mergeCollections(neuf, nuage());
  assert.deepEqual(m.prefs.wantPrefs, { priority: { a: true, b: true, c: true }, excluded: ["sv02"] });
  assert.deepEqual(C.mergeCollections(nuage(), neuf).prefs.wantPrefs, m.prefs.wantPrefs, "même résultat dans les deux sens");
  assert.equal(C.sameContent(C.mergeCollections(m, m), m), true, "stable : les appareils ne se renvoient pas la collection");
});

test("priorités : une étoile retirée ne revient pas, même après deux synchros avec un appareil en retard", () => {
  const m = C.mergeCollections(editePrefs(prefsVides(), { priority: { c: true } }, 5000), nuage());
  const retrait = editePrefs(m, { priority: { b: true, c: true }, excluded: ["sv02"] }, 6000);
  let c = C.mergeCollections(retrait, m); c = C.mergeCollections(m, c);
  assert.deepEqual(c.prefs.wantPrefs.priority, { b: true, c: true });
  // Un appareil resté sur l'ancien état (a encore là, sans date propre) ajoute d plus tard
  const enRetard = editePrefs(nuage(), { priority: { a: true, b: true, d: true }, excluded: ["sv02"] }, 7000);
  let f = C.mergeCollections(enRetard, c); f = C.mergeCollections(c, f);
  assert.deepEqual(f.prefs.wantPrefs.priority, { b: true, c: true, d: true }, "a reste retirée, d s'ajoute");
  // Remettre l'étoile plus tard la fait revenir
  const remise = editePrefs(f, { ...f.prefs.wantPrefs, priority: { ...f.prefs.wantPrefs.priority, a: true } }, 9000);
  assert.equal(C.mergeCollections(f, remise).prefs.wantPrefs.priority.a, true);
});

test("priorités : une extension « ne pas chercher » levée ne revient pas ; une version de l'app sans tampons par élément peut encore retirer", () => {
  const m = C.mergeCollections(editePrefs(prefsVides(), { excluded: ["sv03"] }, 5000), nuage());
  assert.deepEqual(m.prefs.wantPrefs.excluded, ["sv02", "sv03"]);
  const leve = editePrefs(m, { ...m.prefs.wantPrefs, excluded: ["sv03"] }, 6000);
  const enRetard = editePrefs(nuage(), { ...nuage().prefs.wantPrefs, excluded: ["sv02", "sv04"] }, 7000);
  let f = C.mergeCollections(enRetard, C.mergeCollections(leve, m)); f = C.mergeCollections(leve, f);
  assert.deepEqual(f.prefs.wantPrefs.excluded, ["sv03", "sv04"]);
  // Ancienne version : elle retire b en ne changeant que le bloc (tampons par élément gardés tels quels)
  const ancienne = { ...m, prefs: { wantPrefs: { priority: { a: true }, excluded: m.prefs.wantPrefs.excluded } }, stamps: { ...m.stamps, "#wantPrefs": 8000 } };
  assert.deepEqual(C.mergeCollections(m, ancienne).prefs.wantPrefs.priority, { a: true });
});

// Le cloud (jsonb de PostgreSQL) rend les clés des objets dans SON ordre : longueur, puis octets.
const commeJsonb = v => {
  if (Array.isArray(v)) return v.map(commeJsonb);
  if (!v || typeof v !== "object") return v;
  const r = {};
  for (const k of Object.keys(v).sort((a, b) => Buffer.byteLength(a) - Buffer.byteLength(b) || Buffer.compare(Buffer.from(a), Buffer.from(b)))) r[k] = commeJsonb(v[k]);
  return r;
};
test("synchro : deux appareils convergent même quand le cloud réordonne les clés (aucun envoi sans fin)", () => {
  // Comme js/cloud.js : fusion avec le cloud, envoi seulement si le résultat diffère de ce qu'il contient
  const synchro = (local, nuage) => {
    const merged = nuage.doc ? C.mergeCollections(local, nuage.doc) : local;
    if (!nuage.doc || !C.sameContent(merged, nuage.doc)) { nuage.doc = commeJsonb(JSON.parse(JSON.stringify(merged))); nuage.envois++; }
    return merged;
  };
  const appareil = (cartes, etoiles, t) => {
    const n = { owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { wantPrefs: { priority: {} } }, stamps: {} };
    cartes.forEach(id => { n.owned[id] = true; n.items[id] = { q: 2, c: "NM", t: 1 }; });
    etoiles.forEach(id => { n.prefs.wantPrefs.priority[id] = true; });
    C.stampChanges({}, n, n.stamps, t);
    return n;
  };
  const nuage = { doc: null, envois: 0 };
  let a = appareil(["sv01-001"], ["swsh12.5-GG01", "sv01-002"], 100), b = appareil(["swsh1-1"], ["sv02-010"], 200);
  for (let i = 0; i < 3; i++) { a = synchro(a, nuage); b = synchro(b, nuage); }
  const apresConvergence = nuage.envois;
  for (let i = 0; i < 10; i++) { a = synchro(a, nuage); b = synchro(b, nuage); }
  assert.equal(nuage.envois, apresConvergence, "plus aucun envoi une fois d'accord");
  assert.ok(apresConvergence <= 3, `quelques envois pour converger (${apresConvergence})`);
  assert.deepEqual(Object.keys(a.prefs.wantPrefs.priority).sort(), ["sv01-002", "sv02-010", "swsh12.5-GG01"]);
  // Même contenu, autre ordre à toute profondeur : identique ; une vraie différence reste vue
  assert.equal(C.sameContent({ items: { x: { q: 1, c: "", t: 0 } } }, { items: { x: { t: 0, c: "", q: 1 } } }), true);
  assert.equal(C.sameContent({ items: { x: { q: 1 } } }, { items: { x: { q: 2 } } }), false);
  assert.equal(C.sameContent({ prefs: { wantPrefs: { excluded: ["a", "b"] } } }, { prefs: { wantPrefs: { excluded: ["b", "a"] } } }), false, "l'ordre d'une liste compte");
  // Préférences de recherche abîmées (chaîne, nombre) : la fusion ne plante pas
  assert.doesNotThrow(() => C.mergeCollections({ prefs: { wantPrefs: "x" }, stamps: {} }, { prefs: { wantPrefs: 3 }, stamps: {} }));
});

test("textMatches : la recherche ignore accents, casse, ligatures et apostrophe courbe", () => {
  assert.equal(C.textMatches("ecarlate", "Écarlate et Violet"), true);
  assert.equal(C.textMatches("salameche", "Salamèche"), true);
  assert.equal(C.textMatches("EVOLI", "Évoli"), true);
  assert.equal(C.textMatches("coeur", "Cœur de Lumière"), true);
  assert.equal(C.textMatches("l’oeuf", "L'Œuf mystère"), true, "apostrophe courbe tapée sur téléphone");
  assert.equal(C.textMatches("  paldea  ", "Évolutions à Paldea"), true);
  assert.equal(C.textMatches("mew", "Mewtwo"), true);
  assert.equal(C.textMatches("pikachu", "Salamèche"), false);
  assert.equal(C.textMatches("sv01", null, "sv01"), true, "plusieurs champs, un champ absent ignoré");
  assert.equal(C.textMatches("", "x"), true, "recherche vide : tout passe");
  assert.equal(C.textMatches("   ", "x"), true);
  assert.equal(C.searchFold("Électhor  Œ"), "electhor oe");
});

test("yieldToAccount : à la première synchro, le compte l'emporte sur ce qui a été saisi avant de se connecter ; les ajouts restent", () => {
  const compte = { owned: { "a-1": true }, items: { "a-1": { q: 5, c: "NM", t: 2 } }, custom: { "a-1": 40 }, ownedMeta: {},
    prefs: { wantPrefs: { priority: { "a-9": true } } }, stamps: { "a-1": 2000, "$a-1": 2000, "#wantPrefs": 2000, "b-1": 2500 }, updatedAt: 2500 };
  // Appareil neuf : coche a-1 (déjà au compte), prix 5, ajoute a-2 et b-1 (retirée du compte entre-temps), étoiles a-9 et a-8
  const neuf = { owned: { "a-1": true, "a-2": true, "b-1": true }, items: { "a-1": { q: 1, c: "", t: 0 } }, custom: { "a-1": 5 }, ownedMeta: {},
    prefs: { wantPrefs: { priority: { "a-9": true, "a-8": true } } }, stamps: {} };
  C.stampChanges({}, neuf, neuf.stamps, 9000);
  // Sans céder : le détail du compte est écrasé (le défaut corrigé)
  assert.deepEqual(C.mergeCollections(neuf, compte).items["a-1"], { q: 1, c: "", t: 0 });
  const m = C.mergeCollections(C.yieldToAccount(neuf, compte), compte);
  assert.deepEqual(m.items["a-1"], { q: 5, c: "NM", t: 2 }, "les 5 exemplaires NM, 2 à échanger, du compte");
  assert.equal(m.custom["a-1"], 40, "le prix saisi au compte");
  assert.equal(m.owned["a-2"], true, "l'ajout de l'appareil reste");
  assert.equal(m.owned["b-1"], true, "une carte retirée du compte puis cochée ici reste cochée (le geste le plus récent)");
  assert.deepEqual(Object.keys(m.prefs.wantPrefs.priority).sort(), ["a-8", "a-9"], "les étoiles s'additionnent");
  assert.equal(m.stamps["a-1"], 2000, "le tampon du compte, pas -1");
  // Rien n'est modifié en place ; sans rien au compte, rien ne change
  assert.equal(neuf.stamps["a-1"], 9000);
  assert.deepEqual(C.yieldToAccount(neuf, { owned: {}, stamps: {} }).stamps, neuf.stamps);
  // Données abîmées côté compte : pas d'erreur
  assert.doesNotThrow(() => C.yieldToAccount(neuf, { owned: {}, prefs: { wantPrefs: "x" }, stamps: {} }));
});

test("yieldToAccount : les étoiles anciennes de l'appareil (sans tampon propre) ne disparaissent pas en cédant au compte", () => {
  const compte = { owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { wantPrefs: { priority: { "sv01-003": true }, excluded: ["s1"] } },
    stamps: { "#wantPrefs": 2000 }, updatedAt: 2000 };
  for (const stamps of [{ "#wantPrefs": 1 }, {}, { "#wantPrefs": 9000 }]) {
    const appareil = { owned: {}, items: {}, custom: {}, ownedMeta: {}, prefs: { wantPrefs: { priority: { "sv01-002": true }, excluded: ["s8"] } }, stamps };
    const m = C.mergeCollections(C.yieldToAccount(appareil, compte), compte);
    assert.deepEqual(m.prefs.wantPrefs, { priority: { "sv01-002": true, "sv01-003": true }, excluded: ["s1", "s8"] }, JSON.stringify(stamps));
  }
});

test("cardMatches : le numéro se tape comme il est imprimé ; nom et numéro se combinent", () => {
  const pika = { localId: "001", name: "Pikachu", set: { name: "Écarlate et Violet" } };
  for (const q of ["001", "1", "001/004", "1/4", "#001", "#1", "n°1", "001 / 4", "pikachu 001", "PIKACHU", "pika", "ecarlate 1", ""])
    assert.equal(C.cardMatches(q, pika), true, q);
  for (const q of ["002", "2/4", "pikachu 002", "salameche", "10"]) assert.equal(C.cardMatches(q, pika), false, q);
  const tg = { localId: "TG01", name: "Pikachu" };
  assert.equal(C.cardMatches("tg01", tg), true);
  assert.equal(C.cardMatches("TG1", tg), true);
  assert.equal(C.cardMatches("tg01/tg30", tg), true);
  assert.equal(C.cardMatches("tg02", tg), false);
  // Comme avant : un morceau de numéro trouve encore (« 1 » trouve aussi 010 et 100)
  assert.equal(C.cardMatches("1", { localId: "010", name: "X" }), true);
  assert.equal(C.cardMatches("x", null), false);
  // Préfixe séparé par une espace ; un mot qui commence par « no » reste du texte
  for (const q of ["n° 001", "no 1", "# 1", "pikachu n° 1"]) assert.equal(C.cardMatches(q, pika), true, q);
  assert.equal(C.cardMatches("noctali", { localId: "015", name: "Noctali" }), true);
  assert.equal(C.cardMatches("no1", { localId: "015", name: "Noctali" }), false);
  // Un nom qui contient « / » entouré d'espaces se trouve encore tel quel
  assert.equal(C.cardMatches("pikachu / zekrom", { localId: "033", name: "Pikachu / Zekrom" }), true);
});

test("importStamp : ce qu'un import ajoute est daté du fichier ; une entrée retirée ici puis réimportée passe juste après son retrait", () => {
  const now = 10000;
  assert.equal(C.importStamp(undefined, now, 3000), 3000, "jamais vue ici : la date du fichier");
  assert.equal(C.importStamp(undefined, now, 99999), now, "fichier daté du futur : borné à maintenant");
  assert.equal(C.importStamp(undefined, now, NaN), 1, "date inconnue : très ancienne");
  assert.equal(C.importStamp(undefined, now, undefined), 1);
  assert.equal(C.importStamp(5000, now, 3000), 5001, "retirée ici après l'export : revient, juste après le retrait");
  assert.equal(C.importStamp(2000, now, 3000), 3000);
  assert.equal(C.importStamp(now, now, 3000), now, "jamais au-delà de maintenant");
  // Avec la fusion : une saisie plus récente du compte l'emporte ; le retrait plus ancien est battu
  const compte = { owned: { "a-1": true }, items: { "a-1": { q: 5, c: "NM", t: 2 } }, stamps: { "a-1": 8000 } };
  const importe = { owned: { "a-1": true }, items: { "a-1": { q: 1, c: "", t: 0 } }, stamps: { "a-1": C.importStamp(undefined, now, 3000) } };
  assert.deepEqual(C.mergeCollections(importe, compte).items["a-1"], { q: 5, c: "NM", t: 2 });
  const retraitAncien = { owned: {}, stamps: { "a-1": 5000 } };
  const reimporte = { owned: { "a-1": true }, items: {}, stamps: { "a-1": C.importStamp(5000, now, 3000) } };
  assert.equal(C.mergeCollections(reimporte, retraitAncien).owned["a-1"], true);
});

test("wantsToPublish : une extension pas (ou mal) chargée garde ses recherches déjà publiées, sans les cartes possédées depuis", () => {
  const coll = { owned: { "a-1": true, "b-1": true, "a-3": true }, items: {} };
  const calcule = [{ card_id: "b-2", set_id: "b", name: "B2" }];
  const avant = [
    { card_id: "a-2", set_id: "a", name: "A2", priority: false },
    { card_id: "a-3", set_id: "a", name: "A3" },          // possédée depuis : pas reprise
    { card_id: "b-2", set_id: "b", name: "B2 ancienne" },  // extension chargée : le calcul fait foi
    { card_id: "b-3", set_id: "b", name: "B3" },           // extension chargée : plus recherchée
    { card_id: "c-2", set_id: "c", name: "C2" },           // extension plus commencée
    null, { set_id: "a" },
  ];
  const r = C.wantsToPublish(calcule, ["a", "c"], avant, coll, { priority: { "a-2": true } });
  assert.deepEqual(r.map(w => w.card_id), ["b-2", "a-2"]);
  assert.equal(r[0].name, "B2");
  assert.equal(r[1].priority, true, "priorité d'aujourd'hui");
  assert.deepEqual(C.wantsToPublish(calcule, ["a"], avant, coll, { excluded: ["a"] }).map(w => w.card_id), ["b-2"], "extension exclue");
  assert.deepEqual(C.wantsToPublish(calcule, [], avant, coll, {}), calcule, "rien d'incertain : le calcul seul");
  assert.deepEqual(C.wantsToPublish(calcule, ["a"], "x", coll, {}), calcule, "précédentes illisibles : ignorées");
});

test("priceKpis : une somme de prix inconnus n'est jamais annoncée comme 0 € ; une somme partielle le dit", () => {
  // 1 possédée, 3 manquantes, aucun prix
  assert.deepEqual(C.priceKpis({ n: 1, total: 4, vOwned: 0, vMissing: 0, ownedPriced: 0, missingPriced: 0 }),
    { own: null, miss: null, missLabel: "coût des manquantes" });
  // 1 manquante sur 3 avec un prix
  assert.deepEqual(C.priceKpis({ n: 1, total: 4, vOwned: 5, vMissing: 2, ownedPriced: 1, missingPriced: 1 }),
    { own: 5, miss: 2, missLabel: "manquantes · 2 sans prix" });
  // Tout connu
  assert.deepEqual(C.priceKpis({ n: 1, total: 4, vOwned: 5, vMissing: 36.8, ownedPriced: 1, missingPriced: 3 }),
    { own: 5, miss: 36.8, missLabel: "coût des manquantes" });
  // Extension complète : rien ne manque, 0 € est vrai ; aucune possédée : 0 € de valeur est vrai
  assert.equal(C.priceKpis({ n: 4, total: 4, vOwned: 0, vMissing: 0, ownedPriced: 0, missingPriced: 0 }).miss, 0);
  assert.equal(C.priceKpis({ n: 0, total: 4, vOwned: 0, vMissing: 3, ownedPriced: 0, missingPriced: 4 }).own, 0);
  assert.deepEqual(C.priceKpis(null), { own: 0, miss: 0, missLabel: "coût des manquantes" });
});

test("wellFormed : demi-emoji et caractère nul réparés partout (clés comprises) ; rien ne change sinon", () => {
  const sain = { a: "Pikachu 😀", b: ["Évoli", { c: "ok" }], n: 3, z: null, t: true };
  assert.equal(C.wellFormed(sain), sain, "rien à réparer : même objet, pas de copie");
  assert.equal(C.wellFormed("😀"), "😀", "une paire complète est gardée");
  assert.equal(C.wellFormed("a\uD83Db"), "a\uFFFDb", "moitié haute isolée");
  assert.equal(C.wellFormed("a\uDE00b"), "a\uFFFDb", "moitié basse isolée");
  assert.equal(C.wellFormed("x\u0000y"), "xy", "nul retiré");
  assert.equal(C.wellFormed("fin\uD83D"), "fin\uFFFD");
  assert.equal(C.wellFormed("\uDE00\uD83D"), "\uFFFD\uFFFD", "basse puis haute : deux moitiés isolées");
  assert.equal(C.wellFormed("\uD83D\uD83D\uDE00"), "\uFFFD😀", "deux hautes avant une basse : la 2e forme la paire");
  assert.equal(C.wellFormed("😀😀"), "😀😀");
  // Pas de lookbehind dans les scripts de l'app : il casserait tout le fichier sur Safari iOS < 16.4
  const fs = require("fs"), path = require("path"), dir = path.join(__dirname, "../js");
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith(".js")))
    assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /\(\?<[!=]/, f);
  const abime = { prefs: { "binder:b1": { name: "Kanto \uD83D" } }, owned: { "a-1": true }, ["k\uDE00"]: 1, liste: ["ok", "\u0000"] };
  const r = C.wellFormed(abime);
  assert.deepEqual(r, { prefs: { "binder:b1": { name: "Kanto \uFFFD" } }, owned: { "a-1": true }, ["k\uFFFD"]: 1, liste: ["ok", ""] });
  assert.equal(r.owned, abime.owned, "les parties saines ne sont pas recopiées");
  assert.equal(abime.prefs["binder:b1"].name, "Kanto \uD83D", "l'original n'est pas modifié");
  assert.deepEqual(C.wellFormed(r), r, "idempotent");
  // Une clé « __proto__ » (JSON.parse) reste une clé, sans toucher au prototype
  const piege = JSON.parse('{"__proto__": {"x": "\\ud83d"}, "y": 1}');
  const p = C.wellFormed(piege);
  assert.equal(Object.getPrototypeOf(p), Object.prototype);
  assert.deepEqual(Object.keys(p), ["__proto__", "y"]);
  assert.equal(p["__proto__"].x, "\uFFFD");
  assert.equal({}.x, undefined, "aucune pollution");
  // Le JSON produit ne contient plus de moitié isolée
  assert.doesNotMatch(JSON.stringify(r), /\\ud8[0-9a-f]{2}|\\udc[0-9a-f]{2}|\\u0000/i);
});

test("undoCheckAll : « Annuler » après « Tout cocher » ne retire que les cartes non retouchées", () => {
  const coll = Object.freeze({
    owned: Object.freeze({ "s1-1": true, "s1-2": true, "s1-3": true, "s1-9": true }),
    items: Object.freeze({ "s1-2": { q: 2, c: "NM", t: 0 } }),
    ownedMeta: Object.freeze({ "s1-1": meta("A", "s1", "1"), "s1-2": meta("B", "s1", "2"), "s1-3": meta("C (image à jour)", "s1", "3"), "s1-9": meta("Z", "s1", "9") }),
    custom: { "s1-1": 4 }
  });
  // s1-9 était déjà possédée : elle n'est pas dans le geste ; s1-4 a été décochée entre-temps
  const r = C.undoCheckAll(coll, ["s1-1", "s1-2", "s1-3", "s1-4", "__proto__", 7]);
  assert.deepEqual(r.undone, ["s1-1", "s1-3"], "meta rafraîchie = pas une retouche ; un double, si");
  assert.deepEqual(Object.keys(r.coll.owned).sort(), ["s1-2", "s1-9"]);
  assert.deepEqual(Object.keys(r.coll.ownedMeta).sort(), ["s1-2", "s1-9"]);
  assert.deepEqual(r.coll.items, { "s1-2": { q: 2, c: "NM", t: 0 } }, "exemplaires gardés");
  assert.equal(r.coll.custom["s1-1"], 4, "le prix perso n'est pas touché");
  assert.equal(coll.owned["s1-1"], true, "entrée non mutée");
  assert.equal(C.undoCheckAll(coll, []).coll, coll, "rien à annuler : même référence");
  assert.equal(C.undoCheckAll(coll, null).undone.length, 0);
  // Le retrait se propage : tamponné ici, il l'emporte à la fusion sur la copie cloud plus ancienne
  const stamps = {};
  C.stampChanges(coll, r.coll, stamps, 200);
  assert.equal(stamps["s1-1"], 200, "carte retirée tamponnée");
  const ici = { ...r.coll, stamps }, cloud = { ...coll, stamps: { "s1-1": 100, "s1-3": 100 } };
  const m = C.mergeCollections(ici, cloud);
  assert.equal(!!m.owned["s1-1"], false, "le retrait gagne à la synchro");
  assert.equal(!!m.owned["s1-3"], false);
  assert.equal(m.owned["s1-2"], true);
});

test("stepQty : « − » puis « + » sur la fiche rend l'exemplaire retiré à l'identique (état propre, échange)", () => {
  const item = Object.freeze({ q: 3, c: "NM", t: 3, x: Object.freeze(["EX", "PL"]) });
  // Avant : « − » coupait l'état « PL » et l'échange, « + » rajoutait un exemplaire « comme le 1er »
  const moins = C.stepQty(item, -1, []);
  assert.deepEqual(moins.item, { q: 2, c: "NM", t: 2, x: ["EX"] });
  assert.deepEqual(moins.lost, { n: 3, c: "PL", t: true }, "ce qui part est dit");
  const plus = C.stepQty(moins.item, +1, moins.pile);
  assert.deepEqual(plus.item, C.normalizeItem(item), "rétabli à l'identique");
  assert.deepEqual(plus.restored, { n: 3, c: "PL", t: true });
  assert.deepEqual(plus.pile, []);
  assert.deepEqual(item.x, ["EX", "PL"], "entrée non mutée");
  // Plusieurs « − » puis « + » : un par un, dans l'ordre inverse ; ensuite « + » ajoute un neuf
  const a = C.stepQty(item, -1, []), b = C.stepQty(a.item, -1, a.pile);
  assert.deepEqual(b.item, { q: 1, c: "NM", t: 1 });
  const c1 = C.stepQty(b.item, +1, b.pile);
  assert.deepEqual(c1.item, a.item, "« − − + » rend l'état intermédiaire exact");
  assert.deepEqual(c1.restored, { n: 2, c: "EX", t: true });
  const c2 = C.stepQty(c1.item, +1, c1.pile);
  assert.deepEqual(c2.item, C.normalizeItem(item));
  const c3 = C.stepQty(c2.item, +1, c2.pile);
  assert.deepEqual(c3.item, { q: 4, c: "NM", t: 3, x: ["EX", "PL"] }, "pile vide : un exemplaire neuf");
  assert.equal(c3.restored, null);
  // Une retouche entre les deux (état, échange, synchro) : « + » ordinaire et pile oubliée
  const retouche = C.normalizeItem({ ...moins.item, t: 1 });
  const p2 = C.stepQty(retouche, +1, moins.pile);
  assert.deepEqual(p2.item, { q: 3, c: "NM", t: 1, x: ["EX"] });
  assert.deepEqual(p2.pile, []);
  // Rien à dire quand l'exemplaire retiré était « comme le 1er » et pas à l'échange
  assert.equal(C.stepQty({ q: 2, c: "NM", t: 0 }, -1, []).lost, null);
  // Un seul exemplaire : « − » ne fait rien ici (décocher est un autre geste)
  const un = C.stepQty({ q: 1, c: "NM", t: 0 }, -1, []);
  assert.deepEqual([un.item.q, un.pile.length], [1, 0]);
  // Pile illisible : traitée comme vide
  assert.equal(C.stepQty({ q: 1 }, +1, "x").item.q, 2);
  const pile = [Object.freeze({ q: 2, c: "", t: 0 })];
  C.stepQty({ q: 1, c: "", t: 0 }, +1, pile);
  assert.equal(pile.length, 1, "pile reçue non mutée");
});

test("tradeNote / tradeRecovery : un échange validé dont la réponse s'est perdue s'applique une fois, pas deux", () => {
  const t = { id: "t1", proposer: "moi", recipient: "x", status: "completed", proposer_applied: false, recipient_applied: false,
    give: [{ card_id: "a-1", cond: "NM" }], receive: [{ card_id: "a-9", cond: "EX" }] };
  const avant = { owned: { "a-1": true }, items: { "a-1": { q: 2, c: "NM", t: 1 } }, custom: {}, ownedMeta: {}, prefs: {} };
  const note = C.tradeNote(avant, t, "moi");
  assert.deepEqual(note, { trade: "t1", cards: { "a-1": { o: true, i: { q: 2, c: "NM", t: 1 } }, "a-9": { o: false, i: null } } });
  // Le serveur l'a marqué appliqué ; la collection n'a pas bougé (jsonb a pu réordonner les clés) → appliquer ici
  const fait = { ...t, proposer_applied: true };
  const reordonne = { ...avant, items: { "a-1": { t: 1, c: "NM", q: 2 } } };
  assert.equal(C.tradeRecovery(reordonne, note, fait, "moi"), "apply");
  // Appliqué depuis un autre appareil (déjà synchronisé ici) : cartes changées → ne pas appliquer deux fois
  const ailleurs = C.applyTrade(avant, t, "moi").collection;
  assert.equal(C.tradeRecovery(ailleurs, note, fait, "moi"), "changed");
  // Pas encore appliqué côté serveur : le chemin normal (bouton, autoApply) s'en charge
  assert.equal(C.tradeRecovery(avant, note, t, "moi"), "keep");
  // Échange annulé, autre échange, autre compte, note illisible : oublier
  assert.equal(C.tradeRecovery(avant, note, { ...fait, status: "cancelled" }, "moi"), "forget");
  assert.equal(C.tradeRecovery(avant, note, { ...fait, id: "t2" }, "moi"), "forget");
  assert.equal(C.tradeRecovery(avant, note, fait, "autre"), "forget");
  assert.equal(C.tradeRecovery(avant, null, fait, "moi"), "forget");
  assert.equal(C.tradeRecovery(avant, { trade: "t1", cards: "x" }, fait, "moi"), "forget");
  // Côté destinataire : ses propres cartes et son propre drapeau
  const noteR = C.tradeNote(avant, t, "x");
  assert.deepEqual(Object.keys(noteR.cards).sort(), ["a-1", "a-9"]);
  assert.equal(C.tradeRecovery(avant, noteR, fait, "x"), "keep", "le drapeau du destinataire n'est pas levé");
  assert.equal(C.tradeRecovery(avant, noteR, { ...t, recipient_applied: true }, "x"), "apply");
  // Identifiants piégés ignorés
  assert.deepEqual(C.tradeNote(avant, { ...t, receive: [{ card_id: "__proto__" }, { card_id: 7 }, null] }, "moi").cards, { "a-1": { o: true, i: { q: 2, c: "NM", t: 1 } } });
});

test("nameVariants / rankCardsByName : apostrophes droite et courbe, « oe » et « œ » (TCGdex compare tel quel)", () => {
  assert.deepEqual(C.nameVariants("d'Alola"), ["d'Alola", "d\u2019Alola"]);
  assert.deepEqual(C.nameVariants("d\u2019Alola"), ["d\u2019Alola", "d'Alola"], "iPhone : apostrophe courbe par défaut");
  assert.deepEqual(C.nameVariants("coeur"), ["coeur", "c\u0153ur"]);
  assert.deepEqual(C.nameVariants("Coeur d'or"), ["Coeur d'or", "Coeur d\u2019or", "C\u0153ur d'or", "C\u0153ur d\u2019or"]);
  assert.deepEqual(C.nameVariants("  Pikachu  "), ["Pikachu"], "rien à varier : une seule requête");
  assert.deepEqual(C.nameVariants(""), []);
  assert.deepEqual(C.nameVariants(null), []);
  assert.ok(C.nameVariants("l'oeuf d'oeuf'").length <= 4, "jamais plus de 4 requêtes");
  // Classement : « N’s Zoroark » tapé classe « N's Zoroark », « coeur » classe « Cœur de dresseur »
  const cartes = [{ id: "sv01-001", name: "N's Zoroark" }, { id: "sv01-002", name: "C\u0153ur de dresseur" }, { id: "sv01-003", name: "Pikachu" }];
  assert.deepEqual(C.rankCardsByName(cartes, ["N\u2019s zoroark"], () => 1, 6).cards.map(c => c.id), ["sv01-001"]);
  assert.deepEqual(C.rankCardsByName(cartes, ["coeur"], () => 1, 6).cards.map(c => c.id), ["sv01-002"]);
  assert.equal(C.rankCardsByName(cartes, ["pika"], () => 1, 6).total, 1, "le reste inchangé");
});

test("parseEuros : un montant se lit pareil quelle que soit la langue du navigateur", () => {
  const ok = t => { const p = C.parseEuros(t); assert.equal(p.ok, true, t); return p.value; };
  const non = t => assert.deepEqual(C.parseEuros(t), { ok: false }, t);
  assert.equal(ok("4,50"), 4.5, "virgule (avant, en anglais : 450)");
  assert.equal(ok("4.50"), 4.5);
  assert.equal(ok(" 4,5 € "), 4.5);
  assert.equal(ok("1 200,50"), 1200.5, "espace des milliers");
  assert.equal(ok("1\u202f200,50"), 1200.5, "espace fine insécable");
  assert.equal(ok("0"), 0);
  assert.equal(ok("12"), 12);
  assert.equal(ok(""), null, "vide : rien");
  assert.equal(ok("   "), null);
  assert.equal(ok(null), null);
  for(const t of ["4,,5", "4..5", "1e3", "-5", "abc", "4,555", "1.200", "1.200,50", "4,", ",5", "99999999",
    "4 50", "1 2,5", "12 00", "€4€"]) non(t);   // espaces : seulement entre groupes de trois chiffres
  non("12 345 678");   // bien formé mais trop grand
  assert.equal(ok("€ 12,00"), 12);
  assert.equal(ok("1 200"), 1200);
});

test("cardNeighbors : la carte d'avant et d'après dans la grille affichée, sans boucler", () => {
  const l = ["a", "b", "c"];
  assert.deepEqual(C.cardNeighbors(l, "b"), { i: 1, n: 3, prev: "a", next: "c" });
  assert.deepEqual(C.cardNeighbors(l, "a"), { i: 0, n: 3, prev: null, next: "b" }, "première : pas de précédente");
  assert.deepEqual(C.cardNeighbors(l, "c"), { i: 2, n: 3, prev: "b", next: null }, "dernière : pas de suivante (pas de bouclage)");
  assert.deepEqual(C.cardNeighbors(l, "z"), { i: -1, n: 3, prev: null, next: null }, "hors de la suite : aucune voisine");
  assert.deepEqual(C.cardNeighbors(["a"], "a"), { i: 0, n: 1, prev: null, next: null });
  assert.deepEqual(C.cardNeighbors(null, "a"), { i: -1, n: 0, prev: null, next: null });
  assert.deepEqual(C.cardNeighbors(l, null), { i: -1, n: 3, prev: null, next: null });
});

test("swipeAxis : l'axe n'est décidé qu'après 10 px, un défilement en biais reste vertical", () => {
  assert.equal(C.swipeAxis(5, 5), null, "trop court");
  assert.equal(C.swipeAxis(9, 0), null);
  assert.equal(C.swipeAxis(12, 0), "x");
  assert.equal(C.swipeAxis(-12, 3), "x");
  assert.equal(C.swipeAxis(3, 14), "y");
  assert.equal(C.swipeAxis(11, 10), "y", "à peu près en diagonale : on laisse défiler");
  assert.equal(C.swipeAxis(13, 10), "x", "nettement plus horizontal");
  assert.equal(C.swipeAxis(NaN, 0), null);
});

test("swipeVerdict : assez loin ou lancé vite, dans le bon sens", () => {
  const w = 390;
  assert.equal(C.swipeVerdict({ dx: -120, ms: 600, width: w }), "next", "un quart de la largeur vers la gauche : suivante");
  assert.equal(C.swipeVerdict({ dx: 120, ms: 600, width: w }), "prev", "vers la droite : précédente");
  assert.equal(C.swipeVerdict({ dx: -80, ms: 600, width: w }), null, "lent et court : la fiche revient en place");
  assert.equal(C.swipeVerdict({ dx: -40, ms: 60, width: w }), "next", "lancer rapide");
  assert.equal(C.swipeVerdict({ dx: -25, ms: 20, width: w }), null, "un frôlement, même rapide, n'enchaîne pas");
  assert.equal(C.swipeVerdict({ dx: -70, ms: 900, width: 200 }), "next", "fenêtre étroite : 60 px suffisent");
  assert.equal(C.swipeVerdict({ dx: -59, ms: 900, width: 200 }), null);
  assert.equal(C.swipeVerdict({ dx: -150, ms: 900, width: w, vx: 0.3 }), null, "ramené vers la droite avant de lâcher : annulé");
  assert.equal(C.swipeVerdict({ dx: -150, ms: 900, width: w, vx: 0.05 }), "next", "un tremblement final ne compte pas");
  assert.equal(C.swipeVerdict({ dx: -40, ms: 900, width: w, vx: -0.6 }), "next", "vitesse finale fournie : elle prime");
  assert.equal(C.swipeVerdict({ dx: 0, ms: 10, width: w }), null);
  assert.equal(C.swipeVerdict(), null);
});

test("restoreSelection : la sélection gardée revient, sans les cartes devenues indisponibles", () => {
  const give = [{ card_id: "a" }, { card_id: "b" }], get = [{ card_id: "x" }, { card_id: "y" }];
  assert.deepEqual(C.restoreSelection({ give: ["a"], receive: ["y"] }, give, get), { give: ["a"], receive: ["y"], dropped: 0 });
  assert.deepEqual(C.restoreSelection({ give: ["a", "z"], receive: ["y", "w"] }, give, get), { give: ["a"], receive: ["y"], dropped: 2 },
    "cartes qui ne sont plus proposées : retirées et comptées");
  assert.deepEqual(C.restoreSelection({ give: ["a", "a"], receive: [] }, give, get), { give: ["a"], receive: [], dropped: 0 }, "doublons ignorés");
  assert.deepEqual(C.restoreSelection({ give: [], receive: ["x"] }, give, get), { give: [], receive: ["x"], dropped: 0 }, "un seul côté suffit");
  assert.equal(C.restoreSelection({ give: ["z"], receive: ["w"] }, give, get), null, "plus rien de disponible : on repart de la proposition");
  assert.equal(C.restoreSelection({ give: [], receive: [] }, give, get), null, "tout décoché : rien à reprendre");
  assert.equal(C.restoreSelection(null, give, get), null, "rien de gardé");
  assert.equal(C.restoreSelection(undefined, give, get), null);
  assert.equal(C.restoreSelection({ give: ["a"] }, null, undefined), null, "listes absentes");
  const saved = { give: ["a", "z"], receive: ["y"] };
  C.restoreSelection(saved, give, get);
  assert.deepEqual(saved, { give: ["a", "z"], receive: ["y"] }, "la sélection gardée n'est pas modifiée");
});

test("estInjoignable / causeRecherche : une panne n'est pas « rien trouvé »", () => {
  const e = st => Object.assign(new Error("x"), st ? { status: st } : {});
  for(const st of [500, 502, 503, 504, 408, 429]) assert.equal(C.estInjoignable(e(st)), true, `HTTP ${st}`);
  for(const st of [400, 404, 403]) assert.equal(C.estInjoignable(e(st)), false, `HTTP ${st} : réponse, pas panne`);
  assert.equal(C.estInjoignable(new TypeError("Failed to fetch")), true, "réseau coupé");
  assert.equal(C.estInjoignable(new SyntaxError("JSON")), true, "réponse illisible");
  assert.equal(C.estInjoignable(null), false);
  assert.equal(C.causeRecherche(e(503), true), "le service des cartes ne répond pas pour le moment");
  assert.equal(C.causeRecherche(e(503), false), "le service des cartes ne répond pas pour le moment", "un statut prouve que le réseau répond");
  assert.equal(C.causeRecherche(new TypeError("x"), false), "pas de connexion internet");
  assert.equal(C.causeRecherche(new TypeError("x"), true), "le réseau ne répond pas");
  assert.equal(C.causeRecherche(null, undefined), "le réseau ne répond pas");
});

test("messageFiltre : une carte cachée par le filtre est signalée, pas « aucune carte »", () => {
  assert.equal(C.messageFiltre("Pikachu", "missing", 1), "« Pikachu » : tu l'as déjà (1 carte).");
  assert.equal(C.messageFiltre(" pika ", "missing", 2), "« pika » : tu les as déjà (2 cartes).");
  assert.equal(C.messageFiltre("Mew", "owned", 1), "« Mew » : 1 carte trouvée, aucune cochée.");
  assert.equal(C.messageFiltre("Mew", "owned", 3), "« Mew » : 3 cartes trouvées, aucune cochée.");
  assert.equal(C.messageFiltre("Mew", "trade", 2), "« Mew » : 2 cartes trouvées, aucune à échanger.");
  assert.equal(C.messageFiltre("Mew", "all", 2), null, "sans filtre : rien à dire de plus");
  assert.equal(C.messageFiltre("Mew", "missing", 0), null, "rien nulle part : le message habituel");
  assert.equal(C.messageFiltre("  ", "missing", 2), null, "pas de recherche");
  assert.equal(C.messageFiltre("Mew", "inconnu", 2), null);
});

test("prixApresPanne : la version anglaise injoignable n'efface pas un prix connu", () => {
  const ancien = { v: 2, t: 1000, cm: { avg30: 12 }, tp: { u: 1, v: { normal: { m: 9 } } }, r: "Rare" };
  const neuf = { v: 2, t: 99999, r: "Rare Holo" };
  const g = C.prixApresPanne(ancien, neuf);
  assert.deepEqual(g.cm, { avg30: 12 }, "le prix Cardmarket connu est gardé");
  assert.equal(g.t, 1000, "sa date est gardée : il reste à actualiser");
  assert.equal(g.r, "Rare Holo", "la rareté du jour est prise");
  assert.deepEqual(g.tp, ancien.tp);
  assert.deepEqual(C.prixApresPanne(ancien, { ...neuf, tp: { u: 2, v: {} } }).tp, { u: 2, v: {} }, "un prix américain neuf remplace l'ancien");
  // Sans prix connu : un prix américain seul est gardé mais jamais « frais »
  const tp = C.prixApresPanne(null, { v: 2, t: 99999, tp: { u: 3, v: {} }, r: null });
  assert.equal(tp.t, 0); assert.deepEqual(tp.tp, { u: 3, v: {} });
  // Rien de connu ni de neuf : ne rien écrire (pas de faux « pas de prix » frais 24 h)
  assert.equal(C.prixApresPanne(undefined, neuf), null);
  assert.equal(C.prixApresPanne({ v: 2, t: 5, r: null }, neuf), null, "ancienne entrée sans prix : rien de mieux à garder");
  // Un neuf avec prix Cardmarket passe tel quel
  const avec = { v: 2, t: 7, cm: { avg30: 3 } };
  assert.equal(C.prixApresPanne(ancien, avec), avec);
  // Rien n'est modifié
  assert.equal(ancien.t, 1000); assert.equal(neuf.t, 99999); assert.equal(neuf.cm, undefined);
});

test("saisieNumero : un numéro tapé sans « / » (clavier de téléphone) vaut le numéro avec « / »", () => {
  for(const [q, attendu] of [["025 165", "025/165"], ["025-165", "025/165"], ["025.165", "025/165"], [" 25 165 ", "25/165"],
    ["TG05 TG30", "TG05/TG30"], ["SWSH050 - SWSH100", "SWSH050/SWSH100"], ["025 – 165", "025/165"], ["025,165", "025/165"],
    ["tg05 TG30", "tg05/TG30"]]) assert.equal(C.saisieNumero(q), attendu, q);
  for(const q of ["025/165", "Pikachu", "Porygon 2", "SWSH 050", "25", "Dracaufeu ex", "1 2", "25 7", "025 1650", "Mew 151",
    "me02 025", "xy1 12", "sv1 25", "TG05 GG30"]) assert.equal(C.saisieNumero(q), q, `inchangé : ${q}`);   // préfixes différents : pas un « n°/total »
  assert.equal(C.saisieNumero(null), "");
  // Le résultat est bien lu comme un numéro par parseNums
  assert.equal(C.parseNums(C.saisieNumero("025 165"))[0].num, C.parseNums("025/165")[0].num);
  assert.equal(C.parseNums(C.saisieNumero("TG05 TG30")).length, C.parseNums("TG05/TG30").length);
});

test("importBackup : détails et prix perso RÉCUPÉRÉS sur des cartes déjà là sont comptés (pas « Rien de nouveau »)", () => {
  // Carte gardée, décochée par erreur puis recochée (exemplaires perdus), prix perso effacé
  const local = { owned: { "s1-1": true, "s1-2": true, "s1-4": true }, items: { "s1-4": { q: 1, c: "", t: 0 } }, custom: {}, ownedMeta: {} };
  const backup = { version: 2, owned: ["s1-1", "s1-2", "s1-4"],
    items: { "s1-1": { q: 3, c: "NM", t: 2 }, "s1-2": { q: 1, c: "", t: 0 }, "s1-4": { q: 4, c: "", t: 0 } },
    customPrices: { "s1-1": 12, "s9-9": 3 } };
  const { coll, report } = C.importBackup(local, backup);
  assert.deepEqual(coll.items["s1-1"], { q: 3, c: "NM", t: 2 });
  assert.equal(report.added, 0);
  assert.equal(report.details, 1, "s1-1 : 3 exemplaires dont 2 à l'échange ; s1-2 (1 exemplaire, rien) et s1-4 (entrée locale gardée) ne comptent pas");
  assert.equal(report.prix, 2, "prix perso rendus, y compris pour une carte non possédée");
  // État seul, ou états des doubles : comptés aussi
  const r = C.importBackup({ owned: { a1: true, a2: true }, items: {}, custom: {}, ownedMeta: {} },
    { owned: ["a1", "a2"], items: { a1: { q: 1, c: "EX", t: 0 }, a2: { q: 2, c: "", t: 0, x: ["GD"] } } });
  assert.equal(r.report.details, 2);
});

test("ficheChangee : possession, détails, prix perso et priorité de LA carte ouverte", () => {
  const base = { owned: { "a-1": true }, items: { "a-1": { q: 2, c: "", t: 0 } }, custom: { "a-1": 3 }, wantPrefs: { priority: { "a-2": true } } };
  const avec = patch => ({ ...base, ...patch });
  const rien = { fiche: false, prix: false, prio: false };
  assert.deepEqual(C.ficheChangee(base, avec({}), "a-1"), rien, "rien de changé");
  assert.deepEqual(C.ficheChangee(base, avec({ owned: {} }), "a-1"), { ...rien, fiche: true }, "décochée");
  assert.deepEqual(C.ficheChangee(base, avec({ items: { "a-1": { q: 3, c: "", t: 0 } } }), "a-1"), { ...rien, fiche: true }, "exemplaires");
  assert.deepEqual(C.ficheChangee(base, avec({ custom: { "a-1": 4 } }), "a-1"), { ...rien, prix: true }, "prix perso changé");
  assert.deepEqual(C.ficheChangee(base, avec({ custom: {} }), "a-1"), { ...rien, prix: true }, "prix perso effacé");
  assert.deepEqual(C.ficheChangee(base, avec({ wantPrefs: {} }), "a-2"), { ...rien, prio: true }, "priorité retirée");
  assert.deepEqual(C.ficheChangee(base, avec({ wantPrefs: { priority: { "a-2": true, "a-1": true } } }), "a-1"), { ...rien, prio: true }, "priorité ajoutée");
  // Une AUTRE carte a changé : rien pour celle-ci
  assert.deepEqual(C.ficheChangee(base, avec({ custom: { "a-1": 3, "a-9": 1 }, items: { ...base.items, "a-9": { q: 2, c: "", t: 0 } },
    wantPrefs: { priority: { "a-2": true, "a-9": true } } }), "a-1"), rien);
  // Ancien appelant (sans custom ni wantPrefs dans prev) : rien de signalé pour eux, sans planter
  assert.deepEqual(C.ficheChangee({ owned: base.owned, items: base.items }, avec({ custom: {}, wantPrefs: {} }), "a-2"), rien);
  // Clé héritée : jamais lue comme une carte
  assert.deepEqual(C.ficheChangee(base, base, "__proto__"), rien);
  assert.deepEqual(C.ficheChangee(null, undefined, "a-1"), rien);
});

test("cartesPossedees : mes cartes cochées avec un nom enregistré, au format d'une recherche (hors ligne)", () => {
  // Clé piégée « __proto__ » (clé propre, comme dans un JSON synchronisé) : jamais lue comme une carte
  const owned = JSON.parse('{"sv01-004": true, "sv02-001": true, "sv01-009": true, "sv01-002": false, "__proto__": true}');
  assert.ok(Object.keys(owned).includes("__proto__"), "la clé piégée existe bien");
  const ownedMeta = { "sv01-004": meta("Dracaufeu ex", "sv01", "004"), "sv02-001": { name: "Évoli", set: "Évolutions à Paldea", n: "", img: "https://x/y" },
    "sv01-002": meta("Salamèche", "sv01", "002"), "sv01-009": { name: "  " } };
  const l = C.cartesPossedees(owned, ownedMeta);
  assert.deepEqual(l.map(c => c.id).sort(), ["sv01-004", "sv02-001"], "décochée, sans nom ou nom vide : ignorées");
  assert.deepEqual(l.find(c => c.id === "sv01-004"), { id: "sv01-004", name: "Dracaufeu ex", localId: "004", image: null, setName: "SV01" });
  assert.deepEqual(l.find(c => c.id === "sv02-001"), { id: "sv02-001", name: "Évoli", localId: "001", image: "https://x/y", setName: "Évolutions à Paldea" }, "n° repris de l'identifiant");
  // Classées comme une recherche : « evoli » trouve « Évoli »
  assert.deepEqual(C.rankCardsByName(l, ["evoli"], () => 0, 6).cards.map(c => c.id), ["sv02-001"]);
  assert.deepEqual(C.cartesPossedees(null, null), []);
  assert.deepEqual(C.cartesPossedees({ "a-1": true }, null), [], "sans fiches : rien (jamais deviné)");
});

test("ficheDe / ficheIncomplete : une fiche en anglais faute de français est marquée, puis réécrite au retour du français", () => {
  const setFr = { id: "sv01", name: "Écarlate et Violet" }, setEn = { id: "sv01", name: "Scarlet & Violet" };
  const fr = { id: "sv01-004", name: "Dracaufeu ex", localId: "004", image: "https://i/fr" };
  const en = { id: "sv01-004", name: "Charizard ex", localId: "004", image: "https://i/en", en: true };
  // Français : fiche comme avant, sans marque
  assert.deepEqual(C.ficheDe(fr, setFr, "fr"), { name: "Dracaufeu ex", set: "Écarlate et Violet", setId: "sv01", n: "004", img: "https://i/fr" });
  // Panne du français : anglais, marqué
  const fEn = C.ficheDe(en, setEn, "fr");
  assert.deepEqual(fEn, { name: "Charizard ex", set: "Scarlet & Violet", setId: "sv01", n: "004", img: "https://i/en", en: true });
  // App réglée en anglais : jamais marquée (rien à réparer)
  assert.equal("en" in C.ficheDe(en, setEn, "en"), false);
  // Une fiche française déjà connue n'est jamais remplacée par l'anglais (image complétée seulement)
  const ancienne = { name: "Dracaufeu ex", set: "Écarlate et Violet", setId: "sv01", n: "004", img: null };
  assert.deepEqual(C.ficheDe(en, setEn, "fr", ancienne), { ...ancienne, img: "https://i/en" });
  // … mais une ancienne fiche ANGLAISE, si (elle ne protège rien)
  assert.equal(C.ficheDe(fr, setFr, "fr", fEn).name, "Dracaufeu ex");
  assert.equal(C.ficheDe(en, setEn, "fr", fEn).en, true);
  // Réparation : la fiche anglaise est incomplète dès que la carte est connue en français, une seule fois
  assert.equal(C.ficheIncomplete(fEn, fr, "fr"), true, "le français est revenu : à réécrire");
  assert.equal(C.ficheIncomplete(fEn, en, "fr"), false, "toujours en anglais (carte absente du français) : pas de réécriture en boucle");
  assert.equal(C.ficheIncomplete(fEn, fr, "en"), false, "app en anglais : rien à réparer");
  const reparee = C.ficheDe(fr, setFr, "fr", fEn);
  assert.equal(C.ficheIncomplete(reparee, fr, "fr"), false, "réparée : plus rien à faire");
  // Extension en anglais (liste des séries chargée pendant la panne) sur une carte française : marquée aussi, et pas
  // « réparée » tant que l'extension reste anglaise (sinon nom d'extension anglais figé pour toujours — testeur)
  const fSet = C.ficheDe(fr, { ...setEn, en: true }, "fr");
  assert.deepEqual(fSet, { name: "Dracaufeu ex", set: "Scarlet & Violet", setId: "sv01", n: "004", img: "https://i/fr", en: true });
  assert.equal(C.ficheIncomplete(fSet, fr, "fr", { ...setEn, en: true }), false, "extension toujours anglaise : on attend");
  assert.equal(C.ficheIncomplete(fSet, fr, "fr", setFr), true, "extension française : réécrite");
  // Les règles d'avant restent
  assert.equal(C.ficheIncomplete(null, fr, "fr"), true);
  assert.equal(C.ficheIncomplete({ name: "x", img: "i" }, fr, "fr"), true, "sans extension");
  assert.equal(C.ficheIncomplete({ name: "x", setId: "sv01", img: null }, fr, "fr"), true, "sans image alors que la carte en a une");
  // La réparation ne touche que la fiche de la carte : un seul tampon
  const prev = { owned: { "sv01-004": true }, items: {}, custom: {}, ownedMeta: { "sv01-004": fEn }, prefs: {} };
  const next = { ...prev, ownedMeta: { "sv01-004": reparee } };
  const stamps = {};
  assert.equal(C.stampChanges(prev, next, stamps, 1000), 1);
  assert.deepEqual(Object.keys(stamps), ["@sv01-004"]);
});

test("fiche provisoire : carte cochée hors ligne, avec le nom de la liste d'où elle vient", () => {
  assert.equal(C.ficheProvisoire("sv01-003", "", "Écarlate"), null);
  assert.equal(C.ficheProvisoire("sv01-003", "sv01-003", "Écarlate"), null, "jamais l'identifiant pris pour un nom");
  assert.equal(C.ficheProvisoire("sv01-003", undefined), null);
  const f = C.ficheProvisoire("sv01-003", " Carapuce ", "Écarlate et Violet");
  assert.deepEqual(f, { name: "Carapuce", n: "003", img: null, prov: true, set: "Écarlate et Violet" });
  assert.deepEqual(C.ficheProvisoire("sv01-003", "Carapuce", "", 7), { name: "Carapuce", n: "7", img: null, prov: true });
  // Extension chargée en anglais (panne du français) : le nom de la liste n'est pas figé, la carte anglaise le remplace
  // en restant à réécrire (marque `en`)
  const en = C.ficheDe({ name: "Squirtle", localId: "003", image: "https://x/003", en: true }, { id: "sv01", name: "Scarlet & Violet" }, "fr", f);
  assert.equal(en.name, "Squirtle"); assert.equal(en.en, true); assert.equal(C.ficheIncomplete(en, { image: "https://x/003" }, "fr"), true);
  // Retrouvée par la recherche hors ligne
  assert.deepEqual(C.cartesPossedees({ "sv01-003": true }, { "sv01-003": f }).map(x => [x.name, x.localId, x.setName]), [["Carapuce", "003", "Écarlate et Violet"]]);
  // À compléter à l'ouverture de l'extension (même pour une carte sans image)
  assert.equal(C.ficheIncomplete(f, { image: null }, "fr"), true);
  const complete = C.ficheDe({ name: "Carapuce", localId: "003", image: "https://x/003" }, { id: "sv01", name: "Écarlate et Violet" }, "fr", f);
  assert.deepEqual(complete, { name: "Carapuce", set: "Écarlate et Violet", setId: "sv01", n: "003", img: "https://x/003" });
  assert.equal(C.ficheIncomplete(complete, { image: "https://x/003" }, "fr"), false);
});

test("synchro : une fiche provisoire (sans extension) ne remplace pas une fiche complète, même plus récente", () => {
  const provisoire = { name: "Carapuce", n: "003", img: null, prov: true, set: "Écarlate et Violet" };
  const complete = { name: "Carapuce", set: "Écarlate et Violet", setId: "sv01", n: "003", img: "https://x/003" };
  const col = (m, t) => ({ owned: { "sv01-003": true }, items: {}, ownedMeta: { "sv01-003": m }, prefs: {}, stamps: { "sv01-003": t, "@sv01-003": t }, updatedAt: t });
  for(const [a, b] of [[col(provisoire, 2000), col(complete, 1000)], [col(complete, 1000), col(provisoire, 2000)]])
    assert.deepEqual(C.mergeCollections(a, b).ownedMeta["sv01-003"], complete);
  // Deux fiches complètes : la plus récente gagne, comme avant
  const autre = { ...complete, img: "https://y/003" };
  assert.deepEqual(C.mergeCollections(col(autre, 2000), col(complete, 1000)).ownedMeta["sv01-003"], autre);
  // Seule une fiche provisoire existe : elle est gardée
  assert.deepEqual(C.mergeCollections(col(provisoire, 2000), { owned: {}, items: {}, ownedMeta: {}, prefs: {}, stamps: {}, updatedAt: 0 }).ownedMeta["sv01-003"], provisoire);
});

test("historique de valeur importé : jours manquants ajoutés, rien d'écrasé, fichier non fiable filtré", () => {
  const snap = (d, cards) => ({ d, mode: "trend", cards });
  const local = { ref: null, cur: snap("2026-12-28", { "sv01-001": [2, 1] }), days: [{ d: "2026-12-28", v: 2 }] };
  const fichier = { ref: snap("2026-12-20", { "sv01-001": [1.5, 1] }), cur: snap("2026-12-21", { "sv01-001": [1.8, 1], "x": "cassé", "y": [1, -2] }),
    days: [{ d: "2026-12-20", v: 1.5 }, { d: "2026-12-21", v: 1.8 }, { d: "2026-12-28", v: 999 }, { d: "pas-une-date", v: 1 }, { d: "2026-12-22", v: -5 },
      { d: "2026-12-23", v: "3" }, null, { d: "2027-01-05", v: 4 }, { d: "2026-12-21", v: 7 }] };
  const r = C.importHistory(local, fichier, "2026-12-28");
  assert.deepEqual(r.hist.days, [{ d: "2026-12-20", v: 1.5 }, { d: "2026-12-21", v: 1.8 }, { d: "2026-12-28", v: 2 }], "le jour de l'appareil garde sa valeur ; entrées invalides et futures écartées");
  assert.equal(r.jours, 2);
  assert.deepEqual(r.hist.cur, local.cur, "aujourd'hui reste celui de l'appareil");
  assert.deepEqual(r.hist.ref, { d: "2026-12-21", mode: "trend", cards: { "sv01-001": [1.8, 1] } }, "point de comparaison : le plus récent du fichier, nettoyé");
  // L'appareil a déjà un point de comparaison : gardé
  const avecRef = { ...local, ref: snap("2026-12-27", { "sv01-001": [1.9, 1] }) };
  assert.deepEqual(C.importHistory(avecRef, fichier, "2026-12-28").hist.ref, avecRef.ref);
  // Rien d'utilisable : inchangé
  assert.deepEqual(C.importHistory(local, "n'importe quoi", "2026-12-28"), { hist: C.normalizeHistory(local), jours: 0 });
  assert.equal(C.importHistory(local, { days: [{ d: "2026-12-28", v: 1 }] }, "2026-12-28").jours, 0);
  // La valeur se calcule sur l'historique importé (la courbe d'avant revient)
  assert.equal(C.valueChange(r.hist).since, "2026-12-21");
  // 365 jours au plus
  const longs = Array.from({ length: 400 }, (_, i) => ({ d: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10), v: 1 }));
  assert.equal(C.importHistory(C.emptyHistory(), { days: longs }, "2026-12-28").hist.days.length, 365);
});

test("historique de valeur importé : un identifiant hostile (constructor, toString) ne fait pas planter le calcul", () => {
  const local = { ref: null, cur: { d: "2026-12-28", mode: "avg30", cards: { "sv01-001": [2, 1] } }, days: [] };
  for (const id of ["constructor", "toString", "hasOwnProperty"]) {
    const r = C.importHistory(local, { cur: { d: "2026-12-01", mode: "avg30", cards: { [id]: [1, 1] } } }, "2026-12-28");
    assert.doesNotThrow(() => C.valueChange(r.hist), id);
    // Au jour suivant aussi (l'historique est enregistré puis relu au démarrage)
    assert.doesNotThrow(() => C.valueChange(C.recordValue(r.hist, "2026-12-29", { "sv01-001": [2, 1] }, "avg30")), id);
  }
});

test("historique de valeur importé : le jour même n'est pas annoncé « récupéré » (l'appareil le réécrit aussitôt)", () => {
  assert.equal(C.importHistory(C.emptyHistory(), { days: [{ d: "2026-12-28", v: 5 }] }, "2026-12-28").jours, 0);
});

test("historique de valeur importé : point de comparaison seulement du même mode de prix, jamais vide", () => {
  const local = { ref: null, cur: { d: "2026-12-28", mode: "avg30", cards: { "sv01-001": [2, 1] } }, days: [] };
  const f = mode => ({ cur: { d: "2026-12-20", mode, cards: { "sv01-001": [1000, 1] } } });
  assert.equal(C.importHistory(local, f("low"), "2026-12-28", "avg30").hist.ref, null, "« le plus bas » ne sert pas de comparaison à « moyenne 30 j »");
  assert.equal(C.importHistory(local, f("avg30"), "2026-12-28", "avg30").hist.ref.d, "2026-12-20");
  // Toutes les cartes invalides : pas de point de comparaison (sinon fausse hausse « cartes ajoutées »)
  assert.equal(C.importHistory(local, { cur: { d: "2026-12-20", mode: "avg30", cards: { "constructor": [1, 1], "x y": [1, 1] } } }, "2026-12-28", "avg30").hist.ref, null);
});

test("historique de valeur importé : les Zarbi « exu-! » et « exu-? » sont de vraies cartes", () => {
  const local = { ref: null, cur: { d: "2026-12-28", mode: "avg30", cards: {} }, days: [] };
  const r = C.importHistory(local, { cur: { d: "2026-12-20", mode: "avg30", cards: { "exu-!": [1, 1], "exu-?": [2, 1] } } }, "2026-12-28", "avg30");
  assert.deepEqual(Object.keys(r.hist.ref.cards).sort(), ["exu-!", "exu-?"]);
});


test("échange appliqué : seules des valeurs sûres venues de l'autre personne entrent dans ma collection", () => {
  const me = "moi", t = { proposer: "lui", recipient: me, status: "completed",
    give: [
      { card_id: "s-1", name: "Pikachu", set_id: "../../x", set_name: "Écarlate", num: "1", img: "https://pisteur.example/p?u=1" },
      { card_id: "constructor", name: "Piège", img: null },
      { card_id: "__proto__", name: "Piège" },
      { card_id: "exu-!", name: "Zarbi !", set_id: "exu", num: "!", img: "https://assets.tcgdex.net/fr/ex/exu/!" },
      { card_id: "s-2", name: "Carapuce", set_id: "s", img: "https://assets.tcgdex.net/fr/sv/sv03/025", cond: "NM" },
      { card_id: "s-3", name: "Bulbizarre", cond: "\"><img src=x>" },
    ],
    receive: [{ card_id: "constructor", name: "x" }] };
  const { collection: c, summary } = C.applyTrade({ owned: {}, items: {}, ownedMeta: {} }, t, me);
  assert.equal(summary.added, 4, "les deux identifiants pièges sont ignorés");
  assert.equal(summary.removed, 0, "l'identifiant piège du côté donné ne retire rien");
  assert.equal(c.items["s-2"].c, "NM", "état connu gardé");
  assert.equal(c.items["s-3"].c, "", "état inconnu écarté");
  assert.deepEqual(c.ownedMeta["s-1"], { name: "Pikachu", set: "Écarlate", setId: "s", n: "1", img: null }, "image étrangère et extension fabriquée écartées");
  assert.equal(c.ownedMeta["exu-!"].img, null, "image hors du modèle sûr (« ! ») : écartée");
  assert.equal(c.ownedMeta["exu-!"].setId, "exu");
  assert.ok(c.owned["exu-!"], "le Zarbi « exu-! » est bien ajouté");
  assert.equal(c.ownedMeta["s-2"].img, "https://assets.tcgdex.net/fr/sv/sv03/025", "image TCGdex gardée");
  assert.equal(Object.prototype.hasOwnProperty.call(c.items, "constructor"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(c.owned, "constructor"), false);
  assert.equal(C.imageSure("javascript:alert(1)"), null);
});

test("échange appliqué après un « − » fait à la main depuis l'accord : la carte n'est pas retirée une 2e fois", () => {
  const t = { id: "t1", proposer: "moi", recipient: "lui", status: "completed",
    give: [{ card_id: "s-1", name: "Pikachu" }, { card_id: "s-2", name: "Salamèche" }], receive: [] };
  const avant = { owned: { "s-1": true, "s-2": true }, items: { "s-1": { q: 2, c: "", t: 1 }, "s-2": { q: 2, c: "", t: 1 } }, ownedMeta: {} };
  const accord = C.noteAccord(avant, t, "moi");
  assert.deepEqual(accord, { trade: "t1", q: { "s-1": 2, "s-2": 2 }, avant: [] });
  // Pikachu remis et retiré à la main (« − ») avant la confirmation de l'autre ; Salamèche non
  const apres = { ...avant, items: { ...avant.items, "s-1": { q: 1, c: "", t: 1 } } };
  const { collection: c, summary } = C.applyTrade(apres, t, "moi", accord);
  assert.ok(c.owned["s-1"], "le dernier Pikachu reste");
  assert.equal(c.items["s-1"].q, 1);
  assert.equal(c.items["s-1"].t, 0, "il n'est plus marqué « à échanger »");
  assert.equal(c.items["s-2"].q, 1, "Salamèche est bien retiré par l'échange");
  assert.deepEqual(summary, { removed: 1, added: 0, missing: [], deja: ["s-1"] });
  // Sans note (appareil qui n'a pas vu l'accord) : comme avant
  assert.equal(C.applyTrade(apres, t, "moi").collection.owned["s-1"], undefined);
  // Note d'un autre échange : ignorée
  assert.equal(C.applyTrade(apres, t, "moi", { ...accord, trade: "t2" }).collection.owned["s-1"], undefined);
  // Carte décochée à la main : pas « introuvable », déjà retirée
  const sans = { ...apres, owned: { "s-2": true }, items: { "s-2": apres.items["s-2"] } };
  assert.deepEqual(C.applyTrade(sans, t, "moi", accord).summary, { removed: 1, added: 0, missing: [], deja: ["s-1"] });
  // Note hostile : sans effet
  assert.doesNotThrow(() => C.applyTrade(apres, t, "moi", { trade: "t1", q: { "constructor": 5, "s-1": "x" } }));
});

test("note d'accord : sans les cartes qu'un autre échange terminé depuis a données", () => {
  const t1 = { id: "t1", proposer: "moi", recipient: "lui", status: "completed", proposer_applied: true, updated_at: "2026-12-28T12:00:00Z", give: [{ card_id: "s-1" }] };
  const t2 = { ...t1, id: "t2" };
  const accord = { trade: "t2", q: { "s-1": 3, "s-2": 1, "constructor": 1 }, at: Date.parse("2026-12-28T10:00:00Z") };
  // t1 terminé APRÈS la note de t2 : sa baisse de Pikachu n'est pas un retrait à la main
  assert.deepEqual(C.accordUtile(accord, t2, [t1, t2], "moi").q, { "s-2": 1 });
  // t1 terminé bien AVANT la note : déjà compté dans la quantité notée
  assert.deepEqual(C.accordUtile(accord, t2, [{ ...t1, updated_at: "2026-12-27T10:00:00Z" }, t2], "moi").q, { "s-1": 3, "s-2": 1 });
  // Échange d'autres personnes, ou annulé : sans effet
  assert.deepEqual(C.accordUtile(accord, t2, [{ ...t1, proposer: "a", recipient: "b" }, { ...t1, status: "cancelled" }], "moi").q, { "s-1": 3, "s-2": 1 });
  // Date inconnue : dans le doute, pas de protection
  assert.deepEqual(C.accordUtile(accord, t2, [{ ...t1, updated_at: undefined }], "moi").q, { "s-2": 1 });
  assert.equal(C.accordUtile({ ...accord, trade: "t9" }, t2, [], "moi"), null);
  // Bout à bout : deux échanges acceptés donnant chacun un Pikachu (3 → 1)
  const coll = { owned: { "s-1": true }, items: { "s-1": { q: 2, c: "", t: 1 } }, ownedMeta: {} };   // t1 déjà appliqué
  const r = C.applyTrade(coll, t2, "moi", C.accordUtile({ trade: "t2", q: { "s-1": 3 }, at: accord.at }, t2, [t1, t2], "moi"));
  assert.equal(r.collection.items["s-1"].q, 1);
  assert.deepEqual(r.summary.deja, []);
});

test("note d'accord sans horloge : seuls les échanges déjà appliqués à l'instant de la note sont ignorés", () => {
  const vieux = { id: "t0", proposer: "moi", recipient: "lui", status: "completed", proposer_applied: true, updated_at: "2030-01-01T00:00:00Z", give: [{ card_id: "s-1" }] };
  const t1 = { id: "t1", proposer: "moi", recipient: "lui", status: "completed", proposer_applied: false, updated_at: "2000-01-01T00:00:00Z", give: [{ card_id: "s-1" }] };
  const t2 = { id: "t2", proposer: "moi", recipient: "lui", status: "accepted", give: [{ card_id: "s-1" }] };
  const coll = { owned: { "s-1": true }, items: { "s-1": { q: 3, c: "", t: 2 } }, ownedMeta: {} };
  const note = C.noteAccord(coll, t2, "moi", [vieux, t1, t2]);
  assert.deepEqual(note.avant, ["t0"], "t0 déjà appliqué par moi ; t1 terminé mais pas encore appliqué ici");
  // t1 appliqué après la note : la protection saute pour sa carte, quelle que soit l'heure (même « 2000 »)
  assert.deepEqual(C.accordUtile({ ...note, at: Date.now() }, { ...t2, status: "completed" }, [vieux, { ...t1, proposer_applied: true }, t2], "moi").q, {});
  // t1 terminé mais pas encore appliqué ici : son retrait n'est pas dans ma collection, la protection reste
  assert.deepEqual(C.accordUtile({ ...note, at: Date.now() }, { ...t2, status: "completed" }, [vieux, t1, t2], "moi").q, { "s-1": 3 });
  // Seul t0, déjà compté : la protection reste
  assert.deepEqual(C.accordUtile({ ...note, at: Date.now() }, { ...t2, status: "completed" }, [vieux, t2], "moi").q, { "s-1": 3 });
});


test("échange appliqué : une carte reçue déjà ajoutée à la main depuis l'accord est signalée, jamais sautée", () => {
  const t = { id: "t1", proposer: "lui", recipient: "moi", status: "completed", receive: [], give: [{ card_id: "s-1", name: "Pikachu" }, { card_id: "s-2", name: "Salamèche" }] };
  const avant = { owned: { "s-1": true }, items: { "s-1": { q: 1, c: "", t: 0 } }, ownedMeta: {} };
  const note = C.noteAccord(avant, t, "moi", []);
  assert.deepEqual(note.recu, { "s-1": 1, "s-2": 0 });
  // Salamèche reçu en main et coché avant la confirmation de l'autre
  const apres = { owned: { ...avant.owned, "s-2": true }, items: { ...avant.items, "s-2": { q: 1, c: "", t: 0 } }, ownedMeta: {} };
  const { collection: c, summary } = C.applyTrade(apres, t, "moi", C.accordUtile({ ...note, at: Date.now() }, t, [t], "moi"));
  assert.equal(c.items["s-2"].q, 2, "l'ajout est fait quand même (la hausse pouvait venir d'un booster)");
  assert.equal(c.items["s-1"].q, 2);
  assert.deepEqual(summary.enPlus, ["s-2"], "Salamèche signalé, Pikachu non");
  assert.equal(summary.added, 2);
  // Sans note, ou ancienne note sans « recu » : rien de signalé (et le résumé ne change pas de forme)
  assert.equal("enPlus" in C.applyTrade(apres, t, "moi").summary, false);
  assert.equal("enPlus" in C.applyTrade(apres, t, "moi", { trade: "t1", q: {}, avant: [] }).summary, false);
  // Un autre échange terminé depuis la note m'a apporté Salamèche : sa hausse n'est pas un ajout à la main
  const u = { id: "t0", proposer: "elle", recipient: "moi", status: "completed", recipient_applied: true, receive: [], give: [{ card_id: "s-2" }] };
  assert.equal("enPlus" in C.applyTrade(apres, t, "moi", C.accordUtile({ ...note, at: Date.now() }, t, [u, t], "moi")).summary, false);
  // Note hostile : sans effet
  assert.doesNotThrow(() => C.applyTrade(apres, t, "moi", { trade: "t1", q: {}, recu: { constructor: 5, "s-2": "x" } }));
});

// Un jour « AAAA-MM-JJ » s'affiche ce jour-là dans tous les fuseaux (avant : minuit UTC → la veille au Québec)
test("dateJour : un jour sans heure vaut midi local ; un horodatage est lu tel quel", () => {
  const d = C.dateJour("2026-12-01");
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2026, 11, 1, 12]);
  assert.equal(C.dateJour("2023-03-31").getDate(), 31);
  const t = "2026-12-01T23:30:00Z";
  assert.equal(C.dateJour(t).getTime(), Date.parse(t));
  assert.ok(isNaN(C.dateJour("").getTime()));
  assert.ok(isNaN(C.dateJour(undefined).getTime()));
  assert.ok(isNaN(C.dateJour("n'importe quoi").getTime()));
  assert.equal(C.dateJour("2024-02-29").getDate(), 29);
  for (const faux of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-00-00", "2026-12-32"]) assert.ok(isNaN(C.dateJour(faux).getTime()), faux);
});

// « dracaufeu ex » (comme on le dit) trouve « Dracaufeu-ex » (comme TCGdex l'écrit), et la saisie passe avant le
// nom de Pokémon deviné (avant : les « Dracaufeu » tout court venaient d'abord — avocat)
test("recherche : le tiret vaut une espace, l'autre forme du suffixe est demandée, la saisie passe d'abord", () => {
  assert.equal(C.searchFold("Dracaufeu-ex"), "dracaufeu ex");
  assert.equal(C.searchFold("Porygon\u2011Z"), "porygon z");
  assert.ok(C.textMatches("dracaufeu ex", "Dracaufeu-ex"));
  assert.ok(C.textMatches("porygon-z", "Porygon Z"));
  assert.ok(C.cardMatches("dracaufeu ex 006", { name: "Dracaufeu-ex", localId: "006" }));
  assert.deepEqual(C.nameVariants("dracaufeu ex"), ["dracaufeu ex", "dracaufeu-ex"]);
  assert.deepEqual(C.nameVariants("Dracaufeu-EX"), ["Dracaufeu-EX", "Dracaufeu EX"]);
  assert.deepEqual(C.nameVariants("Mew - V"), ["Mew - V", "Mew V"]);
  assert.deepEqual(C.nameVariants("Florizarre VMAX"), ["Florizarre VMAX", "Florizarre-VMAX"]);
  assert.deepEqual(C.nameVariants("Rayquaza vert"), ["Rayquaza vert"], "« vert » n'est pas un suffixe");
  assert.deepEqual(C.nameVariants("Rex"), ["Rex"]);
  assert.deepEqual(C.nameVariants("N'Dracaufeu ex").slice(0, 2), ["N'Dracaufeu ex", "N'Dracaufeu-ex"], "jamais évincée par les apostrophes");
  assert.ok(C.nameVariants("l'oeuf d'oeuf' ex").length <= 4, "jamais plus de 4 requêtes");
  const cartes = [{ id: "sv03-006", name: "Dracaufeu" }, { id: "sv03-125", name: "Dracaufeu-ex" }, { id: "base1-4", name: "Dracaufeu" }];
  const rang = id => ({ sv03: 10, base1: 1 })[id];
  const noms = ["dracaufeu ex", "dracaufeu-ex", "Dracaufeu"];
  assert.deepEqual(C.rankCardsByName(cartes, noms, rang, 6, 2).cards.map(c => c.id), ["sv03-125", "sv03-006", "base1-4"]);
  // Sans `tapes` : comme avant, tous les textes comptent pareil (rang, puis extension)
  assert.deepEqual(C.rankCardsByName(cartes, noms, rang, 6).cards.map(c => c.id), ["sv03-006", "sv03-125", "base1-4"]);
  // Un nom deviné EXACT garde la tête face à une saisie seulement contenue
  assert.deepEqual(C.rankCardsByName(cartes, ["aufeu", "Dracaufeu"], rang, 6, 1).cards.map(c => c.id), ["sv03-006", "base1-4", "sv03-125"]);
});

// Le tiret replié ne doit rien casser autour : filtre d'extensions par nom ou identifiant, numéros imprimés,
// recherche dans une extension
test("recherche au tiret : identifiants d'extension, numéros et recherche dans une extension inchangés", () => {
  assert.ok(C.textMatches("sv03.5", "151", "sv03.5"), "identifiant à point");
  assert.ok(!C.textMatches("sv03.5", "151", "sv035"), "le point reste un point");
  assert.ok(C.textMatches("tk-bw-e", "Kit du dresseur", "tk-bw-e"), "identifiant à tiret : replié des deux côtés");
  assert.ok(C.textMatches("tk bw", "Kit du dresseur", "tk-bw-e"));
  const porygon = { name: "Porygon-Z", localId: "007", set: { name: "Tempête" } };
  for (const q of ["porygon z", "porygon-z", "porygon z 7", "porygon-z 007/165"]) assert.ok(C.cardMatches(q, porygon), q);
  assert.ok(!C.cardMatches("porygon z 8", porygon));
  assert.ok(C.cardMatches("tg01", { name: "Mew", localId: "TG01" }));
  assert.ok(C.cardMatches("001/165", { name: "Mew", localId: "001" }));
  assert.ok(!C.cardMatches("001/165", { name: "Mew", localId: "165" }), "la partie après la barre ne compte pas");
  // Un identifiant de carte tapé n'est pas un numéro : il ne ramène pas des cartes au hasard
  assert.ok(!C.cardMatches("sv01-001", { name: "Mew", localId: "001" }));
});

// Noms à tiret, point ou deux-points : « porygon z », « ho oh », « m mime », « type 0 » trouvent leur Pokémon
// (avant : rien, ou Mime Jr. pour « m mime » — le « m » pris pour « Méga » — architecte, avocat)
test("pokemonHints / suggestPokemon : tiret, point et deux-points ignorés ; la saisie entière avant « Méga »", () => {
  const N = [[474, "Porygon-Z", "Porygon-Z"], [250, "Ho-Oh", "Ho-Oh"], [122, "M. Mime", "Mr. Mime"], [439, "Mime Jr.", "Mime Jr."],
    [772, "Type:0", "Type: Null"], [994, "Roue-de-Fer", "Iron Moth"], [6, "Dracaufeu", "Charizard"], [151, "Mew", "Mew"], [150, "Mewtwo", "Mewtwo"]];
  const h = (t, max = 3) => C.pokemonHints(N, t, "fr", max).map(x => x.name);
  assert.deepEqual(h("porygon z"), ["Porygon-Z"]);
  assert.deepEqual(h("ho oh"), ["Ho-Oh"]);
  assert.deepEqual(h("ho oh ex"), ["Ho-Oh"]);
  assert.deepEqual(h("m mime"), ["M. Mime"], "M. Mime, pas « Méga » + Mime Jr.");
  assert.deepEqual(h("type 0"), ["Type:0"]);
  assert.deepEqual(h("roue de fer"), ["Roue-de-Fer"]);
  assert.deepEqual(h("m dracaufeu"), ["Dracaufeu"], "« M » de Méga toujours retiré quand rien d'autre ne va");
  assert.deepEqual(h("mega dracaufeu"), ["Dracaufeu"]);
  assert.deepEqual(h("Mew V-UNION", 1), ["Mew"]);
  assert.deepEqual(h("mime jr"), ["Mime Jr."]);
  assert.deepEqual(C.suggestPokemon(N, "porygon z", "fr").map(x => x.name), ["Porygon-Z"], "suggestions de l'Explorer aussi");
  assert.deepEqual(C.suggestPokemon(N, "type null", "en").map(x => x.name), ["Type: Null"]);
});
