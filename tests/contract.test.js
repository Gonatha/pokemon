// Vérifie que js/cloud.js appelle le schéma SQL tel qu'il est défini : mêmes fonctions, mêmes paramètres,
// mêmes tables. (Le faux serveur des tests de bout en bout ne peut pas détecter ce genre d'écart.)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const sql = fs.readFileSync(path.join(root, "supabase-setup.sql"), "utf8");
const cloud = fs.readFileSync(path.join(root, "js/cloud.js"), "utf8");
const helpers = fs.readFileSync(path.join(root, "tests/e2e/helpers.js"), "utf8");

// Fonctions SQL : nom → [{name, optional}]
const fns = {};
for(const m of sql.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)){
  fns[m[1]] = m[2].split(",").map(s => s.trim()).filter(Boolean).map(s => ({ name: s.split(/\s+/)[0], optional: /default/i.test(s) }));
}
const tables = new Set([...sql.matchAll(/create table if not exists public\.(\w+)/g)].map(m => m[1]));

test("chaque appel rpc() de cloud.js correspond à une fonction SQL et à ses paramètres", () => {
  const calls = [...cloud.matchAll(/rpc\("(\w+)"(?:,\s*\{([^}]*)\})?\)/g)];
  assert.ok(calls.length >= 12, "appels rpc trouvés");
  for(const [, name, body] of calls){
    assert.ok(fns[name], `fonction SQL manquante : ${name}`);
    const given = (body || "").split(",").map(s => s.trim().split(":")[0].trim()).filter(Boolean);
    for(const g of given) assert.ok(fns[name].some(p => p.name === g), `${name} : paramètre inconnu ${g}`);
    for(const p of fns[name]) if(!p.optional) assert.ok(given.includes(p.name), `${name} : paramètre obligatoire manquant ${p.name}`);
  }
});

test("chaque table lue ou écrite par cloud.js existe", () => {
  const used = [...cloud.matchAll(/from\("(\w+)"\)/g)].map(m => m[1]);
  assert.ok(used.length >= 4);
  for(const t of used) assert.ok(tables.has(t), `table manquante : ${t}`);
});

test("le faux serveur des tests expose les mêmes méthodes que l'API réelle", () => {
  const real = [...cloud.matchAll(/^\s{6}async (\w+)\(/gm)].map(m => m[1]).concat("onAuth").sort();
  const list = JSON.parse(/API_METHODS = (\[[\s\S]*?\]);/.exec(helpers)[1].replace(/'/g, '"'));
  assert.deepEqual([...list, "onAuth"].sort(), real);
});
