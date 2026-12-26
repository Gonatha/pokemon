// Accord design : une proposition qui change l'apparence attend l'étiquette « design-validé » du propriétaire.
//   node scripts/ux/accord.js <ref de base>     (variable ETIQUETTES : étiquettes de la PR, en JSON)
// Limite connue : le HTML fabriqué par le JavaScript n'est pas détecté ici ; les captures et le budget le couvrent.
// Ce fichier n'importe rien du dépôt : la CI exécute la version de la branche de base, pas celle de la PR.
"use strict";
const { execFileSync } = require("node:child_process");
const ETIQUETTE = "design-validé";

// Ce qui juge le design ne se modifie pas sans accord (un fichier tout neuf n'a encore rien jugé)
const HARNAIS = /^(scripts\/ux\/.*\.js|tests\/ux\/ux\.test\.js|tests\/accord\.test\.js|tests\/e2e\/(helpers|fake-server)\.js|\.github\/workflows\/(design|tests)\.yml)$/;
// Page sans son code : styles, liens et structure. Module : ses feuilles de style injectées.
const sansCode = html => (html || "").replace(/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g, "");
const styles = js => [...(js || "").matchAll(/(?:STYLES|CSS|textContent) = `\n([\s\S]*?)`;/g)].map(m => m[1]).join("\n");
const commandes = json => { const s = JSON.parse(json || "{}").scripts || {}; return Object.keys(s).filter(k => /^(test:ux|test:all|ux:)/.test(k)).sort().map(k => k + "=" + s[k]).join("\n"); };

// lire(fichier) → { avant, apres } (null si absent) ; fichiers : liste des fichiers modifiés
function raisons(fichiers, lire){
  const r = [];
  for(const f of fichiers){
    const { avant, apres } = lire(f);
    if(f === "index.html"){ if(sansCode(avant) !== sansCode(apres)) r.push("index.html : styles ou structure de la page"); }
    else if(/^js\/.*\.js$/.test(f)){ if(styles(avant) !== styles(apres)) r.push(`${f} : feuille de style`); }
    else if(f.endsWith(".css") || f.startsWith("icons/") || f === "manifest.webmanifest") r.push(`${f} : apparence`);
    else if(f === "tests/ux/budget.json"){
      const a = JSON.parse(avant || "{}"), b = JSON.parse(apres || "{}");
      for(const [ecran, m] of Object.entries(a)) for(const [k, v] of Object.entries(m)){
        if(!b[ecran] || b[ecran][k] === undefined) r.push(`budget UX : ${ecran}, « ${k} » retiré`);
        else if(b[ecran][k] > v) r.push(`budget UX : ${ecran}, « ${k} » relevé de ${v} à ${b[ecran][k]}`);
      }
    }
    else if(f === "package.json"){ if(commandes(avant) !== commandes(apres)) r.push("package.json : commandes du harnais"); }
    else if(avant !== null && HARNAIS.test(f)) r.push(`${f} : harnais`);
  }
  return r;
}
module.exports = { raisons, ETIQUETTE };

if(require.main === module){
  const base = process.argv[2], git = (...a) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  const depuis = git("merge-base", base, "HEAD").trim();
  const voir = (ref, f) => { try{ return git("show", `${ref}:${f}`); }catch(e){ return null; } };
  const r = raisons(git("-c", "core.quotepath=off", "diff", "--name-only", "--no-renames", depuis, "HEAD").split("\n").filter(Boolean), f => ({ avant: voir(depuis, f), apres: voir("HEAD", f) }));
  const ok = JSON.parse(process.env.ETIQUETTES || "[]").includes(ETIQUETTE);
  if(!r.length) console.log("Aucun changement de design : pas d'accord nécessaire.");
  else{
    console.log("Changements de design :\n  " + r.join("\n  "));
    if(ok) console.log(`Accord donné (étiquette « ${ETIQUETTE} »).`);
    else{ console.error(`\nEn attente : le propriétaire regarde les captures avant/après, puis pose l'étiquette « ${ETIQUETTE} ». Aucun agent ne la pose.`); process.exitCode = 1; }
  }
}
