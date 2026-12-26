// L'accord design (scripts/ux/accord.js) réclame bien le propriétaire quand l'apparence change, et seulement alors.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { raisons } = require("../scripts/ux/accord");
const un = (f, avant, apres) => raisons([f], () => ({ avant, apres }));
const page = (css, corps, js) => `<style>${css}</style><body>${corps}<script>${js}</script>`;

test("accord design : style, structure, icônes et styles des modules le demandent", () => {
  assert.equal(un("index.html", page("a{}", "x", ""), page("a{color:red}", "x", "")).length, 1);
  assert.equal(un("index.html", page("a{}", "x", ""), page("a{}", "<b>x</b>", "")).length, 1);
  assert.equal(un("js/binder.js", "const STYLES = `\n.bd{color:red}\n`;", "const STYLES = `\n.bd{color:blue}\n`;").length, 1);
  assert.equal(un("icons/a.png", "1", "2").length, 1);
  assert.equal(un("manifest.webmanifest", "1", "2").length, 1);
  assert.equal(un("index.html", page("a{}", "x", ""), '<link rel="stylesheet" href="x.css">' + page("a{}", "x", "")).length, 1);
  const css = v => "st.textContent = `\n.a{color:red;\n  margin:" + v + "}\n[data-x]{top:0}\n`;";
  assert.equal(un("js/live.js", css("1px"), css("2px")).length, 1, "règle sur plusieurs lignes");
});
test("accord design : la logique, les tests et la doc n'en ont pas besoin", () => {
  assert.deepEqual(un("index.html", page("a{}", "x", "let a = 1"), page("a{}", "x", "let a = 2")), []);
  assert.deepEqual(un("js/core.js", "const f = { a: 1 };\nif(x){ y(); }", "const f = { a: 2 };\nif(z){ y(); }"), []);
  assert.deepEqual(un("BACKLOG.md", "a", "b"), []);
});
test("accord design : un plafond baisse librement, mais ne se relève ni ne se retire sans accord", () => {
  const b = v => JSON.stringify(v);
  assert.deepEqual(un("tests/ux/budget.json", b({ e: { x: 5 } }), b({ e: { x: 3 }, neuf: { x: 9 } })), []);
  assert.equal(un("tests/ux/budget.json", b({ e: { x: 5 } }), b({ e: { x: 6 } })).length, 1);
  assert.equal(un("tests/ux/budget.json", b({ e: { x: 5 } }), b({ e: {} })).length, 1);
  assert.equal(un("tests/ux/budget.json", b({ e: { x: 5 } }), b({})).length, 1);
  assert.equal(un("scripts/ux/mesures.js", "a", "b").length, 1);
  assert.deepEqual(un("scripts/ux/mesures.js", null, "b"), []);
});
test("accord design : on ne peut pas débrancher le harnais sans accord", () => {
  const p = c => JSON.stringify({ scripts: { test: "x", "test:ux": c } });
  assert.equal(un("package.json", p("node --test"), p("true")).length, 1);
  assert.deepEqual(un("package.json", p("a"), p("a").replace('"x"', '"y"')), []);
  for(const f of [".github/workflows/tests.yml", ".github/workflows/design.yml", "tests/e2e/helpers.js", "scripts/ux/accord.js", "tests/ux/ux.test.js"])
    assert.equal(un(f, "a", "b").length, 1, f);
});
test("accord design : chaque module qui injecte du style est bien reconnu", () => {
  const fs = require("node:fs"), path = require("node:path"), js = path.join(__dirname, "../js");
  for(const f of fs.readdirSync(js)){
    const src = fs.readFileSync(path.join(js, f), "utf8");
    if(!/createElement\("style"\)/.test(src)) continue;
    const regle = /\n[.#][^\n{`;]*\{/.exec(src.slice(src.search(/(?:STYLES|textContent) = `\n/)));
    assert.equal(un("js/" + f, src, src.replace(regle[0], regle[0] + "top:1px;")).length, 1, f);
  }
});
