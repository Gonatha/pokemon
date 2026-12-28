// « Retirer l'image » ne retire que la partie choisie (Couverture, Tout le classeur, Page N). Avant, retirer la photo
// d'une page effaçait aussi la couverture et le fond, sans retour possible (les photos ne sont pas synchronisées).
// Lancer avec : npm run test:e2e
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { setup, openApp } = require("./helpers");
const B = require("../../js/binder.js");

let env;
test.before(async () => { env = await setup(); });
test.after(async () => { await env.close(); });

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PARTS = ["cover", "bg", "p0"];
const classeur = () => ({ ...B.create({ id: "a", cols: 2, rows: 1, sheets: 2, name: "Classeur A",
  content: ["sv01-001", "sv01-002"], source: { kind: "pick" } }), bg: "img", pageBg: { 0: "img" } });
const photos = page => page.evaluate(parts => Object.fromEntries(parts.map(k => [k, localStorage.getItem("pk.binderImg.a." + k) != null])), PARTS);
const etat = page => page.evaluate(() => { const b = JSON.parse(localStorage.getItem("pk.binders")).a; return { bg: b.bg, p0: (b.pageBg || {})[0] || null }; });

async function ouvrir(){
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: classeur() } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.evaluate(([parts, png]) => parts.forEach(k => localStorage.setItem("pk.binderImg.a." + k, png)), [PARTS, PNG]);
  await page.locator('[data-act="style"]').click();
  await page.locator("#bsNoImg").waitFor();
  return page;
}
const message = page => page.evaluate(() => { const t = document.querySelector(".toast"); return t && !t.hidden ? t.textContent : ""; });

