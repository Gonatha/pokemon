/* Copie les fichiers du site dans mobile/www pour la coque Capacitor.
 * Le site reste la seule source : on ne modifie jamais les fichiers copiés.
 * Utilisation : node copier-site.js   (ou « npm run copier » dans mobile/)
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.resolve(__dirname, "..");
const CIBLE = path.join(__dirname, "www");

// Fichiers et dossiers du site embarqués dans l'application
const A_COPIER = [
  "index.html",
  "confidentialite.html",
  "manifest.webmanifest",
  "config.js",
  "sw.js",
  "js",
  "icons",
  "data",
];

function copier(racine = RACINE, cible = CIBLE){
  fs.rmSync(cible, { recursive: true, force: true });
  fs.mkdirSync(cible, { recursive: true });
  for(const nom of A_COPIER){
    const src = path.join(racine, nom);
    if(!fs.existsSync(src)) throw new Error(`Fichier du site introuvable : ${nom}`);
    fs.cpSync(src, path.join(cible, nom), { recursive: true });
  }
  return A_COPIER.slice();
}

if(require.main === module){
  copier();
  console.log(`Site copié dans ${path.relative(process.cwd(), CIBLE) || CIBLE}`);
}
module.exports = { A_COPIER, copier };
