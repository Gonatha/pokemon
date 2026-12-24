// Tests du calendrier des sorties (js/calendar.js) — lancer avec : npm test
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const K = require("../js/calendar.js");

const jp = (id, date, extra = {}) => ({ id, c: "jp", code: id, name: id, date, era: "sv", ...extra });
const fr = (id, date, from, extra = {}) => ({ id, c: "fr", code: id, name: id, date, era: "sv", from, ...extra });

test("les données du calendrier sont cohérentes", () => {
  assert.deepEqual(K.validate(K.RELEASES), []);
  assert.ok(K.RELEASES.some(e => e.c === "jp") && K.RELEASES.some(e => e.c === "fr"));
  assert.ok(K.validDay(K.UPDATED));
});

test("validate repère doublons, dates invalides et origines incohérentes", () => {
  const errs = K.validate([
    jp("A", "2024-02-30"), jp("A", "2024-01-01"), fr("f", "2023-12-01", ["A", "Z"]),
    { id: "x", c: "us", code: "x", name: "x", date: "2024-01-01", era: "sv" },
  ]);
  assert.ok(errs.some(e => e.includes("en double")));
  assert.ok(errs.some(e => e.includes("date invalide")));
  assert.ok(errs.some(e => e.includes("origine japonaise inconnue Z")));
  assert.ok(errs.some(e => e.includes("pays inconnu")));
  assert.ok(errs.some(e => e.includes("sort avant A")));
});

