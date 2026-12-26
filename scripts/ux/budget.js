// Budget UX : le plafond de chaque mesure, écran par écran (tests/ux/budget.json). Il ne peut que BAISSER.
//   node scripts/ux/budget.js            mesure, affiche les écarts et abaisse les plafonds améliorés
//   node scripts/ux/budget.js --details  montre aussi les éléments fautifs
// Relever un plafond est une décision du propriétaire : elle se fait à la main dans budget.json, avec
// une ligne dans docs/ux/decisions.md. Ce script ne le fera jamais.
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");
const { ECRANS, VUES, RACINE, ouvrir, servir } = require("./ecrans");
const { mesurer, LIBELLES } = require("./mesures");
const FICHIER = path.join(RACINE, "tests/ux/budget.json");

// Écart toléré : une ligne de texte. Selon les polices installées, une phrase passe ou non à la ligne
// (mesuré : 35 px d'écart entre la CI et un poste qui a la police Inter)
const TOLERANCE = { avantContenu: 40 };

// Compare des mesures au budget : { depassements, gains }. Un écran absent du budget est un dépassement.
function comparer(mesures, budget){
  const depassements = [], gains = [];
  for(const [cle, m] of Object.entries(mesures)){
    if(!budget[cle]){ depassements.push(`${cle} : écran absent de tests/ux/budget.json`); continue; }
    for(const [k, v] of Object.entries(m)){
      const max = budget[cle][k];
      if(max === undefined) depassements.push(`${cle} : mesure « ${k} » absente du budget`);
      else if(v > max + (TOLERANCE[k] || 0)) depassements.push(`${cle} : ${LIBELLES[k]} = ${v}, plafond ${max}`);
      else if(v < max - (TOLERANCE[k] || 0)) gains.push({ cle, k, de: max, a: v });
    }
  }
  // Une mesure ou un écran qui disparaît n'est pas un progrès : c'est le harnais qui ne voit plus
  for(const [cle, m] of Object.entries(budget)) for(const k of Object.keys(m))
    if(mesures[cle]?.[k] === undefined) depassements.push(`${cle} : « ${k} » n'est plus mesuré`);
  return { depassements, gains };
}
async function toutMesurer(browser, url, { vues = Object.keys(VUES) } = {}){
  // Quelques écrans à la fois ; les résultats gardent l'ordre de la liste
  const file = ECRANS.flatMap(e => vues.map(v => [e, v])), faits = new Map(); let i = 0;
  await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, async () => {
    while(i < file.length){
      const [e, v] = file[i++], page = await ouvrir(browser, url, e, VUES[v]);
      faits.set(`${e.id}/${v}`, await mesurer(page, e, VUES[v]));
      await page.context().close();
    }
  }));
  const valeurs = {}, details = {};
  for(const [e, v] of file){ const cle = `${e.id}/${v}`; valeurs[cle] = faits.get(cle).valeurs; details[cle] = faits.get(cle).details; }
  return { valeurs, details };
}
module.exports = { comparer, toutMesurer, FICHIER, TOLERANCE };

if(require.main === module) (async () => {
  const srv = await servir(RACINE), browser = await chromium.launch();
  try{
    const { valeurs, details } = await toutMesurer(browser, srv.url);
    const nouveau = !fs.existsSync(FICHIER);
    const budget = nouveau ? valeurs : JSON.parse(fs.readFileSync(FICHIER, "utf8"));
    const { depassements, gains } = comparer(valeurs, budget);
    if(process.argv.includes("--details")) for(const [cle, d] of Object.entries(details)) for(const [k, l] of Object.entries(d))
      if(l.length) console.log(`\n${cle} — ${LIBELLES[k]} : ${l.length}\n  ` + [...new Set(l)].slice(0, 15).join("\n  "));
    const totaux = v => { const t = {}; for(const m of Object.values(v)) for(const [k, x] of Object.entries(m)) t[k] = (t[k] || 0) + x; return t; };
    const [t0, t1] = [totaux(budget), totaux(valeurs)];
    console.table(Object.fromEntries(Object.keys(LIBELLES).map(k => [LIBELLES[k], { plafond: t0[k], mesure: t1[k] }])));
    for(const g of gains) budget[g.cle][g.k] = g.a;
    if(nouveau || gains.length){
      fs.writeFileSync(FICHIER, "{\n" + Object.entries(budget).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n") + "\n}\n");
      console.log(nouveau ? "Budget créé." : `${gains.length} plafond(s) abaissé(s).`);
    }
    if(depassements.length){ console.error("DÉPASSEMENTS :\n  " + depassements.join("\n  ")); process.exitCode = 1; }
  } finally { await browser.close(); srv.close(); }
})();
