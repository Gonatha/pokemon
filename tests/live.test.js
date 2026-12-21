// Tests de la logique pure du scanner en continu (js/live.js). Lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../js/live.js");

test("format vidéo : MP4 d'abord (lisible partout), WebM sinon, null si rien", () => {
  assert.deepEqual(L.pickRecording(() => true), { mime: L.REC_TYPES[0], ext: "mp4" });
  // Firefox : pas de MP4
  const ff = t => t.startsWith("video/webm");
  assert.deepEqual(L.pickRecording(ff), { mime: "video/webm;codecs=vp9,opus", ext: "webm" });
  // Seul le MP4 générique
  assert.deepEqual(L.pickRecording(t => t === "video/mp4"), { mime: "video/mp4", ext: "mp4" });
  assert.equal(L.pickRecording(() => false), null);
  assert.equal(L.pickRecording(undefined), null, "MediaRecorder absent");
  // isTypeSupported qui lance une exception : format ignoré, pas de plantage
  assert.deepEqual(L.pickRecording(t => { if(t.includes("mp4")) throw new Error("x"); return true; }).ext, "webm");
});

test("débit vidéo : bonne qualité en 1080p, borné pour les petites et très grandes images", () => {
  const hd = L.recordingBitrate(1920, 1080, 30);
  assert.ok(hd >= 8e6 && hd <= 10e6, `1080p30 ≈ 9 Mb/s (obtenu ${hd})`);
  assert.equal(L.recordingBitrate(320, 240, 30), L.MIN_BPS, "plancher");
  assert.equal(L.recordingBitrate(3840, 2160, 60), L.MAX_BPS, "plafond (4K 60 i/s)");
  assert.ok(L.recordingBitrate(1280, 720, 60) > L.recordingBitrate(1280, 720, 30), "plus d'images, plus de débit");
  // Valeurs absurdes : pas de NaN
  assert.equal(L.recordingBitrate(NaN, undefined, null), L.MIN_BPS);
  assert.equal(L.recordingBitrate(1920, 1080, 1000), L.recordingBitrate(1920, 1080, 60), "60 i/s au plus");
});

test("nom du fichier : date et heure locales, extension sûre", () => {
  const d = new Date(2026, 11, 21, 9, 5);   // 21 décembre 2026, 9 h 05 (heure locale)
  assert.equal(L.recordingName(d, "mp4"), "cardfolio-scan-2026-12-21-09h05.mp4");
  assert.equal(L.recordingName(d, "webm"), "cardfolio-scan-2026-12-21-09h05.webm");
  assert.equal(L.recordingName(d, "../x"), "cardfolio-scan-2026-12-21-09h05.webm", "extension douteuse remplacée");
  assert.match(L.recordingName(new Date("invalide"), "mp4"), /^cardfolio-scan-\d{4}-\d\d-\d\d-\d\dh\d\d\.mp4$/);
});

test("durée et taille affichées pendant l'enregistrement", () => {
  assert.equal(L.fmtClock(0), "0:00");
  assert.equal(L.fmtClock(7400), "0:07");
  assert.equal(L.fmtClock(754000), "12:34");
  assert.equal(L.fmtClock(3723000), "1:02:03");
  assert.equal(L.fmtClock(-5), "0:00");
  assert.equal(L.fmtSize(0), "0 Ko");
  assert.equal(L.fmtSize(200), "1 Ko");
  assert.equal(L.fmtSize(850e3), "850 Ko");
  assert.equal(L.fmtSize(12.34e6).replace(/\s/g, " "), "12,3 Mo");
  assert.equal(L.fmtSize(456e6), "456 Mo");
  assert.equal(L.fmtSize(1.42e9), "1,4 Go");
  assert.ok(L.MAX_BYTES > 1e9 && L.MAX_BYTES <= 2e9, "arrêt automatique vers 1,5 Go");
});

