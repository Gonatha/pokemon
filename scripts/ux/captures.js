// Captures avant / après de tous les écrans, dans une galerie à ouvrir au navigateur.
//   node scripts/ux/captures.js [--avant <ref git, défaut origin/main>] [--sans-avant] [--fige] [--ecrans a,b] [--sortie dossier]
// Vrai catalogue par défaut (premier passage plus lent) ; --fige = données de test, sans réseau.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { ECRANS, VUES, RACINE, ouvrir, servir } = require("./ecrans");

const arg = (nom, defaut) => { const i = process.argv.indexOf("--" + nom); return i < 0 ? defaut : process.argv[i + 1] ?? defaut; };
const a = nom => process.argv.includes("--" + nom);
const SORTIE = path.resolve(arg("sortie", path.join(RACINE, "scripts/.cache/ux-galerie")));
const PRISES = [["mobile", "light"], ["mobile", "dark"], ["ordinateur", "light"]];

(async () => {
  const mode = a("fige") ? "fige" : "reel", ref = arg("avant", "origin/main");
  const choix = arg("ecrans", "").split(",").filter(Boolean);
  const ecrans = ECRANS.filter(e => !choix.length || choix.includes(e.id));
  fs.rmSync(path.join(SORTIE, "img"), { recursive: true, force: true });
  fs.mkdirSync(path.join(SORTIE, "img"), { recursive: true });
  const versions = [["apres", RACINE]];
  let tmp;
  if(!a("sans-avant")){
    tmp = path.join(RACINE, "scripts/.cache/ux-avant");
    fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
    const tar = execFileSync("git", ["archive", ref], { cwd: RACINE, maxBuffer: 1 << 29 });
    execFileSync("tar", ["-x", "-C", tmp], { input: tar });
    versions.unshift(["avant", tmp]);
  }
  const browser = await chromium.launch(), rate = [];
  for(const [version, dossier] of versions){
    const srv = await servir(dossier);
    const file = ecrans.flatMap(e => PRISES.map(p => [e, ...p])); let i = 0;
    const prendre = async ([e, v, theme]) => {
      const nom = `${e.id}-${v}-${theme}-${version}.jpg`;
      try{
        const page = await ouvrir(browser, srv.url, e, VUES[v], { mode, theme });
        await page.screenshot({ path: path.join(SORTIE, "img", nom), type: "jpeg", quality: 82 });
        await page.context().close();
        process.stdout.write(".");
      }catch(err){ rate.push(`${nom} : ${err.message.split("\n")[0]}`); }
    };
    await Promise.all([1, 2, 3, 4].map(async () => { while(i < file.length) await prendre(file[i++]); }));
    srv.close();
  }
  await browser.close();
  if(tmp) fs.rmSync(tmp, { recursive: true, force: true });
  const fig = (e, v, t, ver, titre) => { const f = `img/${e.id}-${v}-${t}-${ver}.jpg`;
    return fs.existsSync(path.join(SORTIE, f)) ? `<figure><figcaption>${titre}</figcaption><a href="${f}"><img src="${f}" alt="${e.nom}, ${titre}" loading="lazy"></a></figure>` : ""; };
  fs.writeFileSync(path.join(SORTIE, "index.html"), `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Cardfolio — avant / après</title><style>body{font:16px/1.5 system-ui;margin:0 auto;max-width:1500px;padding:24px;background:#eee;color:#222}
h2{margin:48px 0 0;border-top:1px solid #bbb;padding-top:24px}h3{font-size:14px;margin:16px 0 4px}.p{display:flex;gap:16px;align-items:start}figure{margin:0;flex:0 1 auto;min-width:0}
figcaption{font-weight:600;font-size:13px}img{max-width:100%;border:1px solid #bbb;background:#fff}</style>
<h1>Cardfolio — avant / après</h1><p>${versions.length > 1 ? `Avant : <code>${ref}</code>. Après : dossier de travail.` : "Version actuelle."} Données ${mode === "reel" ? "réelles" : "figées"}.</p>
${ecrans.map(e => `<section><h2>${e.nom}</h2>${PRISES.map(([v, t]) => `<h3>${VUES[v].nom}, ${t === "dark" ? "sombre" : "clair"}</h3><div class="p">${fig(e, v, t, "avant", "Avant")}${fig(e, v, t, "apres", versions.length > 1 ? "Après" : "Actuel")}</div>`).join("")}</section>`).join("\n")}</html>`);
  console.log(`\n${path.join(SORTIE, "index.html")}`);
  if(rate.length){ console.error("Captures manquantes :\n  " + rate.join("\n  ")); process.exitCode = 1; }
})();
