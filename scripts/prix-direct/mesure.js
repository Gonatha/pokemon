// Mesure de « Prix en direct » : de fausses pages de classeur filmées (cartes tirées au hasard dans le cache de
// build.py, perspective, flou, reflets, bruit) puis des images SANS carte connue. Lancer après build.py :
//   python3 scripts/prix-direct/pages.py /tmp/pages && node scripts/prix-direct/mesure.js /tmp/pages
"use strict";
const fs = require("node:fs"), path = require("node:path");
const V = require("../../js/vision.js");
const dir = process.argv[2];
const b = fs.readFileSync(path.join(__dirname, "../../data/card-prints.bin"));
const ix = V.loadIndex(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const inside = (p, q) => { let s = 0; for (let e = 0; e < 4; e++) { const a = q[e], c = q[(e + 1) % 4]; if ((c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]) > 0) s++; } return s === 4; };
const R = {};
for (const p of JSON.parse(fs.readFileSync(path.join(dir, "pages.json")))) {
  const img = { data: new Uint8ClampedArray(fs.readFileSync(path.join(dir, p.file))), width: p.w, height: p.h };
  const r = R[p.kind] || (R[p.kind] = { images: 0, cartes: 0, justes: 0, editionPossible: 0, fausses: 0, fauxImmediats: 0, scoresFaux: [], ms: 0 });
  const t = performance.now(), found = V.analyse(img, ix, { budget: 3000 }); r.ms += performance.now() - t; r.images++; r.cartes += p.cards.length;
  for (const f of found) {
    const g = p.cards.find((c) => inside(V.centre(f.q), c.q));
    if (g && f.id === g.id) r.justes++;
    else if (g && f.alts.some((a) => a.id === g.id)) r.editionPossible++;
    else { r.fausses++; r.scoresFaux.push(f.s.toFixed(2) + "+" + f.gap.toFixed(2)); if (f.s >= 0.85 && f.s + f.gap >= 1.05) r.fauxImmediats++; }
  }
}
for (const k in R) { const r = R[k]; r.ms = Math.round(r.ms / r.images); r.scoresFaux = r.scoresFaux.slice(0, 12).join(" "); console.log(k, JSON.stringify(r)); }