test("verdict : en continu, on n'annonce qu'un résultat sûr", () => {
  const a = { id: "sv01-001", score: 140 }, b = { id: "sv02-001", score: 100 }, c = { id: "sv03-001", score: 125 };
  assert.equal(L.verdict([], {}), "none");
  assert.equal(L.verdict(null, {}), "none");
  assert.equal(L.verdict([a], {}), "hit", "une seule candidate");
  assert.equal(L.verdict([a, b], {}), "hit", "40 points d'avance");
  assert.equal(L.verdict([a, { id: "x", score: 110 }], {}), "hit", "30 points d'avance pile");
  assert.equal(L.verdict([a, c], {}), "wait", "résultat serré : on relit une image");
  assert.equal(L.verdict([a, c], { "sv01-001": 1 }), "wait");
  assert.equal(L.verdict([a, c], { "sv01-001": 2 }), "hit", "même carte en tête sur deux images");
  assert.equal(L.verdict([a, c], { "sv03-001": 5 }), "wait", "les votes d'une autre carte ne comptent pas");
});

test("anti-répétition : une carte gardée devant la caméra n'est annoncée qu'une fois", () => {
  const seen = {};
  assert.equal(L.spot(seen, "a", 1000), true, "1re fois");
  assert.equal(L.spot(seen, "a", 1500), false, "toujours là");
  // Relue sans cesse pendant 30 s : jamais réannoncée (la dernière vue est rafraîchie à chaque fois)
  for(let t = 2000; t <= 32000; t += 3000) assert.equal(L.spot(seen, "a", t), false, `à ${t} ms`);
  assert.equal(L.spot(seen, "b", 33000), true, "autre carte");
  assert.equal(L.spot(seen, "a", 33500), false, "revenue vite : même carte encore en main");
  assert.equal(L.spot(seen, "a", 33500 + L.FORGET_MS + 1), true, "revue longtemps après : 2e exemplaire");
  assert.equal(L.spot(seen, "c", 0, 0), true);
  assert.equal(L.spot(seen, "c", 1, 0), true, "oubli immédiat si forget = 0");
  assert.equal(L.spot(null, "a", 1), false);
  assert.equal(L.spot({}, "", 1), false);
  // Un identifiant piège ne touche pas au prototype
  const s2 = {};
  assert.equal(L.spot(s2, "__proto__", 1), true);
  assert.equal(L.spot(s2, "constructor", 1), true);
});

test("liste de la séance : la plus récente en tête, une ligne par carte, ajout conservé", () => {
  let list = [];
  list = L.addSeen(list, { id: "a", name: "Pikachu", price: 5 });
  list = L.addSeen(list, { id: "b", name: "Mew", price: undefined });
  assert.deepEqual(list.map(x => [x.id, x.n]), [["b", 1], ["a", 1]]);
  list = list.map(x => x.id === "a" ? { ...x, added: true } : x);
  list = L.addSeen(list, { id: "a", name: "Pikachu", price: 6 });
  assert.deepEqual(list.map(x => [x.id, x.n, x.added]), [["a", 2, true], ["b", 1, false]], "revue : en tête, compteur, déjà ajoutée");
  assert.equal(list[0].price, 6, "infos rafraîchies");
  // Bornée
  let big = [];
  for(let i = 0; i < L.MAX_LIST + 20; i++) big = L.addSeen(big, { id: "c" + i });
  assert.equal(big.length, L.MAX_LIST);
  assert.equal(big[0].id, "c" + (L.MAX_LIST + 19));
  assert.deepEqual(L.addSeen(null, { id: "z" }).map(x => x.id), ["z"]);
});

test("valeur des cartes vues : seules les cartes avec un prix comptent", () => {
  assert.deepEqual(L.seenValue([{ price: 5 }, { price: 0.1 }, { price: 0.2 }, { price: null }, { price: undefined }, { price: NaN }, { price: -3 }, null]),
    { sum: 5.3, priced: 3 });
  assert.deepEqual(L.seenValue([]), { sum: 0, priced: 0 });
  assert.deepEqual(L.seenValue(undefined), { sum: 0, priced: 0 });
});

