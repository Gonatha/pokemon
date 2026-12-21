// Banc d'essai du scan de page : compose des pages, les passe dans MultiScan.analyze (vrai code, vraie
// API TCGdex, vrai moteur OCR : il faut internet) et compte les cartes justes / sûres / à vérifier.
// node run.js <dossier> <jeu> <scénario> [pages]   (dossier et jeu : ceux de fetch.js)
"use strict";
const fs = require("fs"), path = require("path");
const { chromium } = require("playwright");
const http = require("http");
const ROOT = path.resolve(__dirname, "../.."), B = path.resolve(process.argv[2]), HERE = __dirname;
const cards = JSON.parse(fs.readFileSync(path.join(B, process.argv[3] + ".json")));
const scen = process.argv[4] || "real", N = +(process.argv[5] || 4);
const SC = {
  clean:   {cols:3, rows:3, W:3024, H:4032, fill:.92, rot:1, keystone:0, glare:0, blur:0, light:0},
  real:    {cols:3, rows:3, W:3024, H:4032, fill:.85, rot:4, keystone:.05, glare:3, blur:1.2, light:.15, noise:14},
  hard:    {cols:3, rows:3, W:3024, H:4032, fill:.78, rot:7, keystone:.09, glare:5, blur:1.8, light:.25, noise:18},
  two:     {cols:6, rows:3, W:4032, H:3024, fill:.95, rot:2, keystone:.04, glare:3, blur:1, light:.12, noise:12, spine:true},
  vide:    {cols:3, rows:3, W:3024, H:4032, fill:.85, rot:4, keystone:.05, glare:3, blur:1.2, light:.15, noise:14, empty:[2, 4, 7]},
  low:     {cols:3, rows:3, W:1536, H:2048, fill:.88, rot:3, keystone:.04, glare:2, blur:1, light:.1, noise:12},
};
(async () => {
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if(p.endsWith("/")) p += "index.html";
    const f = p === "/__bench/compose.js" ? path.join(HERE, "compose.js") : p.startsWith("/__bench/") ? path.join(B, p.slice(9)) : path.join(ROOT, p);
    if(!fs.existsSync(f)){ res.writeHead(404); res.end(); return; }
    res.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html" : f.endsWith(".js") ? "text/javascript" : f.endsWith(".png") ? "image/png" : "application/octet-stream"});
    fs.createReadStream(f).pipe(res);
  }).listen(0);
  await new Promise(r => srv.on("listening", r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({serviceWorkers:"block", locale:"fr-FR"});
  const page = await ctx.newPage();
  page.on("pageerror", e => console.log("ERR", e.message));
  await page.goto(url);
  await page.addScriptTag({url: url + "__bench/compose.js"});

  await page.waitForFunction(() => typeof seriesData !== "undefined" && seriesData.length > 0, null, {timeout:60000});
  await page.evaluate(() => getOCR());
  const o = SC[scen]; const per = o.cols * o.rows;
  let ok = 0, tot = 0, anyCand = 0, times = [];
  const fails = [], ALL = [];
  for(let p = 0; p < N; p++){
    // tirage déterministe de cartes
    let s = 1000 + p * 7919 + (scen.length * 31); const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pick = []; const pool = cards.slice();
    while(pick.length < per) pick.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    const r = await page.evaluate(async ({o, pick, seed}) => {
      const img = await composePage({...o, seed, cards: pick.map(c => "/__bench/" + c.file)});
      const t0 = performance.now();
      const res = await MultiScan.analyze(img, o.cols, o.rows);
      return {angle:res.angle, tDetect:0, tTotal:performance.now() - t0, res: res.cells.map(c => ({how:c.how, sure:!!c.cands[0]?.sure, vis:c.cands[0]?.vis, blank:c.blank, cands:c.cands.slice(0,4).map(x => ({id:x.id, s:Math.round(x.score)}))}))};
    }, {o, pick, seed: 17 + p * 13});
    times.push(r.tTotal);
    if(o.empty){ o.empty.forEach(k => console.log("  vide", k, JSON.stringify(r.res[k]))); r.res = r.res.filter((_, k) => !o.empty.includes(k)); pick.splice(0, pick.length, ...pick.filter((_, k) => !o.empty.includes(k))); }
    r.res.forEach((x, i) => {
      ALL.push({got:x, ok: x.cands?.[0]?.id === pick[i].id, truth:pick[i].id});
      tot++; const top = x.cands?.[0]?.id;
      if(top === pick[i].id) ok++; else fails.push({truth:pick[i].id, name:pick[i].name, n:pick[i].localId, got:x});
      if(x.cands?.some(c => c.id === pick[i].id)) anyCand++;
    });
    console.log(`page ${p}: angle ${r.angle} detect ${r.tDetect|0}ms total ${(r.tTotal/1000).toFixed(1)}s  ok ${ok}/${tot}`);
  }
  console.log(`== ${scen}: top1 ${ok}/${tot} = ${(100*ok/tot).toFixed(1)} %, dans les propositions ${anyCand}/${tot}, ${(times.reduce((a,b)=>a+b,0)/times.length/1000).toFixed(1)} s/page`);
  for(const f of fails) console.log("  ✗", f.truth, f.name, f.n, JSON.stringify(f.got));
  ALL.filter(x => x.ok && !x.got.sure).forEach(x => console.log("  ? juste mais non sûr", x.truth, x.got.how, x.got.vis, JSON.stringify(x.got.cands.slice(0,2))));
  const sureOk = ALL.filter(x => x.got.sure && x.ok).length, sureKo = ALL.filter(x => x.got.sure && !x.ok).length, unsure = ALL.filter(x => !x.got.sure).length, unsureOk = ALL.filter(x => !x.got.sure && x.ok).length;
  console.log(`SÛRES justes ${sureOk}, SÛRES fausses ${sureKo} (danger), à vérifier ${unsure} (dont proposition juste ${unsureOk})`);
  const how = {}; ALL.forEach(x => { const k = x.got.how + (x.ok ? "+" : x.got.cands?.length ? "✗" : "∅"); how[k] = (how[k] || 0) + 1; }); console.log("par méthode :", JSON.stringify(how));
  await browser.close(); srv.close();
})();
