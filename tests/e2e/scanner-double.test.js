// Scanner : ajouter un double dit combien on en a désormais (avant : le même message qu'une carte neuve).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, FAKE_CAMERA, fakeScanner, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(FAKE_CAMERA); });
test.after(async () => { await env.close(); });

const toastTexte = page => page.evaluate(() => { const t = document.querySelector("#toast"); return t && !t.hidden ? t.textContent : ""; });

async function ajouter(page, nom, attendu){
  await page.locator("#scanQ").fill(nom);
  await page.locator("#scanQ").press("Enter");
  await page.locator("#scanDlg .scan-res h3", { hasText: nom }).waitFor({ timeout: 15000 });
  await page.locator("#scanDlg [data-scan-ok]").first().click();
  await page.waitForFunction(t => document.querySelector("#toast")?.textContent === t, attendu, { timeout: 5000 }).catch(() => {});
  assert.equal(await toastTexte(page), attendu);
}

test("scanner : un double ajouté dit « tu en as N », une carte neuve garde son message", async () => {
  // Salamèche est déjà cochée dans la collection (jamais scannée) ; Pikachu ne l'est pas
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-002": true } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.card[data-id="sv01-001"]').waitFor();
  await fakeScanner(page);
  await page.locator("#scanBtn").click();
  await ajouter(page, "Pikachu", "Pikachu ajoutée à ta collection ✓");
  await ajouter(page, "Pikachu", "Pikachu : exemplaire ajouté, tu en as 2 ✓");
  await ajouter(page, "Pikachu", "Pikachu : exemplaire ajouté, tu en as 3 ✓");
  assert.equal((await ls(page, "pk.items"))["sv01-001"].q, 3);
  await ajouter(page, "Salamèche", "Salamèche : exemplaire ajouté, tu en as 2 ✓");
  assert.equal((await ls(page, "pk.items"))["sv01-002"].q, 2);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
