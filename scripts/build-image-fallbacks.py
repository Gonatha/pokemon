#!/usr/bin/env python3
"""Génère data/image-fallbacks.json : des images de secours pour les cartes
que TCGdex référence sans aucune image (ni en français, ni en anglais).

Sources, par ordre de priorité :
  1. Pokémon TCG API (images.pokemontcg.io) : l'image EXACTE de la carte.
     Retenue seulement si le numéro ET le nom concordent (ou, à défaut, si le nom
     est unique des deux côtés dans l'extension).
  2. TCGdex : le visuel d'une impression équivalente de la même carte (reprint,
     kit du dresseur...). Retenue seulement si nom, illustrateur, catégorie,
     PV, attaques et talents (Pokémon) ou texte d'effet (Dresseur/Énergie)
     sont identiques.
Mieux vaut le placeholder de l'app qu'une mauvaise image : en cas de doute,
la carte n'est pas incluse.

Usage :
  python3 scripts/build-image-fallbacks.py [--cache DOSSIER] [--out data/image-fallbacks.json]

Le cache disque rend les relances quasi instantanées. À relancer quand de
nouvelles extensions sortent (TCGdex met parfois des semaines à publier les images).
"""
import argparse, concurrent.futures as cf, datetime, hashlib, json, os, re, sys, time, unicodedata
import urllib.parse, urllib.request

TCGDEX = "https://api.tcgdex.net/v2"
PTCG = "https://api.pokemontcg.io/v2"
PTCG_IMG = "https://images.pokemontcg.io/"
SCRYDEX_IMG = "https://images.scrydex.com/pokemon/"   # hébergement des images des extensions récentes
TCGDEX_IMG = re.compile(r"^https://assets\.tcgdex\.net/[a-z-]+/(.+)$")

# Correspondances d'extensions TCGdex -> Pokémon TCG API quand les identifiants diffèrent.
# (Les identiques et les noms anglais identiques sont détectés automatiquement.)
SET_MAP = {
    "30th-c": "me55c", "30th": "me55",
    "cel25cc": "cel25c", "cel25": "cel25",
    "swsh4.5sv": "swsh45sv", "swsh12.5gg": "swsh12pt5gg", "swsh12.5": "swsh12pt5",
    "sm3.5": "sm35", "sm7.5": "sm75",
    "exu": "ex10",
    "2011bw": "mcd11", "2012bw": "mcd12", "2014xy": "mcd14", "2015xy": "mcd15", "2016xy": "mcd16",
    "2017sm": "mcd17", "2018sm": "mcd18", "2019sm": "mcd19", "2021swsh": "mcd21", "2022swsh": "mcd22",
    "tk-ex-latia": "tk1a", "tk-ex-latio": "tk1b", "tk-ex-p": "tk2a", "tk-ex-m": "tk2b",
}

UA = {"User-Agent": "cardfolio-image-fallbacks/1.0"}


class Http:
    def __init__(self, cache_dir):
        self.cache_dir = cache_dir
        os.makedirs(cache_dir, exist_ok=True)

    def get(self, url, tries=10, pause=0.0):
        key = hashlib.sha1(url.encode()).hexdigest()
        path = os.path.join(self.cache_dir, key + ".json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        delay = 1
        for attempt in range(tries):
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=60) as r:
                    data = json.load(r)
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(data, f)
                if pause:
                    time.sleep(pause)
                return data
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    with open(path, "w", encoding="utf-8") as f:
                        json.dump(None, f)
                    return None
                err = e
            except Exception as e:  # réseau, JSON tronqué...
                err = e
            time.sleep(delay)
            delay = min(delay * 2, 8)   # l'API Pokémon TCG renvoie souvent des 500/502 passagers
        print(f"  ! échec {url}: {err}", file=sys.stderr)
        return None

    def head_ok(self, url, tries=5):
        """L'image existe-t-elle ? Mis en cache. En cas de doute (erreurs réseau), on répond oui :
        une image n'est déclarée cassée que sur un 404/403/410 explicite."""
        path = os.path.join(self.cache_dir, hashlib.sha1(("HEAD " + url).encode()).hexdigest() + ".json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        delay = 1
        for _ in range(tries):
            try:
                req = urllib.request.Request(url, headers=UA, method="HEAD")
                with urllib.request.urlopen(req, timeout=30) as r:
                    ok = 200 <= r.status < 300
                break
            except urllib.error.HTTPError as e:
                if e.code in (403, 404, 410):
                    ok = False
                    break
            except Exception:
                pass
            time.sleep(delay)
            delay = min(delay * 2, 8)
        else:
            return True
        with open(path, "w", encoding="utf-8") as f:
            json.dump(ok, f)
        return ok

    def get_bytes(self, url, tries=6):
        delay = 1
        for _ in range(tries):
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
            except Exception:
                pass
            time.sleep(delay)
            delay = min(delay * 2, 8)
        return None


def norm_name(s):
    s = (s or "").replace("♀", " f").replace("♂", " m")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]", "", s.lower())


