// La date de naissance maximale est le jour du téléphone, pas le jour UTC (champ et contrôle de js/cloud.js).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const { FakeServer } = require("./fake-server");

const ALICE = "00000000-0000-4000-8000-00000000000a";
let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

for(const [zone, utc, jour, lendemain] of [
  ["Asia/Tokyo", "2026-12-28T20:00:00Z", "2026-12-29", "2026-12-30"],        // UTC : encore la veille
  ["America/Montreal", "2026-12-29T03:30:00Z", "2026-12-28", "2026-12-29"],  // UTC : déjà le lendemain
]){
  test(`date de naissance à ${utc} (${zone}) : ${jour} accepté, ${lendemain} refusé`, async () => {
    const fake = new FakeServer();
    fake.addUser(ALICE, "alice@example.test");
    fake.setProfile(ALICE, { pseudo: "Alice" });
    fake.details.delete(ALICE);                    // profil sans informations : « Complète ton profil »
    // Fuseau posé dès la création du contexte : la fenêtre s'ouvre au démarrage
    const browser = { newContext: o => env.browser.newContext({ ...o, timezoneId: zone }) };
    const page = await openApp(browser, env.url, { fake, user: ALICE, prepare: ctx => ctx.clock.setFixedTime(new Date(utc)) });
    const f = page.locator("#cpForm");
    await f.waitFor();
    assert.equal(await f.locator('[name="birth_date"]').getAttribute("max"), jour);
    await f.locator('[name="first_name"]').fill("Léa");
    await f.locator('[name="last_name"]').fill("Durand");
    await f.locator('[name="birth_date"]').fill(lendemain);
    await f.locator('button[type="submit"]').click();
    await page.locator("#acMsg", { hasText: "Date de naissance invalide" }).waitFor();
    assert.equal(fake.details.has(ALICE), false);
    await f.locator('[name="birth_date"]').fill(jour);
    await f.locator('button[type="submit"]').click();
    await page.waitForFunction(() => !document.querySelector("#dlg").open);
    assert.equal(fake.details.get(ALICE).birth_date, jour);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
}
