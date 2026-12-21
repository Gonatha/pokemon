// Scan d'une page de classeur (js/multiscan.js) — lancer avec : npm run test:e2e
// Le moteur OCR (chargé d'internet) n'est pas disponible ici : l'analyse de la photo est simulée, et
// tout le reste (relecture en grille, confirmation, ajout, rangement en classeur) est réel.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const PHOTO = path.resolve(__dirname, "../../icons/icon-192.png");
const card = (id, name, localId, extra) => ({ id, name, localId, setId: id.split("-")[0], image: null, score: 100, vis: .8, ...extra });
// Page 2 × 2 : une sûre, une à vérifier (mauvaise proposition en 1ʳᵉ position), une déjà possédée, une vide
const PAGE = [
  { r: 0, c: 0, cands: [card("sv01-001", "Pikachu", "001", { sure: true })] },
  { r: 0, c: 1, cands: [card("sv01-003", "Carapuce", "003", { sure: false }), card("sv02-001", "Évoli", "001")] },
  { r: 1, c: 0, cands: [card("sv01-002", "Salamèche", "002", { sure: true })] },
  { r: 1, c: 1, blank: true, cands: [] },
];
async function ouvrir(page){
  await page.evaluate(cells => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error("non"), { name: "NotFoundError" }));
    window.MultiScan.analyze = async (img, cols, rows, onProgress) => {
      window.__fmt = [cols, rows];
      cells.forEach((_, i) => onProgress(i + 1, cells.length));
      return { cells: JSON.parse(JSON.stringify(cells)), angle: 0 };
    };
  }, PAGE);
  await page.locator("#scanBtn").click();
  await page.locator("#scanPage").click();
  await page.locator(".ms-fmt").waitFor();
}

test("page de classeur : relecture en grille, confirmation d'une case douteuse, ajout et nouveau classeur", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-002": true }, "pk.binders": {
    b33: { id: "b33", name: "Grand", cols: 3, rows: 3, sheets: 1, created: 1, updated: 1, slots: [] },
    b22: { id: "b22", name: "Petit", cols: 2, rows: 2, sheets: 1, created: 2, updated: 2, slots: [] } } } });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await ouvrir(page);
  await page.locator('.ms-fmt label', { hasText: "2 × 2" }).click();
  await page.locator("#msFile").setInputFiles(PHOTO);
  await page.locator(".ms-grid").waitFor();
  assert.deepEqual(await page.evaluate(() => window.__fmt), [2, 2], "format choisi transmis à l'analyse");
  assert.equal(await page.locator(".ms-sum").innerText(), "2 reconnues · 1 à vérifier · 1 pochette vide");
  // La case douteuse n'est pas ajoutée d'office
  assert.equal(await page.locator("#msAdd").innerText(), "Ajouter 2 cartes");
  assert.match(await page.locator('[data-ms-cell="1"]').getAttribute("aria-label"), /à vérifier, peut-être Carapuce/);
  // Seuls les classeurs au même format (2 × 2) sont proposés comme destination
  assert.deepEqual(await page.locator("#msTo option").evaluateAll(l => l.map(o => o.value)), ["", "new", "b22"]);
  // On la touche, on choisit la bonne carte parmi les propositions ; le focus revient sur la case
  await page.locator('[data-ms-cell="1"]').click();
  await page.locator('.ms-detail [data-ms-pick="1"]').click();
  assert.equal(await page.evaluate(() => document.activeElement.dataset.msCell), "1", "focus clavier rendu à la case");
  assert.match(await page.locator('[data-ms-cell="1"]').getAttribute("aria-label"), /Évoli.*confirmée/);
  assert.equal(await page.locator("#msAdd").innerText(), "Ajouter 3 cartes");
  // Rangement dans un nouveau classeur au même format, la page telle quelle
  await page.locator("#msTo").selectOption("new");
  await page.locator("#msAdd").click();
  await page.locator(".ms-out .scan-done").waitFor();
  assert.match(await page.locator(".ms-out .scan-done").innerText(), /2 cartes ajoutées à ta collection, 1 déjà possédée · rangées dans « Scan du/);
  const owned = await ls(page, "pk.owned");
  assert.equal(owned["sv01-001"], true);
  assert.equal(owned["sv02-001"], true);
  assert.equal(owned["sv01-002"], true, "carte déjà possédée : pas d'exemplaire en plus par défaut");
  assert.equal(owned["sv01-003"], undefined, "la mauvaise proposition n'est pas ajoutée");
  const bs = Object.values(await ls(page, "pk.binders")).filter(b => !["b33", "b22"].includes(b.id));
  assert.equal(bs.length, 1);
  assert.deepEqual([bs[0].cols, bs[0].rows], [2, 2]);
  assert.deepEqual(bs[0].slots.slice(0, 4), ["sv01-001", "sv02-001", "sv01-002", null], "même place que sur la photo");
  // Page suivante : rangée sur une nouvelle page du même classeur
  await page.locator("#msFile").setInputFiles(PHOTO);
  await page.locator(".ms-grid").waitFor();
  assert.equal(await page.locator("#msTo").inputValue(), bs[0].id, "le classeur créé reste la destination");
  await page.locator("#msDup").check();
  await page.locator("#msAdd").click();
  await page.locator(".ms-out .scan-done").waitFor();
  const b2 = (await ls(page, "pk.binders"))[bs[0].id];
  assert.deepEqual(b2.slots.slice(4, 8), ["sv01-001", null, "sv01-002", null], "2ᵉ page : case douteuse non confirmée laissée vide");
  // « Voir le classeur » ferme le scanner et ouvre le classeur
  await page.locator("#msSee").click();
  await page.locator('.bd-bar [data-act="pages"]').waitFor();
  assert.equal(await page.locator("#scanDlg").evaluate(d => d.open), false);
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("page de classeur : « Ajouter » désactivé sans carte retenue ; retour au scan d'une carte", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await ouvrir(page);
  await page.evaluate(() => { window.MultiScan.analyze = async () => ({ cells: [0, 1, 2, 3].map(i => ({ r: i >> 1, c: i & 1, cands: [] })) }); });
  await page.locator("#msFile").setInputFiles(PHOTO);
  await page.locator(".ms-grid").waitFor();
  assert.equal(await page.locator("#msAdd").isDisabled(), true);
  assert.match(await page.locator(".ms-warn").innerText(), /Peu de cartes reconnues/);
  await page.locator("#msBack").click();
  await page.locator("#scanQ").waitFor();
  assert.deepEqual(page.errors, []);
  await page.close();
});

