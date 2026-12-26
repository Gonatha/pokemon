// Régénère les icônes PNG de l'app à partir de l'emblème vectoriel (icons/embleme.svg).
//   node scripts/build-icons.js
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const DOSSIER = path.resolve(__dirname, "../icons");
const trace = /<path[^>]* d="([^"]+)"/.exec(fs.readFileSync(path.join(DOSSIER, "embleme.svg"), "utf8"))[1];
// [fichier, taille, part de la largeur occupée par l'emblème, arrondi du fond en %]
const ICONES = [
  ["icon-512.png", 512, .62, 22], ["icon-192.png", 192, .62, 22],
  ["icon-maskable.png", 512, .5, 0], ["apple-touch-icon.png", 180, .6, 0],   // le système découpe lui-même
  ["favicon-32.png", 32, .78, 22], ["favicon-16.png", 16, .84, 20],
];

(async () => {
  const browser = await chromium.launch();
  for(const [nom, t, part, rayon] of ICONES){
    const page = await browser.newPage({ viewport: { width: t, height: t } });
    const k = part * 100 / 107.8;
    await page.setContent(`<style>body{margin:0}svg{display:block}</style><svg width="${t}" height="${t}" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="${rayon}" fill="#3256ff"/>
      <path fill="#fff" transform="translate(${50 - 53.9 * k} ${50 - 48 * k}) scale(${k})" d="${trace}"/></svg>`);
    await page.screenshot({ path: path.join(DOSSIER, nom), omitBackground: true });
    await page.close();
  }
  await browser.close();
})();
