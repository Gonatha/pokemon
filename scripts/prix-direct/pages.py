#!/usr/bin/env python3
"""Fabrique les images d'essai de mesure.js (voir ce fichier). Usage : pages.py <dossier> [graine]"""
import json, os, random, sys, urllib.parse
import cv2
import numpy as np
from build import CACHE
out = sys.argv[1]; seed = int(sys.argv[2]) if len(sys.argv) > 2 else 7
os.makedirs(out, exist_ok=True); rnd = random.Random(seed); rng = np.random.default_rng(seed)
names = sorted(os.listdir(CACHE)); W, H = 1080, 1440; pages = []
def card(n): return cv2.imdecode(np.fromfile(os.path.join(CACHE, n), np.uint8), cv2.IMREAD_COLOR)
def scene(kind, k):
    # fond : dégradé + objets quelconques (rectangles de toutes tailles, comme des livres ou des boîtes)
    im = np.full((H, W, 3), rng.uniform(20, 200, 3), np.float32) * np.linspace(.7, 1.2, H)[:, None, None]
    for _ in range(25):
        c = tuple(rng.uniform(0, 255, 3)); box = cv2.boxPoints(((rnd.uniform(0, W), rnd.uniform(0, H)), (rnd.uniform(40, 500), rnd.uniform(40, 500)), rnd.uniform(0, 90))).astype(int)
        cv2.fillPoly(im, [box], c)
    cards = []
    if kind != "sans-carte":
        cols, rows, cw = {"page": (3, 3, 300), "gros-reflets": (3, 3, 300), "une-carte": (1, 1, 620)}[kind]; ch = int(cw * 88 / 63); g = int(cw * .07)
        pw, ph = cols * (cw + g) + g, rows * (ch + g) + g; pg = np.full((ph, pw, 3), 28, np.float32)
        for r in range(rows):
            for c in range(cols):
                n = rnd.choice(names); x, y = g + c * (cw + g), g + r * (ch + g)
                pg[y:y + ch, x:x + cw] = cv2.resize(card(n), (cw, ch), interpolation=cv2.INTER_AREA)
                cards.append((n, [[x, y], [x + cw, y], [x + cw, y + ch], [x, y + ch]]))
        for _ in range({"page": 3, "gros-reflets": 9, "une-carte": 1}[kind]):   # reflets de pochette
            m = np.zeros((ph, pw), np.float32); p = np.array([rnd.uniform(0, pw), rnd.uniform(0, ph)]); a = rnd.uniform(0, 3.14); d = np.array([np.cos(a), np.sin(a)]) * rnd.uniform(100, 500)
            cv2.line(m, tuple((p - d).astype(int).tolist()), tuple((p + d).astype(int).tolist()), 1, rnd.randint(20, 90)); pg += (cv2.GaussianBlur(m, (0, 0), 18) * rnd.uniform(60, 200))[..., None]
        pg += rnd.uniform(0, 30)
        s = rnd.uniform(.8, 1.0) * min(W / pw, H / ph); a = np.radians(rnd.uniform(-14, 14)); src = np.float32([[0, 0], [pw, 0], [pw, ph], [0, ph]]); q = (src - [pw / 2, ph / 2]) * s
        q = q @ np.array([[np.cos(a), np.sin(a)], [-np.sin(a), np.cos(a)]]) * (1 + rng.uniform(-.07, .07, (4, 1))) + [W / 2 + rnd.uniform(-40, 40), H / 2 + rnd.uniform(-40, 40)]
        M = cv2.getPerspectiveTransform(src, np.float32(q)); w = cv2.warpPerspective(pg, M, (W, H), flags=cv2.INTER_AREA); m = cv2.warpPerspective(np.ones((ph, pw), np.float32), M, (W, H))[..., None]
        im = im * (1 - m) + w * m
        cards = [{"id": urllib.parse.unquote(n), "q": cv2.perspectiveTransform(np.float32([z]), M)[0].tolist()} for n, z in cards]
    im = im * rng.normal(1, .06, 3) * rnd.uniform(.6, 1.1)
    im = cv2.GaussianBlur(im, (0, 0), rnd.uniform(.8, 3)) + rng.normal(0, 6, im.shape)      # flou de bougé et bruit
    w, h = 480, 640; im = cv2.resize(np.clip(im, 0, 255).astype(np.uint8), (w, h), interpolation=cv2.INTER_AREA)
    f = f"{kind}-{k}.rgba"; cv2.cvtColor(im, cv2.COLOR_BGR2RGBA).tofile(os.path.join(out, f))
    pages.append({"file": f, "kind": kind, "w": w, "h": h, "cards": [{"id": c["id"], "q": [[x * w / W, y * h / H] for x, y in c["q"]]} for c in cards]})
for kind, n in (("page", 20), ("gros-reflets", 12), ("une-carte", 40), ("sans-carte", 40)):
    for k in range(n): scene(kind, k)
json.dump(pages, open(os.path.join(out, "pages.json"), "w"))
