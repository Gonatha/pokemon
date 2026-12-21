// Le backlog est la mémoire partagée des passes d'amélioration continue : sa structure doit rester intacte.
// (Un script de mise à jour a déjà supprimé le titre « ## Fait » sans que rien ne le signale.)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const md = fs.readFileSync(path.join(__dirname, "..", "BACKLOG.md"), "utf8");

test("BACKLOG.md garde ses sections, une seule fois chacune, dans l'ordre", () => {
  const titres = [...md.matchAll(/^## (.+)$/gm)].map(m => m[1].trim());
  assert.deepEqual(titres, ["Comment s'en servir", "En cours", "Idées", "Fait", "Écarté / reporté"]);
});

test("BACKLOG.md : chaque entrée des sections Idées, Fait et Écarté commence par [agent]", () => {
  for(const nom of ["Idées", "Fait", "Écarté / reporté"]){
    const debut = md.indexOf(`## ${nom}\n`), fin = md.indexOf("\n## ", debut + 3);
    const bloc = md.slice(debut, fin < 0 ? undefined : fin);
    const puces = bloc.split("\n").filter(l => l.startsWith("- "));
    for(const p of puces) assert.match(p, /^- \[[^\]]+\]/, `${nom} : ${p.slice(0, 60)}`);
  }
});
