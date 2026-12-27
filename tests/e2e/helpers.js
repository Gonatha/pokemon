// Outils des tests de bout en bout : serveur statique, navigateur, faux TCGdex et faux Supabase.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { tcgdex } = require("./fixtures");
const F = require("../fausses-cartes");

const ROOT = path.resolve(__dirname, "../..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".css": "text/css" };

function startStatic(){
  return new Promise(resolve => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if(p.endsWith("/")) p += "index.html";
      const file = path.join(ROOT, p);
      if(!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()){ res.writeHead(404); res.end(); return; }
      res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}/` }));
  });
}

const API_METHODS = ["session", "signIn", "signUp", "resetPassword", "updatePassword", "signOut",
  "getDetails", "saveDetails", "collectionVersion", "loadCollection", "saveCollection", "listBackups", "getBackup",
  "getProfile", "createProfile", "updateProfile", "publishLists", "getShared", "getUserLists", "findMatches",
  "myFriends", "requestFriend", "respondFriend", "removeFriend", "blockUser", "report", "myTrades",
  "proposeTrade", "respondTrade", "deleteMyData", "logEvents", "isAdmin", "adminDashboard", "adminReports",
  "adminResolveReport", "adminEvents"];

// Ouvre l'app dans un nouveau contexte.
//  fake   : FakeServer partagé (absent → app sans synchro cloud)
//  user   : identifiant de l'utilisateur connecté (absent → visiteur sans compte)
//  storage: contenu initial du localStorage
//  prepare: async (context) => …, appelé avant le chargement de la page (ex. routes propres à un test,
//           prioritaires sur celles d'ici car déclarées après)
async function openApp(browser, baseUrl, { fake, user, storage, hash = "", prepare } = {}){
  const context = await browser.newContext({ serviceWorkers: "block", locale: "fr-FR" });
  await context.route("https://api.tcgdex.net/**", route => {
    const body = tcgdex(route.request().url());
    return body ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) }) : route.fulfill({ status: 404, body: "{}" });
  });
  // Polices, images et tout le reste d'externe : coupés (les tests ne dépendent pas d'internet)
  await context.route(/^https:\/\/(?!api\.tcgdex\.net)/, route => route.abort());
  if(storage){
    await context.addInitScript(s => {
      if(sessionStorage.getItem("__seeded")) return;
      sessionStorage.setItem("__seeded", "1");
      for(const [k, v] of Object.entries(s)) localStorage.setItem(k, JSON.stringify(v));
    }, storage);
  }
  if(fake){
    // L'utilisateur de la page change quand on se connecte, s'inscrit ou se déconnecte depuis l'app
    let current = user || null;
    await context.exposeFunction("__fake", (method, args) => {
      const res = fake.handle(current, method, args);
      if(method === "signIn") current = res.id;
      else if(method === "signUp" && res.user) current = res.user.id;
      else if(method === "signOut") current = null;
      return res;
    });
    await context.addInitScript(methods => {
      const api = {};
      for(const m of methods) api[m] = (...args) => window.__fake(m, args);
      api.onAuth = cb => { window.__authCb = cb; };
      window.CARDFOLIO_TEST_API = api;
    }, API_METHODS);
  }
  if(prepare) await prepare(context);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(baseUrl + (hash ? "#" + hash : ""));
  page.errors = errors;
  return page;
}

// launch : options de lancement de Chromium (ex. fausse caméra pour le scanner)
async function setup(launch){
  const { srv, url } = await startStatic();
  const browser = await chromium.launch(launch);
  return { url, browser, async close(){ await browser.close(); srv.close(); } };
}
// Chromium avec une fausse caméra (mire animée), autorisée sans question
const FAKE_CAMERA = { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] };
// Faux moteur de lecture de texte (à la place de Tesseract.js, servi par jsDelivr) : chaque lecture
// renvoie le texte de window.__ocrText, le « x/y » placé comme un vrai mot. Compte aussi les notes
// jouées (window.__notes) pour vérifier le « gling ».
async function fakeScanner(page){
  await page.route("https://cdn.jsdelivr.net/npm/tesseract.js*/**", route => route.fulfill({ status: 200, contentType: "text/javascript", body: `
    window.__ocrText = window.__ocrText || "";
    window.Tesseract = { createWorker: async () => ({
      setParameters: async () => {},
      terminate: async () => {},
      recognize: async () => {
        await new Promise(r => setTimeout(r, 30));
        const text = window.__ocrText || "";
        const words = text.split(/\s+/).filter(Boolean).map((w, i) => ({ text: w, bbox: { x0: 20 + i * 90, y0: 20, x1: 100 + i * 90, y1: 44 } }));
        return { data: { text, blocks: [{ paragraphs: [{ lines: [{ words }] }] }] } };
      },
    }) };` }));
  await page.evaluate(() => {
    window.__notes = 0;
    const AC = window.AudioContext;
    const orig = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function(){ window.__notes++; return orig.call(this); };
  });
}

// Caméra qui filme des cartes dessinées (tests/fausses-cartes.js), avec le catalogue d'empreintes qui va avec.
// ids : { identifiant de carte: n° de dessin }
async function fausseVue(context, cartes, ids = { "sv01-001": 1, "sv02-002": 2 }){
  const im = F.image(450, 480, cartes);
  await context.route("**/data/card-prints.bin", route => route.fulfill({ status: 200, contentType: "application/octet-stream", body: F.catalogue(ids) }));
  await context.addInitScript(({ b64, w, h }) => {
    navigator.mediaDevices.getUserMedia = async () => {
      const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const g = cv.getContext("2d"), d = new ImageData(Uint8ClampedArray.from(atob(b64), c => c.charCodeAt(0)), w, h);
      const pose = () => g.putImageData(d, 0, 0); pose(); setInterval(pose, 40);
      return cv.captureStream(25);
    };
  }, { b64: Buffer.from(im.data).toString("base64"), w: im.width, h: im.height });
}

const ls = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), key);

module.exports = { setup, openApp, ls, FAKE_CAMERA, fakeScanner, fausseVue };
