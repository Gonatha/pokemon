#!/usr/bin/env python3
"""Génère data/pokemon-names.json : le nom français et anglais de chaque Pokémon,
par numéro du Pokédex national, pour la complétion de la page « Explorer ».

Format : [[n° du Pokédex, "nom français", "nom anglais"], ...], trié par numéro.
Source : les données ouvertes de PokeAPI (pokemon_species_names.csv).

Usage :
  python3 scripts/build-pokemon-names.py [--out data/pokemon-names.json]

À relancer quand une nouvelle génération de Pokémon sort.
"""
import argparse, csv, io, json, urllib.request

URL = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv"
FR, EN = "5", "9"   # identifiants de langue PokeAPI

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/pokemon-names.json")
    args = ap.parse_args()
    raw = urllib.request.urlopen(URL, timeout=60).read().decode("utf-8")
    names = {}
    for row in csv.DictReader(io.StringIO(raw)):
        if row["local_language_id"] in (FR, EN):
            names.setdefault(int(row["pokemon_species_id"]), {})[row["local_language_id"]] = row["name"].strip()
    out = [[n, d.get(FR) or d.get(EN), d.get(EN) or d.get(FR)] for n, d in sorted(names.items()) if d]
    with open(args.out, "w", encoding="utf-8") as f:
        f.write("[\n" + ",\n".join(json.dumps(x, ensure_ascii=False) for x in out) + "\n]\n")
    print(f"{len(out)} Pokémon écrits dans {args.out}")

if __name__ == "__main__":
    main()