test("page de classeur : valider une case douteuse en un geste, la suivante s'ouvre seule ; « tout confirmer »", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await ouvrir(page);
  const deux = [
    { r: 0, c: 0, cands: [card("sv01-001", "Pikachu", "001", { sure: false })] },
    { r: 0, c: 1, cands: [card("sv01-003", "Carapuce", "003", { sure: false })] },
    { r: 1, c: 0, cands: [card("sv01-002", "Salamèche", "002", { sure: true })] },
    { r: 1, c: 1, cands: [] },
  ];
  await page.evaluate(cells => { window.MultiScan.analyze = async () => ({ cells: JSON.parse(JSON.stringify(cells)) }); }, deux);
  await page.locator("#msFile").setInputFiles(PHOTO);
  await page.locator(".ms-grid").waitFor();
  // Consigne et formats repliés une fois la photo lue : la grille est en haut
  assert.equal(await page.locator(".ms-fmt").isVisible(), false);
  // Panneau sous la case touchée : ta photo et la proposition côte à côte, « Oui, c'est Pikachu »
  await page.locator('[data-ms-cell="0"]').click();
  const ok = page.locator(".ms-detail .ms-ok");
  assert.equal(await ok.innerText(), "✓ Oui, c'est Pikachu");
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains("ms-ok")), true, "focus sur « Oui »");
  assert.ok(await ok.isVisible() && (await ok.boundingBox()).y < 844, "le bouton est à l'écran, pas sous la grille");
  await ok.click();
  // La case suivante à vérifier s'ouvre d'elle-même
  assert.equal(await page.locator(".ms-detail .ms-ok").innerText(), "✓ Oui, c'est Carapuce");
  await page.locator(".ms-detail [data-ms-skip]").click();
  // Puis la case non reconnue (recherche), et plus rien ensuite
  await page.locator(".ms-detail #msQ").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), "msQ");
  await page.locator(".ms-detail [data-ms-skip]").click();
  assert.equal(await page.locator(".ms-detail").count(), 0);
  assert.equal(await page.locator("#msAdd").innerText(), "Ajouter 2 cartes");
  // « Les N propositions sont bonnes » : ne reste que Carapuce, laissée de côté → plus de bouton
  assert.equal(await page.locator("#msAll").count(), 0);
  // Nouvelle photo : confirmer d'un coup toutes les propositions douteuses
  await page.locator("#msFile").setInputFiles(PHOTO);
  await page.locator("#msAll").waitFor();
  assert.equal(await page.locator("#msAll").innerText(), "✓ Les 2 propositions sont bonnes");
  await page.locator("#msAll").click();
  assert.equal(await page.locator("#msAdd").innerText(), "Ajouter 3 cartes");
  assert.deepEqual(page.errors, []);
  await page.close();
});
