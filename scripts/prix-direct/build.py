#!/usr/bin/env python3
"""Génère data/card-prints.bin : l'empreinte visuelle de toutes les cartes, pour « Prix en direct ».

Outil hors-ligne (jamais utilisé par le site). À relancer quand de nouvelles extensions sortent :
    pip install numpy opencv-python-headless
    python3 scripts/prix-direct/build.py
Les images déjà téléchargées sont gardées dans scripts/.cache/prints : une relance ne prend que les nouvelles.

Principe : chaque carte est réduite à 24 × 33 pixels, puis à 64 nombres. Les 64 directions sont choisies
(analyse discriminante) pour bouger le moins possible quand la même carte est floue, mal cadrée, sous un
reflet ou un éclairage coloré, et le plus possible d'une carte à l'autre. js/vision.js refait le même calcul
sur l'image de la caméra. L'empreinte ne permet pas de reconstituer l'image.
"""
import hashlib, json, os, re, struct, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CACHE = os.path.join(ROOT, "scripts", ".cache", "prints")
OUT = os.path.join(ROOT, "data", "card-prints.bin")
W, H, D = 24, 33, 64       # doivent rester ceux lus par js/vision.js (écrits dans l'en-tête)
RW, RH = 72, 100           # taille de travail pour les images dégradées
cv2.setNumThreads(1)

def get(url):
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=30) as r: return r.read()
        except Exception:
            if k == 2: return None
            time.sleep(1 + k)

def sources():
    """{id de carte: adresses possibles}, sans le jeu mobile « Pocket » (cartes qui n'existent pas en papier)."""
    urls, pocket = {}, set()
    series = json.loads(get("https://api.tcgdex.net/v2/en/series/tcgp"))
    pocket = {s["id"] for s in series["sets"]}
    for lang in ("en", "fr"):
        for c in json.loads(get(f"https://api.tcgdex.net/v2/{lang}/cards")):
            if c["id"].rsplit("-", 1)[0] in pocket: continue
            urls.setdefault(c["id"], [])
            if c.get("image"): urls[c["id"]].append(c["image"] + "/low.webp")
    fb = json.load(open(os.path.join(ROOT, "data", "image-fallbacks.json")))
    for i, l in urls.items():
        p, s = fb["p"].get(i), fb["s"].get(i)
        if p: l.insert(0, p[0] if isinstance(p, list) else f"https://images.pokemontcg.io/{p}.png")
        if s: l.insert(0, f"https://images.scrydex.com/pokemon/{s}/small")
    return {i: l for i, l in urls.items() if l and "," not in i}

def fetch(item):
    i, urls = item
    p = os.path.join(CACHE, urllib.parse.quote(i, safe=""))
    if os.path.exists(p): return p
    for u in urls:
        b = get(u)
        if b and cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR) is not None:
            with open(p, "wb") as f: f.write(b)
            return p
    return None

def load(p):
    im = cv2.imdecode(np.fromfile(p, np.uint8), cv2.IMREAD_COLOR)
    return cv2.resize(im, (RW, RH), interpolation=cv2.INTER_AREA)[:, :, ::-1]

def desc(im):
    x = im.astype(np.float32).reshape(-1, 3)
    x = x - x.mean(0)
    return (x / (np.sqrt((x ** 2).mean()) + 6)).ravel()

def clean(im): return desc(cv2.resize(np.ascontiguousarray(im), (W, H), interpolation=cv2.INTER_AREA))

def photo(im, rng):
    """La même carte, comme filmée : cadrage approximatif, flou, éclairage, reflet, voile de pochette."""
    im = np.ascontiguousarray(im).astype(np.float32); P = 60
    bg = np.full((RH + 2 * P, RW + 2 * P, 3), rng.uniform(0, 255, 3) if rng.random() < .5 else rng.uniform(10, 60), np.float32)
    bg[P:-P, P:-P] = im
    size, s = np.array([RW, RH]), .022
    q = np.float32([[0, 0], [RW, 0], [RW, RH], [0, RH]]) + P; c = q.mean(0)
    q2 = (q - c) * (1 + rng.normal(0, .025)) + c + rng.normal(0, 1, (4, 2)) * size * s + rng.normal(0, 1, 2) * size * s
    o = cv2.warpPerspective(bg, cv2.getPerspectiveTransform(np.float32(q2), np.float32([[0, 0], [RW, 0], [RW, RH], [0, RH]])), (RW, RH))
    o = cv2.GaussianBlur(o, (0, 0), rng.uniform(.3, 2.6))
    o = 255 * np.clip(o / 255, 0, 1) ** rng.uniform(.65, 1.5) * rng.uniform(.5, 1.15) * rng.normal(1, .09, 3)
    yy, xx = np.mgrid[0:RH, 0:RW]; a = rng.uniform(0, 6.28)
    o *= (1 + rng.uniform(0, .5) * ((xx / RW - .5) * np.cos(a) + (yy / RH - .5) * np.sin(a)))[..., None]
    if rng.random() < .6:
        cx, cy, t = rng.uniform(0, RW), rng.uniform(0, RH), rng.uniform(0, 3.14)
        u = (xx - cx) * np.cos(t) + (yy - cy) * np.sin(t); v = -(xx - cx) * np.sin(t) + (yy - cy) * np.cos(t)
        o += (rng.uniform(40, 190) * np.exp(-(u / rng.uniform(4, 14)) ** 2 - (v / rng.uniform(15, 70)) ** 2))[..., None]
    o += rng.uniform(0, 45) + rng.normal(0, 5, o.shape)
    return clean(np.clip(o, 0, 255).astype(np.float32))