test("bandeau : nom, extension, numéro, rareté, prix et « Nouvelle ! »", () => {
  const fmt = v => v.toFixed(2).replace(".", ",") + " €";
  const e = { name: "Pikachu", set: "Écarlate et Violet", num: "001", total: 198, rarity: "Commune", price: 5, owned: 0 };
  assert.deepEqual(L.cardLines(e, fmt), {
    title: "Pikachu", meta: "Écarlate et Violet · n° 001/198 · Commune", price: "5,00 €", badge: "Nouvelle !", isNew: true });
  const d = L.cardLines({ ...e, owned: 2, rarity: null, total: null }, fmt);
  assert.equal(d.meta, "Écarlate et Violet · n° 001");
  assert.equal(d.badge, "Déjà dans ta collection ×2");
  assert.equal(d.isNew, false);
  assert.equal(L.cardLines({ ...e, price: undefined }, fmt).price, "…", "prix en cours de chargement");
  assert.equal(L.cardLines({ ...e, price: null }, fmt).price, "—", "pas de prix");
  assert.equal(L.cardLines({ ...e, price: 0 }, fmt).price, "—");
  assert.equal(L.cardLines({ name: "X" }).meta, "", "rien d'autre que le nom");
});

test("bandeau : apparaît, reste tant que la carte est vue, puis s'efface", () => {
  assert.equal(L.hudAlpha(0, 0), 0, "départ");
  assert.equal(L.hudAlpha(L.HUD_IN / 2, 0), 0.5, "apparition");
  assert.equal(L.hudAlpha(1000, 0), 1);
  assert.equal(L.hudAlpha(60000, L.HUD_HOLD), 1, "toujours affiché tant qu'elle est vue récemment");
  assert.equal(L.hudAlpha(60000, L.HUD_HOLD + L.HUD_OUT / 2), 0.5, "s'efface");
  assert.equal(L.hudAlpha(60000, L.HUD_HOLD + L.HUD_OUT + 1), 0, "effacé");
  assert.equal(L.hudAlpha(-5, -5), 0);
});

test("bandeau filmé : entièrement dans l'image, en paysage comme en portrait", () => {
  for(const [w, h] of [[1920, 1080], [1080, 1920], [640, 480], [3840, 2160]]){
    const k = L.hudLayout(w, h);
    const inside = r => r.x >= 0 && r.y >= 0 && r.x + r.w <= w && r.y + r.h <= h;
    assert.ok(inside(k.band), `bande ${w}×${h}`);
    assert.ok(inside(k.thumb), `vignette ${w}×${h}`);
    assert.ok(k.thumb.y >= k.band.y && k.thumb.y + k.thumb.h <= k.band.y + k.band.h, "vignette dans la bande");
    assert.ok(Math.abs(k.thumb.w / k.thumb.h - 63 / 88) < 0.02, "format d'une carte");
    assert.ok(k.textX > k.thumb.x + k.thumb.w, "texte à droite de la vignette");
    assert.ok(k.textX + k.textW <= k.band.x + k.band.w, "texte dans la bande");
    assert.ok(k.title >= 10 && k.price > k.title && k.meta < k.title, "tailles de texte lisibles et hiérarchisées");
  }
  // Même taille de bandeau en paysage et en portrait (proportionnelle au petit côté)
  assert.deepEqual(L.hudLayout(1920, 1080).band.h, L.hudLayout(1080, 1920).band.h);
});

test("gling : deux notes claires et courtes, la 2e juste après la 1re", () => {
  const n = L.glingNotes();
  assert.ok(n.length >= 2);
  for(const x of n){
    assert.ok(x.f >= 1000 && x.f <= 5000, "aigu, « gling »");
    assert.ok(x.dur > 0 && x.dur <= 1, "court");
    assert.ok(x.gain > 0 && x.gain <= 0.3, "pas trop fort");
  }
  const starts = [...new Set(n.map(x => x.at))].sort((a, b) => a - b);
  assert.equal(starts.length, 2);
  assert.ok(starts[1] > 0 && starts[1] < 0.2);
  assert.ok(Math.max(...n.map(x => x.at + x.dur)) < 1, "moins d'une seconde en tout");
});