def norm_num(s):
    s = re.sub(r"\s", "", str(s or "")).upper()
    return re.sub(r"(?<!\d)0+(\d)", r"\1", s)


def norm_text(s):
    return norm_name(s)[:400]


def tcgdex_catalogue(http):
    """Toutes les cartes connues de TCGdex, avec indication de présence d'image."""
    set_ids = {}
    for lang in ("fr", "en"):
        for serie in http.get(f"{TCGDEX}/{lang}/series") or []:
            detail = http.get(f"{TCGDEX}/{lang}/series/{serie['id']}") or {}
            for st in detail.get("sets", []):
                set_ids.setdefault(st["id"], st.get("name"))
    print(f"TCGdex : {len(set_ids)} extensions")

    def load(sid):
        return sid, http.get(f"{TCGDEX}/fr/sets/{sid}"), http.get(f"{TCGDEX}/en/sets/{sid}")

    cards, sets = {}, {}
    with cf.ThreadPoolExecutor(8) as ex:
        for sid, fr, en in ex.map(load, sorted(set_ids)):
            sets[sid] = {"release": (en or fr or {}).get("releaseDate") or "9999",
                         "en_name": (en or {}).get("name"), "fr_name": (fr or {}).get("name")}
            for lang, data in (("fr", fr), ("en", en)):
                for c in (data or {}).get("cards", []):
                    e = cards.setdefault(c["id"], {"id": c["id"], "set": sid, "localId": c.get("localId"),
                                                   "img": False, "en_name": None, "fr_name": None})
                    e[f"{lang}_name"] = c.get("name")
                    if c.get("image"):
                        e["img"] = True
                        e[f"img_{lang}"] = c["image"]

    # Une image déclarée n'existe pas toujours (ex. les Mew « RGB » du 30ᵉ Anniversaire) :
    # on vérifie le fichier, en français puis en anglais, comme le fait l'app.
    declared = [c for c in cards.values() if c["img"]]
    print(f"Vérification de {len(declared)} images déclarées…")

    def check(c):
        for lang in ("fr", "en"):
            if c.get(f"img_{lang}") and http.head_ok(c[f"img_{lang}"] + "/low.webp"):
                return c["id"], True
        return c["id"], False

    broken = 0
    with cf.ThreadPoolExecutor(16) as ex:
        for cid, ok in ex.map(check, declared):
            if not ok:
                cards[cid]["img"] = False
                cards[cid]["broken"] = True
                broken += 1
    print(f"  images déclarées mais introuvables : {broken}")
    return cards, sets


def num_key(s):
    m = re.search(r"\d+", str(s or ""))
    return (int(m.group()) if m else 10**9, str(s))


def match_cards(cs, pcards):
    """Associe les cartes TCGdex aux cartes Pokémon TCG API d'une même extension, par passes
    de plus en plus souples mais toujours sans ambiguïté :
      1. même numéro et même nom ;
      2. même nom, unique des deux côtés (les reprints gardent souvent le numéro d'origine) ;
      3. même nom présent le même nombre de fois (2 ou 3, ex. les deux moitiés d'une carte
         LÉGENDE) : appariement dans l'ordre des numéros ;
      4. carte restante dont le nom ne diffère que du suffixe « LV.X », que TCGdex omet parfois
         (ex. « Palkia » / « Palkia LV.X »), sans aucune autre candidate."""
    out, used = {}, set()

    def left():
        return ([c for c in cs if c["id"] not in out], [p for p in pcards if p["id"] not in used])

    def take(c, p):
        out[c["id"]] = p
        used.add(p["id"])

    by_num_name = {}
    for p in pcards:
        by_num_name.setdefault((norm_num(p["number"]), norm_name(p["name"])), []).append(p)
    for c in cs:
        hits = by_num_name.get((norm_num(c["localId"]), norm_name(c["en_name"])), [])
        if len(hits) == 1 and hits[0]["id"] not in used:
            take(c, hits[0])

    def groups(items, name):
        g = {}
        for x in items:
            g.setdefault(norm_name(name(x)), []).append(x)
        return g

    tc, pc = left()
    tg, pg = groups(tc, lambda c: c["en_name"]), groups(pc, lambda p: p["name"])
    for nn, ts in tg.items():
        ps = pg.get(nn, [])
        if len(ts) == len(ps) and 1 <= len(ts) <= 3:
            for c, p in zip(sorted(ts, key=lambda c: num_key(c["localId"])),
                            sorted(ps, key=lambda p: num_key(p["number"]))):
                take(c, p)

    tc, pc = left()
    for c in tc:
        nn = norm_name(c["en_name"])
        cands = [p for p in pc if p["id"] not in used and norm_name(p["name"]) == nn + "lvx"]
        rivals = [t for t in tc if t["id"] not in out and norm_name(t["en_name"]) == nn]
        if nn and len(cands) == 1 and len(rivals) == 1:
            take(c, cands[0])
    return out


