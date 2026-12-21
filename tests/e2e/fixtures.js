// Fausse API TCGdex : une série, deux extensions, des prix fixes. Aucun accès réseau pendant les tests.
"use strict";
const IMG = (set, n) => `https://assets.tcgdex.net/fr/sv/${set}/${n}`;
const SETS = {
  sv01: { id: "sv01", name: "Écarlate et Violet", releaseDate: "2023-03-31", serie: { id: "sv", name: "Écarlate et Violet" },
    cards: [["001", "Pikachu", 5], ["002", "Salamèche", 2], ["003", "Carapuce", 4.8], ["004", "Dracaufeu ex", 30]] },
  sv02: { id: "sv02", name: "Évolutions à Paldea", releaseDate: "2023-06-09", serie: { id: "sv", name: "Écarlate et Violet" },
    cards: [["001", "Évoli", 1], ["002", "Mew", 12]] },
};
// N° du Pokédex et illustrateur de chaque carte (pour la page « Explorer »)
const DEX = { "Pikachu": 25, "Salamèche": 4, "Carapuce": 7, "Dracaufeu ex": 6, "Évoli": 133, "Mew": 151 };
const ILLUS = { "sv01-001": "Atsuko Nishida", "sv02-001": "Atsuko Nishida", "sv01-004": "PLANETA Mochizuki" };
const illus = id => ILLUS[id] || "Kagemaru Himeno";
const PRICES = {};
for(const s of Object.values(SETS)) for(const [n, , p] of s.cards) PRICES[`${s.id}-${n}`] = p;

function setJSON(id){
  const s = SETS[id];
  return { id: s.id, name: s.name, releaseDate: s.releaseDate, serie: s.serie, logo: null,
    cardCount: { total: s.cards.length, official: s.cards.length },
    cards: s.cards.map(([n, name]) => ({ id: `${s.id}-${n}`, localId: n, name, image: IMG(s.id, n) })) };
}
function cardJSON(id){
  const setId = id.slice(0, id.lastIndexOf("-")), n = id.slice(id.lastIndexOf("-") + 1);
  const s = SETS[setId]; if(!s) return null;
  const c = s.cards.find(x => x[0] === n); if(!c) return null;
  return { id, localId: n, name: c[1], rarity: "Commune", category: "Pokémon", dexId: [DEX[c[1]]], illustrator: illus(id), image: IMG(setId, n), set: { id: setId, name: s.name },
    pricing: { cardmarket: { updated: "2026-12-01", idProduct: 1, avg30: PRICES[id], avg: PRICES[id], trend: PRICES[id], low: PRICES[id] / 2 } } };
}
// Réponse à une requête https://api.tcgdex.net/v2/<lang>/...
function tcgdex(url){
  const path = new URL(url).pathname.replace(/^\/v2\/(fr|en)/, "");
  if(path === "/series") return [{ id: "sv", name: "Écarlate et Violet" }];
  if(path === "/series/sv") return { id: "sv", name: "Écarlate et Violet", sets: Object.values(SETS).map(s => ({ id: s.id, name: s.name, logo: null, cardCount: { total: s.cards.length, official: s.cards.length } })) };
  let m = /^\/sets\/([^/]+)$/.exec(path);
  if(m && SETS[decodeURIComponent(m[1])]) return setJSON(decodeURIComponent(m[1]));
  m = /^\/cards\/([^/]+)$/.exec(path);
  if(m) return cardJSON(decodeURIComponent(m[1]));
  if(path === "/illustrators") return [...new Set(Object.keys(PRICES).map(illus))];
  if(path === "/cards" && [...new URL(url).searchParams.keys()].every(k => ["name", "dexId", "illustrator", "localId"].includes(k))){
    // Filtres de recherche : « eq:valeur » = égalité stricte, sinon « contient » sans casse
    const q = new URL(url).searchParams, all = Object.values(SETS).flatMap(s => setJSON(s.id).cards);
    const test = (v, want) => want.startsWith("eq:") ? String(v) === want.slice(3) : String(v).toLowerCase().includes(want.toLowerCase());
    return all.filter(c => [...q].every(([k, want]) =>
      k === "name" ? test(c.name, want) : k === "localId" ? test(c.localId, want) : k === "dexId" ? test(DEX[c.name], want) : test(illus(c.id), want)));
  }
  return null;
}
module.exports = { tcgdex, PRICES, SETS };