def job(a):
    paths, seed = a; rng = np.random.default_rng(seed); C, A, T, M = [], [], [], []
    for p in paths:
        im = load(p); C.append(clean(im)); A += [photo(im, rng), photo(im, rng)]; T.append(photo(im, rng))
    return np.float32(C), np.float32(A), np.float32(T)

def main():
    os.makedirs(CACHE, exist_ok=True)
    src = sorted(sources().items())
    with ThreadPoolExecutor(16) as ex: paths = list(ex.map(fetch, src))
    ids = [i for (i, _), p in zip(src, paths) if p]; paths = [p for p in paths if p]
    print(f"{len(ids)} cartes avec image, {len(src) - len(ids)} images introuvables")
    with Pool() as P: R = P.map(job, [(paths[k:k + 300], k) for k in range(0, len(paths), 300)], chunksize=1)
    C, A, T = (np.concatenate([r[k] for r in R]) for k in range(3)); n = len(C)
    m = C.mean(0); E = A - np.repeat(C, 2, 0)
    Sw = E.T @ E / len(E); Sw += np.eye(len(Sw)) * np.trace(Sw) / len(Sw) * .05
    ev, U = np.linalg.eigh(Sw); Wh = U / np.sqrt(ev)
    e2, V = np.linalg.eigh(Wh.T @ ((C - m).T @ (C - m) / n) @ Wh); e2, V = e2[::-1][:D], V[:, ::-1][:, :D]
    Pj = Wh @ V * np.sqrt(e2 / (1 + e2))
    scale = np.abs(Pj).max(0) / 127; Pq = np.round(Pj / scale).astype(np.int8); bias = m @ (Pq * scale)
    f = lambda X: (lambda Y: Y / np.linalg.norm(Y, axis=1, keepdims=True))(X @ (Pq * scale) - bias)
    X = f(C); Xq = np.round(X * 127 / np.abs(X).max()).astype(np.int8)
    N = Xq / np.linalg.norm(Xq.astype(np.float32), axis=1, keepdims=True)
    S = f(T[::7]) @ N.T; gt = np.arange(0, n, 7); own = S[np.arange(len(gt)), gt]
    print(f"contrôle sur {len(gt)} photos simulées jamais apprises : bonne carte en tête {np.mean(S.argmax(1) == gt):.1%},"
          f" ou à égalité avec une réédition {np.mean(own >= S.max(1) - .03):.1%}")
    sets = {}
    order = sorted(range(n), key=lambda k: ids[k].rsplit("-", 1)[0])
    for k in order: s, l = ids[k].rsplit("-", 1); sets.setdefault(s, []).append(l)
    head = json.dumps({"v": 1, "generated": time.strftime("%Y-%m-%d"), "w": W, "h": H, "d": D, "n": n,
                       "sets": {s: ",".join(l) for s, l in sets.items()}}, separators=(",", ":"), ensure_ascii=False).encode()
    head += b" " * (-len(head) % 4)
    with open(OUT, "wb") as o:
        o.write(struct.pack("<I", len(head)) + head + scale.astype("<f4").tobytes() + bias.astype("<f4").tobytes() + Pq.tobytes() + Xq[order].tobytes())
    # Le cache hors ligne de l'app change de nom avec le contenu (sw.js)
    sw = os.path.join(ROOT, "sw.js"); s = open(sw, encoding="utf-8").read(); k = hashlib.sha256(open(OUT, "rb").read()).hexdigest()[:8]
    open(sw, "w", encoding="utf-8").write(re.sub(r'const PRINTS = "prints-[^"]*"', f'const PRINTS = "prints-{k}"', s))
    print(f"{OUT} : {os.path.getsize(OUT) / 1e6:.2f} Mo")

if __name__ == "__main__": main()
