// Banc d'essai du scan de page : télécharge un échantillon de vraies cartes (fr) depuis TCGdex.
// node fetch.js <dossier> <nom-du-jeu> <graine> <ext1,ext2,…> [cartes par extension]
// Ex. jeu de réglage : node fetch.js /tmp/banc reglage 7 sv01,sv03,sv03.5,sv04,sv06,sv08,swsh1,swsh4,swsh9,swsh12,sm1,sm7,sm12,xy1,xy7
"use strict";
const fs = require("fs"), path = require("path");
const [DIR, NAME, SEED, LIST, PER] = process.argv.slice(2);
const SETS = LIST.split(",");
fs.mkdirSync(path.join(DIR, "cards"), { recursive: true });
process.chdir(DIR);
(async () => {
  const out = [];
  let seed = +SEED; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for(const s of SETS){
    const r = await fetch(`https://api.tcgdex.net/v2/fr/sets/${s}`); if(!r.ok){ console.log("skip", s); continue; }
    const set = await r.json();
    const cards = set.cards.filter(c => c.image);
    for(let i = 0; i < +(PER || 8) && cards.length; i++){
      const c = cards.splice(Math.floor(rnd() * cards.length), 1)[0];
      const f = `cards/${c.id}.png`;
      if(!fs.existsSync(f)){
        const im = await fetch(c.image + "/high.png"); if(!im.ok) continue;
        fs.writeFileSync(f, Buffer.from(await im.arrayBuffer()));
      }
      out.push({id:c.id, name:c.name, localId:c.localId, set:s, file:f});
    }
    console.log(s, set.cardCount.official, out.length);
  }
  fs.writeFileSync(NAME + ".json", JSON.stringify(out, null, 1));
})();
