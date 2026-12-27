// Contraste des couleurs du thème (WCAG 2.1) : lu directement dans index.html, thème clair et sombre.
// Les pastilles d'état (couleurs locales --cc) sont mesurées dans le navigateur : tests/e2e/a11y.test.js.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const vars = bloc => Object.fromEntries([...bloc.matchAll(/--([\w-]+):(#[0-9a-f]{3,8})\b/gi)].map(m => [m[1], m[2]]));
const clair = vars(/:root\{([^}]*)\}/.exec(html)[1]);
const sombre = vars(/:root\[data-theme="dark"\]\{([^}]*)\}/.exec(html)[1]);
const sombreAuto = vars(/@media \(prefers-color-scheme:dark\)\{:root:not\(\[data-theme="light"\]\)\{([^}]*)\}/.exec(html)[1]);

const rgb = h => { h = h.slice(1); if(h.length === 3) h = [...h].map(c => c + c).join(""); return [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)); };
const lum = h => rgb(h).map(v => v / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => { const [p, q] = [lum(a), lum(b)].sort((x, y) => y - x); return (p + 0.05) / (q + 0.05); };

// [texte, fond, seuil] — 4,5:1 pour le texte ; 3:1 pour les éléments graphiques
const PAIRES = [
  ["fg", "bg", 4.5], ["fg", "surface", 4.5], ["fg", "surface-2", 4.5], ["fg", "tint", 4.5], ["fg", "slot", 4.5],
  ["muted", "bg", 4.5], ["muted", "surface", 4.5], ["muted", "surface-2", 4.5], ["muted", "tint", 4.5], ["muted", "slot", 4.5],
  ["accent", "bg", 4.5], ["accent", "surface", 4.5], ["accent", "surface-2", 4.5], ["accent-ink", "accent", 4.5],
  ["ok", "bg", 4.5], ["ok", "surface", 4.5], ["ok", "tint", 4.5], ["surface", "ok", 4.5],
  ["sel", "bg", 4.5], ["sel", "surface", 4.5], ["sel", "surface-2", 4.5], ["sel", "tint", 4.5],
  ["bad", "bg", 4.5], ["bad", "surface", 4.5], ["bad", "surface-2", 4.5], ["new-ink", "new", 4.5], ["logo", "surface", 3],
];

test("les variables du thème sont lues dans les deux thèmes", () => {
  for(const t of [clair, sombre]) for(const [f, b] of PAIRES) { assert.ok(t[f], f); assert.ok(t[b], b); }
});

test("le thème sombre automatique et le thème sombre forcé ont les mêmes couleurs", () => {
  assert.deepEqual(sombreAuto, sombre);
});

for(const [nom, t] of [["clair", clair], ["sombre", sombre]]){
  test(`contraste du thème ${nom} : texte ≥ 4,5:1 sur ses fonds`, () => {
    const faibles = PAIRES.map(([f, b, min]) => [f, b, ratio(t[f], t[b]), min]).filter(([, , r, min]) => r < min)
      .map(([f, b, r]) => `--${f} sur --${b} : ${r.toFixed(2)}`);
    assert.deepEqual(faibles, []);
  });
}

test("aucun texte blanc en dur sur --ok : ce vert est clair en thème sombre (1,7:1)", () => {
  const js = fs.readdirSync(path.join(__dirname, "../js")).map(f => fs.readFileSync(path.join(__dirname, "../js", f), "utf8"));
  const fautes = [html, ...js].flatMap(s => s.match(/[^{}]*\{[^{}]*background:var\(--ok\)[^{}]*\}/g) || []).filter(r => /[;{]color:(#fff\b|#ffffff\b|white)/i.test(r));
  assert.deepEqual(fautes, []);
});
