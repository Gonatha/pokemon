// Garde-fous pour la publication sur les stores : coque native (mobile/), manifeste, page de confidentialité.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const { A_COPIER, copier } = require("../mobile/copier-site.js");

// Fichiers de la coquille mise en cache par le service worker
const shell = [...read("sw.js").match(/SHELL_ASSETS = \[([\s\S]*?)\]/)[1].matchAll(/"\.\/([^"]*)"/g)].map(m => m[1]).filter(Boolean);

test("l'application des stores embarque tous les fichiers de la coquille hors ligne", () => {
  assert.ok(shell.length >= 10, "coquille lue dans sw.js");
  for(const f of shell){
    const top = f.split("/")[0];
    assert.ok(A_COPIER.includes(top), `${f} doit être copié dans mobile/www`);
  }
});

test("copier-site.js copie le site dans un dossier, sans les tests ni la coque elle-même", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cardfolio-www-"));
  try{
    copier(root, dir);
    for(const f of shell) assert.ok(fs.existsSync(path.join(dir, f)), `${f} copié`);
    for(const f of ["tests", "mobile", "supabase-setup.sql", "package.json", ".github"]) assert.ok(!fs.existsSync(path.join(dir, f)), `${f} non copié`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("configuration Capacitor cohérente avec le manifeste", () => {
  const cap = JSON.parse(read("mobile/capacitor.config.json"));
  const man = JSON.parse(read("manifest.webmanifest"));
  assert.match(cap.appId, /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, "identifiant d'application valide (ex. io.github.x.y)");
  assert.equal(cap.webDir, "www");
  assert.equal(cap.appName, man.name);
  assert.doesNotMatch(cap.appName + " " + man.name + " " + man.short_name, /pok[eé]mon/i, "pas de marque déposée dans le nom (règles des stores)");
});

test("manifeste prêt pour l'installation : icônes, captures d'écran et raccourcis existants", () => {
  const man = JSON.parse(read("manifest.webmanifest"));
  assert.ok(man.icons.some(i => i.sizes === "512x512" && i.purpose === "maskable"), "icône adaptative");
  assert.ok(man.screenshots.some(s => s.form_factor === "narrow") && man.screenshots.some(s => s.form_factor === "wide"), "captures mobile et grand écran");
  for(const f of [...man.icons, ...man.screenshots, ...man.shortcuts.flatMap(s => s.icons || [])].map(x => x.src)){
    assert.ok(fs.existsSync(path.join(root, f)), `${f} existe`);
  }
  for(const s of man.shortcuts) assert.match(s.url, /^\.\/#[a-z]+$/, "raccourci interne à l'app");
});

test("politique de confidentialité : en cache hors ligne, liée depuis l'app, avec suppression du compte et contact", () => {
  assert.ok(shell.includes("confidentialite.html"));
  const page = read("confidentialite.html");
  for(const id of ["donnees", "suppression", "contact"]) assert.match(page, new RegExp(`id="${id}"`), `section ${id}`);
  assert.match(page, /Supprimer mon compte/);
  const host = new URL(/SITE_URL:\s*"([^"]+)"/.exec(read("config.js"))[1]).hostname;
  assert.match(page, new RegExp(`href="mailto:contact@${host.replace(/\./g, "\\.")}"`), "e-mail de contact sur le domaine du site");
  assert.match(read("index.html"), /href="confidentialite\.html"/);
  assert.match(read("js/cloud.js"), /href="confidentialite\.html"/);
});

test("adresse publique : la même partout (config.js, fiche des stores, guide mobile)", () => {
  const site = /SITE_URL:\s*"([^"]+)"/.exec(read("config.js"))[1];
  assert.match(site, /^https:\/\/[a-z0-9.-]+\/$/, "adresse en https, en minuscules ASCII, terminée par /");
  for(const f of ["docs/publication-stores.md", "mobile/README.md"]){
    const doc = read(f);
    assert.ok(doc.includes(site), `${f} cite l'adresse du site`);
    assert.doesNotMatch(doc, /github\.io/, `${f} : plus d'ancienne adresse github.io`);
  }
  for(const u of read("docs/publication-stores.md").matchAll(/`(https:\/\/[^`]*confidentialite\.html[^`]*)`/g)){
    assert.ok(u[1].startsWith(site), `fiche store : ${u[1]} doit commencer par ${site}`);
  }
});
