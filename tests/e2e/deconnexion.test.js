// « Se déconnecter » demande une déconnexion de cet appareil seulement ({ partout: false }) ; « Effacer mes données
// en ligne » demande celle de tous les appareils ({ partout: true }). La traduction en portée Supabase est testée
// dans tests/cloud-deconnexion.test.js.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");

const MOI = "00000000-0000-4000-8000-00000000000a";
let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Ouvre l'app connectée et note les arguments reçus par Cloud.api.signOut
async function ouvrir({ profil = true } = {}){
  const fake = new FakeServer();
  fake.addUser(MOI, "moi@example.test");
  if(profil) fake.setProfile(MOI, { pseudo: "Moi" });
  const page = await openApp(env.browser, env.url, { fake, user: MOI, storage: { "pk.owned": { "sv01-001": true } } });
  await page.waitForFunction(() => window.Cloud && Cloud.ready && Cloud.lastSyncFrom > 0);
  await page.evaluate(() => {
    window.__sorties = [];
    const orig = Cloud.api.signOut;
    Cloud.api.signOut = (...args) => { window.__sorties.push(args); return orig(...args); };
  });
  return { page, fake };
}
const finie = async page => {
  await page.waitForFunction(() => !Cloud.user && window.__sorties.length > 0);
  return page.evaluate(() => window.__sorties);
};

test("« Se déconnecter » (Mon compte) : cet appareil seulement", { timeout: 60000 }, async () => {
  const { page } = await ouvrir();
  await page.locator("#accountBtn").click();
  await page.locator("#acOut").click();
  assert.deepEqual(await finie(page), [[{ partout: false }]]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Se déconnecter » (profil à compléter) : cet appareil seulement", { timeout: 60000 }, async () => {
  const { page } = await ouvrir({ profil: false });
  if(!(await page.locator("#cpOut").isVisible())) await page.locator("#accountBtn").click();
  await page.locator("#cpOut").click();
  assert.deepEqual(await finie(page), [[{ partout: false }]]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("« Effacer mes données en ligne » : tous les appareils", { timeout: 60000 }, async () => {
  const { page, fake } = await ouvrir();
  page.on("dialog", d => d.accept());
  await page.locator("#accountBtn").click();
  await page.locator("#acDelete").click();
  assert.deepEqual(await finie(page), [[{ partout: true }]]);
  assert.equal(fake.collections.get(MOI), undefined);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
