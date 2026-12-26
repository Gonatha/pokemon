// Conservation des données : le navigateur est prié de ne pas effacer la collection (navigator.storage.persist).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp, ls } = require("./helpers");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

// Faux navigator.storage qui compte les appels ; mode : "normal", "deja" (déjà accordé), "rejette", "absent"
const faux = (mode, ua) => async ctx => {
  await ctx.addInitScript(([mode, ua]) => {
    window.__st = { persisted: 0, persist: 0 };
    if(ua) Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua, configurable: true });
    const api = mode === "absent" ? undefined : {
      persisted(){ window.__st.persisted++; return Promise.resolve(mode === "deja"); },
      persist(){ window.__st.persist++; return mode === "rejette" ? Promise.reject(new Error("refusé")) : Promise.resolve(true); },
      estimate(){ return Promise.resolve({ usage: 0, quota: 1e9 }); },
    };
    Object.defineProperty(Navigator.prototype, "storage", { get: () => api, configurable: true });
  }, [mode, ua || null]);
};
const appels = page => page.evaluate(() => ({ ...window.__st }));
const cocher = async (page, id) => { await page.locator(`[data-own="${id}"]`).check(); };

test("conservation : demandée une seule fois, après une carte cochée — jamais au chargement", async () => {
  const page = await openApp(env.browser, env.url, { hash: "set-sv01", storage: { "pk.owned": { "sv01-001": true } }, prepare: faux("normal") });
  await page.locator('[data-own="sv01-004"]').waitFor();
  await page.waitForTimeout(300);
  assert.deepEqual(await appels(page), { persisted: 0, persist: 0 }, "au chargement sans compte : rien (collection déjà là, rien d'enregistré)");
  await cocher(page, "sv01-002");
  await page.waitForFunction(() => window.__st.persist === 1);
  await cocher(page, "sv01-003");
  await page.waitForTimeout(200);
  assert.deepEqual(await appels(page), { persisted: 1, persist: 1 }, "une seule fois par séance");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("conservation : « Tout cocher » la demande aussi ; déjà accordée, rien n'est redemandé", async () => {
  let page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: faux("normal") });
  await page.locator('[data-own="sv01-004"]').waitFor();
  if(!await page.locator("#checkAll").isVisible()) await page.locator("summary", { hasText: "Actions" }).click();
  await page.locator("#checkAll").click();
  await page.waitForTimeout(500);   // « Confirmer » : un double toucher (< 400 ms) ne compte pas
  await page.locator("#checkAll").click();   // « Confirmer (4 cartes) »
  await page.waitForFunction(() => window.__st.persist === 1);
  assert.equal(Object.keys(await ls(page, "pk.owned")).length, 4);
  assert.deepEqual(page.errors, []);
  await page.context().close();

  page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: faux("deja") });
  await page.locator('[data-own="sv01-004"]').waitFor();
  await cocher(page, "sv01-001");
  await page.waitForFunction(() => window.__st.persisted === 1);
  await page.waitForTimeout(200);
  assert.equal((await appels(page)).persist, 0, "déjà conservées : pas de nouvelle demande");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("conservation : jamais sur Firefox (demande d'autorisation) ; API absente ou refus : la carte est cochée sans erreur", async () => {
  let page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: faux("normal", "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0") });
  await page.locator('[data-own="sv01-004"]').waitFor();
  await cocher(page, "sv01-001");
  await page.waitForTimeout(300);
  assert.deepEqual(await appels(page), { persisted: 0, persist: 0 }, "Firefox : pas même persisted()");
  await page.context().close();

  for(const mode of ["absent", "rejette"]){
    page = await openApp(env.browser, env.url, { hash: "set-sv01", prepare: faux(mode) });
    await page.locator('[data-own="sv01-004"]').waitFor();
    await cocher(page, "sv01-001");
    await page.waitForTimeout(300);
    assert.deepEqual(await ls(page, "pk.owned"), { "sv01-001": true }, `${mode} : la carte est bien enregistrée`);
    assert.deepEqual(page.errors, [], `${mode} : aucune erreur`);
    await page.context().close();
  }
});