def ptcg_fallbacks(http, missing, sets):
    """Image exacte via Pokémon TCG API, vérifiée par numéro et nom.
    Renvoie (p, s) : p = images.pokemontcg.io (chemin court, ou [petite, grande] en URL complètes),
                     s = images.scrydex.com (identifiant de carte)."""
    out, out_s = {}, {}
    psets = []
    page = 1
    while True:
        d = http.get(f"{PTCG}/sets?pageSize=250&page={page}", pause=1.0) or {}
        psets += d.get("data", [])
        if len(d.get("data", [])) < 250:
            break
        page += 1
    by_id = {s["id"]: s for s in psets}
    by_name = {norm_name(s["name"]): s["id"] for s in psets}
    print(f"Pokémon TCG API : {len(psets)} extensions")

    by_set = {}
    for c in missing:
        by_set.setdefault(c["set"], []).append(c)

    for sid, cs in sorted(by_set.items()):
        pid = SET_MAP.get(sid)
        if not pid and sid in by_id:
            pid = sid
        if not pid and sets[sid]["en_name"]:
            pid = by_name.get(norm_name(sets[sid]["en_name"]))
        if not pid or pid not in by_id:
            continue
        pcards, page = [], 1
        while True:
            q = urllib.parse.quote(f"set.id:{pid}")
            d = http.get(f"{PTCG}/cards?q={q}&pageSize=250&page={page}&select=id,name,number,images", pause=1.0) or {}
            pcards += d.get("data", [])
            if len(d.get("data", [])) < 250:
                break
            page += 1
        matched = match_cards([c for c in cs if c["en_name"]], pcards)  # sans nom anglais : invérifiable
        found = 0
        for c in cs:
            p = matched.get(c["id"])
            small = (p or {}).get("images", {}).get("small", "")
            large = (p or {}).get("images", {}).get("large", "") or small
            if small.startswith(PTCG_IMG) and small.endswith(".png") and large == small[:-4] + "_hires.png":
                out[c["id"]] = small[len(PTCG_IMG):-4]
            elif small.startswith(SCRYDEX_IMG) and small.endswith("/small") and large == small[:-6] + "/large":
                out_s[c["id"]] = small[len(SCRYDEX_IMG):-6]
            elif small.startswith("https://") and large.startswith("https://"):
                out[c["id"]] = [small, large]
            else:
                continue
            found += 1
        print(f"  {sid:<14} -> {pid:<12} {found}/{len(cs)}")
    return out, out_s


def core_name(name):
    """Nom « principal » d'une carte, pour la lecture OCR : sans les préfixes et suffixes stylisés
    (« Mega Latias ex » -> « latias »)."""
    n = norm_name(name)
    n = re.sub(r"^(mega|dark|light|shining|radiant)", "", n)
    return re.sub(r"(ex|gx|vmax|vstar|v|break|lvx)$", "", n) or n


