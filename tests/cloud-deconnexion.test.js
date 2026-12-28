// « Se déconnecter » ne déconnecte que CET appareil (portée locale de Supabase : la session est retirée de l'appareil
// sans dépendre du réseau) ; « Effacer mes données en ligne » déconnecte tous les appareils. Avant : portée globale
// par défaut — se déconnecter du téléphone déconnectait aussi l'ordinateur, et sans réseau la session restait.
// L'adaptateur `supabaseApi` de js/cloud.js est extrait et appelé avec un faux client (le faux serveur des tests de
// bout en bout remplace cet adaptateur et ne voit pas la portée).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const src = fs.readFileSync(path.join(__dirname, "..", "js", "cloud.js"), "utf8");
function extraire(nom){
  const debut = src.indexOf(`function ${nom}(`);
  assert.ok(debut >= 0, `${nom} introuvable dans js/cloud.js`);
  let i = src.indexOf("{", debut), prof = 0;
  for(; i < src.length; i++){ if(src[i] === "{") prof++; else if(src[i] === "}" && --prof === 0) break; }
  return src.slice(debut, i + 1);
}
const supabaseApi = new Function("Cloud", "siteUrl", "C", extraire("supabaseApi") + "\nreturn supabaseApi;")({ user: { id: "u1" } }, "https://exemple.test/", {});

function fauxClient(erreurGlobale){
  const appels = [];
  return { appels, client: { auth: { signOut: async (o) => { appels.push(o); return { error: erreurGlobale && o.scope === "global" ? { message: "Failed to fetch" } : null }; } } } };
}

test("« Se déconnecter » : portée locale (cet appareil seulement)", async () => {
  const f = fauxClient();
  await supabaseApi(f.client).signOut();
  await supabaseApi(f.client).signOut({});
  await supabaseApi(f.client).signOut({ partout: false });
  assert.deepEqual(f.appels, [{ scope: "local" }, { scope: "local" }, { scope: "local" }]);
});

test("après « Effacer mes données en ligne » : tous les appareils", async () => {
  const f = fauxClient();
  await supabaseApi(f.client).signOut({ partout: true });
  assert.deepEqual(f.appels, [{ scope: "global" }]);
  // Tous les appareils refusé (réseau tombé) : au moins celui-ci
  const g = fauxClient(true);
  await supabaseApi(g.client).signOut({ partout: true });
  assert.deepEqual(g.appels, [{ scope: "global" }, { scope: "local" }]);
});

test("l'effacement des données en ligne demande la déconnexion de tous les appareils ; les autres sorties, non", () => {
  // Le geste « Effacer » appelle signOut(true) ; l'effacement venu d'ailleurs, non (les deux boutons « Se déconnecter » :
  // tests/e2e/deconnexion.test.js)
  assert.match(src, /await Cloud\.api\.deleteMyData\(\);[\s\S]{0,400}await signOut\(true\);/);
  assert.equal((src.match(/signOut\(true\)/g) || []).length, 1);
  assert.match(extraire("signOut"), /Cloud\.api\.signOut\(\{ partout: partout === true \}\)/);
});