test("validDay et daysBetween", () => {
  assert.equal(K.validDay("2024-02-29"), true);
  assert.equal(K.validDay("2023-02-29"), false);
  assert.equal(K.validDay("2024-2-1"), false);
  assert.equal(K.daysBetween("2024-01-01", "2024-03-01"), 60);
  assert.equal(K.daysBetween("2024-03-01", "2024-01-01"), -60);
  assert.equal(K.daysBetween("2024-03-30", "2024-04-01"), 2, "insensible au changement d'heure");
  assert.equal(K.isoDay(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
});

test("status : sortie, aujourd'hui, bientôt, à venir, rumeur", () => {
  const today = "2026-06-10";
  assert.equal(K.status(jp("a", "2026-06-09"), today), "out");
  assert.equal(K.status(jp("a", "2026-06-10"), today), "today");
  assert.equal(K.status(jp("a", "2026-07-10"), today), "soon");
  assert.equal(K.status(jp("a", "2026-07-11"), today), "upcoming");
  assert.equal(K.status(jp("a", "2026-09-01", { rumor: true }), today), "rumor");
  assert.equal(K.status(jp("a", "2026-01-01", { rumor: true }), today), "out", "une rumeur passée est une sortie");
});

test("nextRelease préfère la prochaine date officielle, puis la rumeur", () => {
  const list = [jp("old", "2026-01-01"), jp("r", "2026-07-01", { rumor: true }), jp("n", "2026-08-01"), fr("f", "2026-06-10", [])];
  assert.equal(K.nextRelease(list, "jp", "2026-06-10").id, "n");
  assert.equal(K.nextRelease(list, "fr", "2026-06-10").id, "f", "le jour même compte");
  assert.equal(K.nextRelease(list, "fr", "2026-06-11"), null);
  assert.equal(K.nextRelease([jp("r", "2026-07-01", { rumor: true })], "jp", "2026-06-10").id, "r");
});

test("countdown jusqu'à minuit le jour de sortie", () => {
  const t = K.countdown("2026-06-12", new Date(2026, 5, 10, 22, 30, 15));
  assert.deepEqual(t, { done: false, days: 1, hours: 1, minutes: 29, seconds: 45 });
  assert.equal(K.countdown("2026-06-10", new Date(2026, 5, 10, 8)).done, true);
});

test("délai Japon → France depuis la première extension d'origine", () => {
  const list = [jp("A", "2024-01-10"), jp("B", "2024-03-01"), fr("f", "2024-04-09", ["B", "A"]), fr("g", "2024-05-01", [])];
  const byId = K.indexById(list);
  assert.equal(K.delayDays(list[2], byId), 90);
  assert.equal(K.delayDays(list[3], byId), null);
  assert.equal(K.averageDelay(list), 90);
  assert.equal(K.averageDelay([jp("A", "2024-01-10")]), null);
  assert.equal(K.humanDelay(1), "1 jour");
  assert.equal(K.humanDelay(30), "30 jours");
  assert.equal(K.humanDelay(90), "≈ 3 mois");
  assert.equal(K.humanDelay(null), "");
  // Sur les vraies données, la France suit le Japon de quelques mois
  const avg = K.averageDelay(K.RELEASES);
  assert.ok(avg > 30 && avg < 200, `délai moyen plausible (${avg})`);
});

test("timeline : années, mois, repère du jour, du plus récent au plus ancien", () => {
  const list = [jp("A", "2025-12-05"), fr("f", "2026-02-01", ["A"]), jp("B", "2026-02-20"), jp("C", "2026-03-01", { rumor: true })];
  const rows = K.timeline(list, "2026-02-10");
  const shape = rows.map(r => r.type === "year" ? r.year : r.type === "today" ? "today" : `${r.key}:${r.jp.map(e => e.id)}|${r.fr.map(e => e.id)}`);
  assert.deepEqual(shape, ["2026", "2026-03:C|", "2026-02:B|", "today", "2026-02:|f", "2025", "2025-12:A|"]);
  // Filtre par pays
  const onlyFr = K.timeline(list, "2026-02-10", "fr");
  assert.deepEqual(onlyFr.map(r => r.type), ["year", "today", "month"]);
  assert.ok(onlyFr.every(r => r.type !== "month" || r.jp.length === 0));
  // Repère entre deux années : il reste dans l'année en cours
  const rows2 = K.timeline([jp("A", "2025-12-05"), jp("B", "2026-03-01")], "2026-01-15");
  assert.deepEqual(rows2.map(r => r.type === "year" ? r.year : r.type), ["2026", "month", "today", "2025", "month"]);
  // Tout est passé : le repère est en tête, puis l'année
  const rows3 = K.timeline([jp("A", "2025-12-05")], "2026-01-15");
  assert.deepEqual(rows3.map(r => r.type === "year" ? r.year : r.type), ["today", "2025", "month"]);
  // Le repère tombe dans l'année en cours, avant ses mois passés
  const rows4 = K.timeline([jp("A", "2026-01-05")], "2026-01-15");
  assert.deepEqual(rows4.map(r => r.type === "year" ? r.year : r.type), ["2026", "today", "month"]);
});

test("daysUntil : jours de calendrier, comme la frise (J-13), même au changement d'heure", () => {
  // Avant : 24/10 à 00 h 30 → 06/11, l'heure d'hiver ajoutait 1 h : « dans 14 jours » quand la frise disait J-13
  assert.equal(K.daysUntil("2026-11-06", new Date(2026, 9, 24, 0, 30)), K.daysBetween("2026-10-24", "2026-11-06"));
  assert.equal(K.daysUntil("2026-11-06", new Date(2026, 9, 24, 0, 30)), 13);
  assert.equal(K.daysUntil("2026-11-06", new Date(2026, 9, 24, 23, 59)), 13, "toute la journée : le même nombre");
  assert.equal(K.daysUntil("2026-06-12", new Date(2026, 5, 11, 23, 59)), 1, "demain");
  assert.equal(K.daysUntil("2026-06-12", new Date(2026, 5, 12, 0, 1)), 0, "aujourd'hui");
  assert.equal(K.daysUntil("2026-06-12", new Date(2026, 5, 14, 9)), -2, "passée");
  // Changement d'heure de printemps (29/03/2026) : rien ne saute non plus
  assert.equal(K.daysUntil("2026-04-02", new Date(2026, 2, 28, 0, 15)), 5);
});

test("daysUntil en Europe/Paris (la CI tourne en UTC, où le changement d'heure n'existe pas)", () => {
  const { spawnSync } = require("node:child_process");
  const code = `const K = require(${JSON.stringify(require.resolve("../js/calendar.js"))});
    process.stdout.write(JSON.stringify([K.daysUntil("2026-11-06", new Date(2026, 9, 24, 0, 30)), K.daysUntil("2026-04-02", new Date(2026, 2, 28, 0, 15))]));`;
  const r = spawnSync(process.execPath, ["-e", code], { env: { ...process.env, TZ: "Europe/Paris" }, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), [13, 5]);
});