def scrydex_ocr_fallbacks(http, rest, cards, cache_dir):
    """Image exacte chez Scrydex pour les extensions absentes de l'API Pokémon TCG (ex. promos MEP).
    Scrydex n'expose pas de métadonnées sans clé : on LIT le nom imprimé sur la carte (OCR) et on ne
    retient l'image que si ce nom correspond à la carte attendue, et mieux qu'à toute autre carte de
    l'extension. Dépendances optionnelles : tesseract, Pillow, rapidfuzz (étape sautée sinon)."""
    import shutil, subprocess, tempfile
    try:
        from PIL import Image, ImageOps
        from rapidfuzz import fuzz
        if not shutil.which("tesseract"):
            raise ImportError("tesseract")
    except ImportError as e:
        print(f"Étape OCR Scrydex sautée (dépendance absente : {e}) — voir le README.")
        return {}
    import io

    def h(b):
        return hashlib.sha1(b).hexdigest() if b else None

    placeholder = h(http.get_bytes(SCRYDEX_IMG + "zzz-000000/large"))   # image générique des cartes inconnues
    whitelist = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz' -."
    tmp = tempfile.mkdtemp()

    def scry_id(prefix, local_id):
        return f"{prefix}-{int(local_id)}" if str(local_id).isdigit() else f"{prefix}-{local_id}"

    def ocr(sid):
        """Textes lus dans le bandeau du nom ; None si Scrydex ne connaît pas la carte. Mis en cache."""
        path = os.path.join(cache_dir, hashlib.sha1(("OCR " + sid).encode()).hexdigest() + ".json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                return json.load(f)
        b = http.get_bytes(f"{SCRYDEX_IMG}{sid}/large")
        if b is None:
            return None  # erreur réseau : pas de mise en cache
        texts = None
        if h(b) != placeholder:
            im = Image.open(io.BytesIO(b)).convert("L")
            w, hh = im.size
            band = im.crop((int(w * .03), int(hh * .02), int(w * .80), int(hh * .09)))
            band = band.resize((band.width * 3, band.height * 3), Image.LANCZOS)
            texts = []
            variants = (ImageOps.autocontrast(band), ImageOps.invert(ImageOps.autocontrast(band)),
                        band.point(lambda p: 255 if p > 150 else 0), band.point(lambda p: 0 if p > 110 else 255))
            for k, img in enumerate(variants):
                p = os.path.join(tmp, f"{sid}-{k}.png")
                img.save(p)
                # OMP_THREAD_LIMIT=1 : sans ça, les lectures parallèles se gênent (30 s au lieu de 0,1 s)
                texts.append(subprocess.run(["tesseract", p, "-", "--psm", "7", "-c",
                                             f"tessedit_char_whitelist={whitelist}"],
                                            capture_output=True, text=True,
                                            env={**os.environ, "OMP_THREAD_LIMIT": "1"}).stdout.strip())
                os.remove(p)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(texts, f)
        return texts

    def score(target, texts):
        if len(target) < 3:
            return 0
        return max((fuzz.partial_ratio(target, norm_name(t)) / 100 for t in texts if t), default=0)

    by_set = {}
    for c in rest:
        if c["en_name"]:  # cartes imprimées en anglais chez Scrydex : nom anglais nécessaire
            by_set.setdefault(c["set"], []).append(c)
    out = {}
    for sid, cs in sorted(by_set.items()):
        names = {core_name(c["en_name"]) for c in cards.values() if c["set"] == sid and c["en_name"]}
        prefix = None
        for cand in dict.fromkeys(filter(None, (SET_MAP.get(sid), sid.lower()))):
            if any(ocr(scry_id(cand, c["localId"])) for c in cs[:3]):
                prefix = cand
                break
        if not prefix:
            continue

        def verify(c):
            """Verdict : « ok » (on lit bien ce nom), « contra » (on lit nettement le nom d'une autre
            carte de l'extension), « unknown » (illisible), ou None (carte inconnue de Scrydex)."""
            sid_card = scry_id(prefix, c["localId"])
            texts = ocr(sid_card)
            if not texts:
                return c["id"], sid_card, None
            exp = core_name(c["en_name"])
            s = score(exp, texts)
            # Rivaux significatifs : assez longs, et sans inclusion mutuelle (« mew »/« mewtwo »)
            comp = [n for n in names if n != exp and len(n) >= 5 and n not in exp and exp not in n]
            rival = max((score(n, texts) for n in comp), default=0)
            if s >= .8 and s > rival:
                return c["id"], sid_card, "ok"
            if rival >= .9 and rival > s + .1:
                return c["id"], sid_card, "contra"
            return c["id"], sid_card, "unknown"

        with cf.ThreadPoolExecutor(6) as ex:
            res = [r for r in ex.map(verify, cs) if r[2]]
        n_ok = sum(r[2] == "ok" for r in res)
        n_contra = sum(r[2] == "contra" for r in res)
        # Numérotation validée si au moins 10 cartes confirmées et ≥ 95 % sans contradiction :
        # on accepte alors aussi les cartes illisibles. Une carte contredite n'est jamais retenue.
        trusted = n_ok >= 10 and n_ok / max(1, n_ok + n_contra) >= .95
        found = 0
        for cid, sid_card, verdict in res:
            if verdict == "ok" or (verdict == "unknown" and trusted):
                out[cid] = sid_card
                found += 1
        n_unknown = len(res) - n_ok - n_contra
        print(f"  {sid:<14} -> scrydex {prefix:<10} {found}/{len(cs)} "
              f"(OCR : {n_ok} confirmées, {n_unknown} illisibles, {n_contra} contredites"
              f"{', numérotation validée' if trusted else ''})")
    return out


def signature(d):
    cat = norm_name(d.get("category"))
    if not d.get("illustrator"):
        return None
    if d.get("hp") or d.get("attacks"):
        return ("pokemon", cat, d.get("hp"),
                tuple(sorted(norm_name(a.get("name")) for a in d.get("attacks") or [])),
                tuple(sorted(norm_name(a.get("name")) for a in d.get("abilities") or [])))
    effect = norm_text(d.get("effect") or d.get("description"))
    return ("other", cat, effect) if effect else None


def equivalent_fallbacks(http, missing, sets):
    """Visuel d'une impression équivalente chez TCGdex (reprints, kits...)."""
    out = {}

    def find(c):
        lang = "en" if c["en_name"] else "fr"
        d = http.get(f"{TCGDEX}/{lang}/cards/{urllib.parse.quote(c['id'])}")
        if not d:
            return c["id"], None
        sig = signature(d)
        if not sig:
            return c["id"], None
        q = (f"name=eq:{urllib.parse.quote(d['name'])}"
             f"&illustrator=eq:{urllib.parse.quote(d['illustrator'])}")
        best = None
        for b in http.get(f"{TCGDEX}/{lang}/cards?{q}") or []:
            if b["id"] == c["id"] or not b.get("image"):
                continue
            m = TCGDEX_IMG.match(b["image"])
            if not m or not http.head_ok(b["image"] + "/low.webp"):
                continue
            bd = http.get(f"{TCGDEX}/{lang}/cards/{urllib.parse.quote(b['id'])}")
            if not bd or signature(bd) != sig:
                continue
            bset = (bd.get("set") or {}).get("id") or b["id"].rsplit("-", 1)[0]
            rank = (sets.get(bset, {}).get("release", "9999"), b["id"])
            if best is None or rank < best[0]:
                best = (rank, m.group(1))
        return c["id"], best[1] if best else None

    with cf.ThreadPoolExecutor(8) as ex:
        for cid, path in ex.map(find, missing):
            if path:
                out[cid] = path
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=os.path.join(os.path.dirname(__file__), ".cache"))
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "data", "image-fallbacks.json"))
    args = ap.parse_args()
    http = Http(args.cache)

    cards, sets = tcgdex_catalogue(http)
    missing = [c for c in cards.values() if not c["img"]]
    print(f"Cartes : {len(cards)} | sans image chez TCGdex : {len(missing)}")

    p, s = ptcg_fallbacks(http, missing, sets)
    rest = [c for c in missing if c["id"] not in p and c["id"] not in s]
    print(f"Pokémon TCG API : {len(p) + len(s)} images exactes | reste {len(rest)}")

    o = scrydex_ocr_fallbacks(http, rest, cards, args.cache)
    s.update(o)
    rest = [c for c in rest if c["id"] not in o]
    print(f"Scrydex vérifié par OCR : {len(o)} images exactes | reste {len(rest)}")

    t = equivalent_fallbacks(http, rest, sets)
    still = len(rest) - len(t)
    print(f"Impressions équivalentes TCGdex : {len(t)} | toujours sans image : {still}")

    data = {
        "v": 1,
        "generated": datetime.date.today().isoformat(),
        "doc": "p: Pokémon TCG API (https://images.pokemontcg.io/<valeur>.png, _hires.png en HD, "
               "ou [petite, grande] en URL complètes) ; s: Pokémon TCG API via Scrydex "
               "(https://images.scrydex.com/pokemon/<valeur>/small et /large) ; "
               "t: TCGdex impression équivalente (https://assets.tcgdex.net/<langue>/<valeur>)",
        "p": dict(sorted(p.items())),
        "s": dict(sorted(s.items())),
        "t": dict(sorted(t.items())),
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"Écrit : {args.out} ({os.path.getsize(args.out) // 1024} Ko)")


if __name__ == "__main__":
    main()