test("classeur : « Retirer l'image » sur une page ne retire que la photo de cette page", async () => {
  const page = await ouvrir();
  await page.locator('[data-scope="page"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: false }, "couverture et fond gardés");
  assert.deepEqual(await etat(page), { bg: "img", p0: null });
  assert.equal(await message(page), "Image retirée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : « Retirer l'image » sur la couverture (par défaut) garde le fond et les pages ; le fond seul ensuite", async () => {
  const page = await ouvrir();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: false, bg: true, p0: true });
  assert.deepEqual(await etat(page), { bg: "img", p0: "img" });
  // Rien de plus sur la couverture : c'est dit, rien d'autre n'est effacé
  await page.locator("#bsNoImg").click();
  assert.match(await message(page), /Pas d'image sur la couverture/);
  assert.deepEqual(await photos(page), { cover: false, bg: true, p0: true });
  // « Tout le classeur » : le fond seulement
  await page.locator('[data-scope="inside"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await photos(page), { cover: false, bg: false, p0: true });
  assert.deepEqual(await etat(page), { bg: null, p0: "img" });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : page marquée « image » sans la photo sur cet appareil (synchronisée) → « Retirer » la rend au fond du classeur", async () => {
  const page = await ouvrir();
  await page.evaluate(() => localStorage.removeItem("pk.binderImg.a.p0"));
  await page.locator('[data-scope="page"]').click();
  await page.locator("#bsNoImg").click();
  assert.deepEqual(await etat(page), { bg: "img", p0: null });
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: false });
  assert.equal(await message(page), "Image retirée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Une couleur ou une palette ne détruit plus la photo de couverture sans accord (avant : une pastille touchée
// « pour voir » l'effaçait, sans question ni retour possible)
const couleur = page => page.evaluate(() => JSON.parse(localStorage.getItem("pk.binders")).a.color);
function repondre(page, accepter){
  const vus = [];
  page.on("dialog", d => { vus.push(d.message()); accepter ? d.accept() : d.dismiss(); });
  return vus;
}

test("classeur : une pastille de couleur sur une photo de couverture demande d'abord ; refusé, rien ne change", async () => {
  const page = await ouvrir();
  const vus = repondre(page, false);
  const avant = await couleur(page);
  // Pas la 1re pastille : c'est la couleur par défaut, « inchangée » passerait pour une mauvaise raison (relecteur)
  assert.notEqual(await page.locator(".bw-swatches .sw[data-val]").nth(1).getAttribute("data-val"), avant);
  await page.locator(".bw-swatches .sw[data-val]").nth(1).click();
  assert.equal(vus.length, 1);
  assert.match(vus[0], /Remplacer la photo de couverture/);
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: true }, "photo gardée");
  assert.equal(await couleur(page), avant, "couleur inchangée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : pastille acceptée → couleur posée, photo retirée ; sans photo, aucune question", async () => {
  const page = await ouvrir();
  const vus = repondre(page, true);
  const sw = page.locator(".bw-swatches .sw[data-val]").nth(1);
  const val = await sw.getAttribute("data-val");
  assert.notEqual(val, await couleur(page));
  await sw.click();
  assert.equal(vus.length, 1);
  assert.deepEqual(await photos(page), { cover: false, bg: true, p0: true });
  assert.equal(await couleur(page), val);
  await page.locator(".bw-swatches .sw[data-val]").nth(2).click();
  assert.equal(vus.length, 1, "plus de photo : plus de question");
  assert.equal(await couleur(page), await page.locator(".bw-swatches .sw[data-val]").nth(2).getAttribute("data-val"));
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : palette sur une photo de couverture — refusée, la photo reste ; acceptée, la couverture prend sa couleur", async () => {
  const page = await ouvrir();
  const vus = repondre(page, false);
  const pal = await page.evaluate(() => CardfolioBinder.PALETTES.find(p => p.id === "foret"));
  await page.locator('[data-pal="foret"]').click();
  assert.equal(vus.length, 1);
  assert.match(vus[0], /^Appliquer cette palette à tout le classeur \? La photo de couverture sera retirée de cet appareil\. La photo de fond et la photo de la page 1 ne s'afficheront plus/);
  assert.match(vus[0], /Annuler : tes photos restent, seules les couleurs changent\.$/);
  assert.equal((await photos(page)).cover, true, "refusé : photo gardée");
  const lu = () => page.evaluate(() => { const b = JSON.parse(localStorage.getItem("pk.binders")).a; return { color: b.color, bg: b.bg }; });
  // Refusé : la couverture prend la couleur de la palette ; le fond et la page 1, en photo, la gardent (#185)
  assert.deepEqual(await lu(), { color: pal.cover, bg: "img" }, "refusé : la couverture prend la palette, le fond photo reste");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("pk.binders")).a.pageBg[0]), "img");
  page.removeAllListeners("dialog");
  repondre(page, true);
  await page.locator('[data-pal="foret"]').click();
  assert.equal((await photos(page)).cover, false, "accepté : photo retirée, la palette se voit");
  assert.deepEqual(await lu(), { color: pal.cover, bg: pal.bg });
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Couleur personnalisée refusée : le champ ne doit pas garder la couleur non appliquée (le navigateur n'émet pas
// « change » si on rechoisit la même valeur : la question ne reviendrait pas et rien ne se passerait)
test("classeur : couleur personnalisée refusée → le champ revient à sa valeur d'avant", async () => {
  const page = await ouvrir();
  const vus = repondre(page, false);
  const champ = page.locator("#bsColor");
  const avant = await champ.inputValue();
  await champ.fill("#00ff00");
  assert.equal(vus.length, 1);
  assert.equal((await photos(page)).cover, true);
  assert.equal(await champ.inputValue(), avant, "le champ garde la couleur refusée");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// Une couleur de fond ou de page ne masque plus sans question une photo de fond ou de page (avant : plus affichée,
// plus exportée, sans retour — la photo restait seulement sur l'appareil)
const exportees = page => page.evaluate(() => Object.keys(CardfolioBinder.exportPhotos(binders, Object.keys(localStorage), k => localStorage.getItem(k)).a || {}).sort());

test("classeur : couleur « Tout le classeur » sur un fond photo — refusée, rien ne change ; acceptée, la couleur remplace (photos gardées sur l'appareil)", async () => {
  const page = await ouvrir();
  const vus = repondre(page, false);
  await page.locator('[data-scope="inside"]').click();
  const sw = page.locator(".bw-swatches .sw[data-val]").nth(1), val = await sw.getAttribute("data-val");
  await sw.click();
  assert.equal(vus.length, 1);
  assert.match(vus[0], /^Cette couleur va masquer la photo de fond et la photo de la page 1 : elles ne s'afficheront plus/);
  assert.deepEqual(await etat(page), { bg: "img", p0: "img" }, "refusé : fond et page photo gardés");
  assert.deepEqual(await exportees(page), ["bg", "cover", "p0"]);
  page.removeAllListeners("dialog"); repondre(page, true);
  await sw.click();
  assert.deepEqual(await etat(page), { bg: val, p0: null });
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: true }, "rien n'est effacé de l'appareil");
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : couleur sur la page 1 en photo — refusée (pastille ou couleur personnalisée), la page garde sa photo", async () => {
  const page = await ouvrir();
  const vus = repondre(page, false);
  await page.locator('[data-scope="page"]').click();
  await page.locator(".bw-swatches .sw[data-val]").nth(1).click();
  assert.equal(vus.length, 1);
  assert.match(vus[0], /^Cette couleur va masquer la photo de la page 1 : elle ne s'affichera plus/);
  assert.deepEqual(await etat(page), { bg: "img", p0: "img" });
  // Couleur personnalisée refusée : le sélecteur revient aussi
  const avant = await page.locator("#bsColor").inputValue();
  await page.locator("#bsColor").fill("#00ff00");
  assert.equal(await page.locator("#bsColor").inputValue(), avant);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : palette, tout refuser → toutes les photos restent affichées et exportées, la couverture prend la palette", async () => {
  const page = await ouvrir();
  await page.evaluate(() => localStorage.removeItem("pk.binderImg.a.cover"));   // ni photo de couverture : la question parle du dessous seul
  const vus = repondre(page, false);
  const pal = await page.evaluate(() => CardfolioBinder.PALETTES.find(p => p.id === "foret"));
  await page.locator('[data-pal="foret"]').click();
  assert.equal(vus.length, 1, "une seule question");
  assert.match(vus[0], /^Appliquer cette palette à tout le classeur \? La photo de fond et la photo de la page 1 ne s'afficheront plus/);
  assert.deepEqual(await etat(page), { bg: "img", p0: "img" });
  assert.equal(await couleur(page), pal.cover);
  assert.deepEqual(await exportees(page), ["bg", "p0"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

// « Annuler » ne masque pas non plus : une photo de page posée APRÈS le geste annulé (la pose n'a pas d'instantané)
// doit rester affichée et exportée (testeur : popUndo restaure les `pageBg` de l'instantané, sans la marque « img »)
test("classeur : « Annuler » après la pose d'une photo de page ne la masque pas", async () => {
  const b = { ...classeur(), bg: null, pageBg: {} };
  const page = await openApp(env.browser, env.url, { hash: "classeur-a", storage: { "pk.binders": { a: b } } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".bd-where").waitFor();
  await page.locator('[data-act="edit"]').click();
  await page.locator('[data-act="reorg"]').click();
  await page.locator('[data-act="style"]').first().click();
  await page.locator('[data-scope="page"]').click();
  await page.locator("#bsFile").setInputFiles({ name: "p.png", mimeType: "image/png", buffer: Buffer.from(PNG.split(",")[1], "base64") });
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem("pk.binders")).a.pageBg || {})[0] === "img");
  await page.keyboard.press("Escape");
  await page.locator('[data-act="undo"]').click();
  assert.deepEqual(await etat(page), { bg: null, p0: "img" });
  assert.deepEqual(await exportees(page), ["p0"]);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : « Supprimer le classeur » annonce que ses photos seront effacées ; refusé, rien ne part", async () => {
  const page = await ouvrir();
  await page.keyboard.press("Escape");
  const vus = repondre(page, false);
  await page.locator('[data-act="more"]').click();
  await page.locator('[data-act="delete"]').click();
  assert.equal(vus.length, 1);
  assert.match(vus[0], /^Supprimer le classeur « Classeur A » \? Tes cartes restent dans ta collection\.\n\nSes 3 photos seront effacées de cet appareil\./);
  assert.deepEqual(await photos(page), { cover: true, bg: true, p0: true });
  assert.equal(await page.evaluate(() => !!JSON.parse(localStorage.getItem("pk.binders")).a), true);
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test("classeur : « Supprimer le classeur » accepté efface toutes ses photos (masquées comprises), pas celles d'un autre ; stockage illisible : la question reste posée", async () => {
  for (const illisible of [false, true]) {
    const page = await ouvrir();
    await page.keyboard.press("Escape");
    // « a10 » : préfixe voisin de « a » ; « a.p3 » : photo sans marque « img », donc non affichée
    await page.evaluate(png => { ["a10.cover", "a10.p0", "a.p3"].forEach(k => localStorage.setItem("pk.binderImg." + k, png)); }, PNG);
    if (illisible) await page.evaluate(() => {
      const lire = Storage.prototype.getItem;
      Storage.prototype.getItem = function(k){ if (String(k).startsWith("pk.binderImg.")) throw new Error("illisible"); return lire.call(this, k); };
    });
    const vus = repondre(page, true);
    await page.locator('[data-act="more"]').click();
    await page.locator('[data-act="delete"]').click();
    await page.waitForFunction(() => location.hash === "#classeurs");
    assert.equal(vus.length, 1);
    assert.match(vus[0], illisible ? /collection\.$/ : /Ses 3 photos seront effacées/);
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("pk.binderImg.")).sort()),
      ["pk.binderImg.a10.cover", "pk.binderImg.a10.p0"]);
    assert.equal(await page.evaluate(() => !!JSON.parse(localStorage.getItem("pk.binders")).a), false);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  }
});
