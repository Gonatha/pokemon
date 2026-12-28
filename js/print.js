/* Cardfolio — impression des cartes manquantes d'une extension, à taille réelle.
 *
 *  Idée : imprimer les cartes qui manquent avec un filigrane (« MANQUANTE », ou le texte choisi),
 *  les découper et les glisser dans le classeur à leur place en attendant la vraie carte.
 *
 *  - Logique pure (mise en page en millimètres, traits de coupe, écriture d'un PDF minimal avec
 *    images JPEG) : aucune dépendance, testée sous Node (tests/print.test.js).
 *  - Interface (navigateur seulement) : fenêtre d'options, aperçu du filigrane, préparation des
 *    images sur un <canvas>, téléchargement du PDF ou impression directe depuis l'app.
 *
 * Une carte Pokémon mesure 63 × 88 mm. Le PDF et la page d'impression placent chaque carte à
 * cette taille exacte : il faut imprimer en « Taille réelle » / « 100 % ».
 *
 * Fonctionne dans le navigateur (window.CardfolioPrint) et sous Node (module.exports).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.CardfolioPrint = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const CARD = { w: 63, h: 88 };                 // format standard d'une carte, en mm
  const PAPERS = {
    a4:     { w: 210,   h: 297,   label: "A4" },
    letter: { w: 215.9, h: 279.4, label: "Lettre US" },
  };
  const MIN_MARGIN = 5;                          // zone que la plupart des imprimantes n'atteignent pas
  const MARK_MAX = 30;                           // longueur maximale du filigrane
  const DEFAULT_MARK = "MANQUANTE";

  const mmToPt = mm => Math.round(mm * 72 / 25.4 * 100) / 100;

  // Texte du filigrane : une seule ligne, espaces resserrés, longueur bornée. Vide = pas de filigrane.
  function cleanMark(s) {
    return Array.from(String(s == null ? "" : s).replace(/\s+/g, " ").trim()).slice(0, MARK_MAX).join("").trim();
  }

  /* Mise en page de n cartes sur des feuilles du papier choisi.
   * Les cartes sont collées (une seule coupe entre deux cartes) et la grille est centrée.
   * Renvoie, en mm depuis le coin haut-gauche de la feuille :
   *   {paper:{w,h}, cols, rows, perPage, pages:[{cards:[{i,x,y,w,h}]}], cuts:[[x1,y1,x2,y2]]}
   * cuts : traits de coupe, dans les marges seulement (jamais sur une carte), identiques sur chaque
   * feuille pleine ; la dernière feuille a les siens dans pages[k].cuts. */
  function layout(n, opts) {
    const o = opts || {};
    const paper = PAPERS[o.paper] || PAPERS.a4;
    const cw = CARD.w, ch = CARD.h;
    const cols = Math.max(1, Math.floor((paper.w - 2 * MIN_MARGIN) / cw));
    const rows = Math.max(1, Math.floor((paper.h - 2 * MIN_MARGIN) / ch));
    const perPage = cols * rows;
    const pages = [];
    const count = Math.max(0, Math.floor(n) || 0);
    for (let start = 0; start < count; start += perPage) {
      const k = Math.min(perPage, count - start);
      // Dernière feuille incomplète : la grille garde sa place (les cartes restent alignées d'une
      // feuille à l'autre), seules les lignes utilisées sont remplies.
      const usedRows = Math.ceil(k / cols), usedCols = usedRows > 1 ? cols : k;
      const gx = (paper.w - cols * cw) / 2, gy = (paper.h - rows * ch) / 2;
      const cards = [];
      for (let j = 0; j < k; j++) {
        const c = j % cols, r = Math.floor(j / cols);
        cards.push({ i: start + j, x: round(gx + c * cw), y: round(gy + r * ch), w: cw, h: ch });
      }
      pages.push({ cards, cuts: cutMarks(paper, gx, gy, usedCols, usedRows, cw, ch) });
    }
    return { paper: { w: paper.w, h: paper.h }, cols, rows, perPage, pages };
  }

  // Petits traits dans les marges, dans le prolongement de chaque bord de carte.
  function cutMarks(paper, gx, gy, cols, rows, cw, ch) {
    const out = [], gap = 1.5, len = 6;
    const right = gx + cols * cw, bottom = gy + rows * ch;
    for (let c = 0; c <= cols; c++) {
      const x = round(gx + c * cw);
      out.push([x, round(Math.max(0, gy - gap - len)), x, round(gy - gap)]);
      out.push([x, round(bottom + gap), x, round(Math.min(paper.h, bottom + gap + len))]);
    }
    for (let r = 0; r <= rows; r++) {
      const y = round(gy + r * ch);
      out.push([round(Math.max(0, gx - gap - len)), y, round(gx - gap), y]);
      out.push([round(right + gap), y, round(Math.min(paper.w, right + gap + len)), y]);
    }
    return out;
  }
  const round = v => Math.round(v * 1000) / 1000;

  /* ============ Écriture d'un PDF ============
   * PDF 1.4 minimal : une page par feuille, chaque carte est une image JPEG (filtre DCTDecode, les
   * octets JPEG sont recopiés tels quels), les traits de coupe sont des segments vectoriels.
   *   doc = {paper:{w,h} (mm), pages:[{cards:[{x,y,w,h,img}], cuts:[[x1,y1,x2,y2]]}],
   *          images:[{data:Uint8Array (JPEG), width, height}], title}
   *   cards[].img : indice dans images. Renvoie un Uint8Array. */
  function buildPdf(doc) {
    const W = mmToPt(doc.paper.w), H = mmToPt(doc.paper.h);
    const images = doc.images || [], pages = doc.pages || [];
    const objs = [];                                  // objs[k] = morceaux de l'objet k+1
    const add = parts => { objs.push(parts); return objs.length; };
    const catalog = add(null), pagesId = add(null), info = add(null);
    objs[catalog - 1] = [`<< /Type /Catalog /Pages ${pagesId} 0 R >>`];
    objs[info - 1] = [`<< /Title ${pdfText(doc.title || "Cartes manquantes")} /Producer (Pokeclat) >>`];
    const imgIds = images.map(im => add([
      `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB` +
      ` /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.data.length} >>\nstream\n`, im.data, "\nendstream",
    ]));
    const pageIds = pages.map(p => {
      const used = [...new Set(p.cards.map(c => c.img))];
      let s = "";
      for (const c of p.cards) {
        const w = mmToPt(c.w), h = mmToPt(c.h), x = mmToPt(c.x), y = round2(H - mmToPt(c.y + c.h));
        s += `q ${w} 0 0 ${h} ${x} ${y} cm /I${c.img} Do Q\n`;
      }
      if (p.cuts && p.cuts.length) {
        s += "0.3 w 0 G\n";
        for (const [x1, y1, x2, y2] of p.cuts) s += `${mmToPt(x1)} ${round2(H - mmToPt(y1))} m ${mmToPt(x2)} ${round2(H - mmToPt(y2))} l S\n`;
      }
      const content = add([`<< /Length ${s.length} >>\nstream\n${s}endstream`]);
      const xo = used.map(k => `/I${k} ${imgIds[k]} 0 R`).join(" ");
      return add([`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${W} ${H}]` +
        ` /Resources << /XObject << ${xo} >> >> /Contents ${content} 0 R >>`]);
    });
    objs[pagesId - 1] = [`<< /Type /Pages /Kids [${pageIds.map(k => k + " 0 R").join(" ")}] /Count ${pageIds.length} >>`];

    const chunks = [];
    let size = 0;
    const push = part => {
      const b = typeof part === "string" ? ascii(part) : part;
      chunks.push(b); size += b.length;
    };
    push("%PDF-1.4\n");
    push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));   // signale un fichier binaire
    const offsets = [];
    objs.forEach((parts, k) => {
      offsets.push(size);
      push(`${k + 1} 0 obj\n`);
      parts.forEach(push);
      push("\nendobj\n");
    });
    const xref = size;
    let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) x += String(off).padStart(10, "0") + " 00000 n \n";
    x += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    push(x);

    const out = new Uint8Array(size);
    let at = 0;
    for (const b of chunks) { out.set(b, at); at += b.length; }
    return out;
  }
  const round2 = v => Math.round(v * 100) / 100;
  function ascii(s) {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0x7f;
    return b;
  }
  // Chaîne PDF en UTF-16BE (accents compris), écrite en hexadécimal : rien à échapper.
  function pdfText(s) {
    let h = "<FEFF";
    for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0");
    return h + ">";
  }

  // Nom de fichier sûr : « cartes-manquantes-sv08.pdf »
  function fileName(setId) {
    const id = String(setId || "").toLowerCase().replace(/[^a-z0-9.-]+/g, "-").replace(/^-+|-+$/g, "");
    return "cartes-manquantes" + (id ? "-" + id : "") + ".pdf";
  }

  return { CARD, PAPERS, MIN_MARGIN, MARK_MAX, DEFAULT_MARK, mmToPt, cleanMark, layout, buildPdf, pdfText, fileName };
});

/* ================= Interface (navigateur) ================= */
(function initPrintUI() {
  "use strict";
  if (typeof window === "undefined" || typeof document === "undefined" || !window.CardfolioPrint) return;
  const P = window.CardfolioPrint;
  const PX_W = 600, PX_H = Math.round(PX_W * P.CARD.h / P.CARD.w);   // ≈ 240 dpi à 63 mm, la taille des images HD
  const LS_KEY = "pk.print";
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; } };
  const savePrefs = p => { try { localStorage.setItem(LS_KEY, JSON.stringify(p)); } catch (e) { /* stockage plein : tant pis */ } };

  function loadImg(url) {
    return new Promise(ok => {
      const im = new Image();
      im.crossOrigin = "anonymous";                 // indispensable pour relire les pixels du canvas
      const t = setTimeout(() => { im.src = ""; ok(null); }, 20000);
      im.onload = () => { clearTimeout(t); ok(im.naturalWidth ? im : null); };
      im.onerror = () => { clearTimeout(t); ok(null); };
      im.src = url;
    });
  }
  // Même ordre de repli que la grille : image déclarée, version anglaise, image de secours.
  async function cardImage(c, env) {
    const urls = [];
    const im = env.imgOf(c.id, c.image);
    if (im && im.l) {
      urls.push(im.l);
      if (env.lang !== "en" && im.l.includes(`/${env.lang}/`)) urls.push(im.l.replace(`/${env.lang}/`, "/en/"));
    }
    const fb = env.fbImg && env.fbImg(c.id);
    if (fb && fb.l && !urls.includes(fb.l)) urls.push(fb.l);
    for (const u of urls) { const img = await loadImg(u); if (img) return img; }
    return null;
  }

  // Fiche de remplacement quand l'image est introuvable : nom, numéro, extension.
  function drawPlaceholder(ctx, c, env) {
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, PX_W, PX_H);
    ctx.strokeStyle = "#555"; ctx.lineWidth = 6;
    roundRect(ctx, 18, 18, PX_W - 36, PX_H - 36, 26); ctx.stroke();
    ctx.fillStyle = "#222"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = "bold 46px system-ui, sans-serif";
    wrap(ctx, c.name, PX_W - 100).forEach((line, k, all) => ctx.fillText(line, PX_W / 2, PX_H * .36 + (k - (all.length - 1) / 2) * 56));
    ctx.font = "600 36px system-ui, sans-serif"; ctx.fillStyle = "#444";
    ctx.fillText(`n° ${c.localId}${env.total ? " / " + env.total : ""}`, PX_W / 2, PX_H * .55);
    ctx.font = "28px system-ui, sans-serif"; ctx.fillStyle = "#666";
    wrap(ctx, env.setName || "", PX_W - 100).slice(0, 2).forEach((line, k) => ctx.fillText(line, PX_W / 2, PX_H * .63 + k * 36));
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrap(ctx, text, max) {
    const words = String(text).split(/\s+/).filter(Boolean), lines = [];
    let line = "";
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (line && ctx.measureText(t).width > max) { lines.push(line); line = w; } else line = t;
    }
    if (line) lines.push(line);
    return lines;
  }
  // Noir et blanc calculé à la main : ctx.filter n'existe pas partout (Safari).
  function toGray(ctx) {
    const d = ctx.getImageData(0, 0, PX_W, PX_H), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const g = Math.round(p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114);
      p[i] = p[i + 1] = p[i + 2] = g;
    }
    ctx.putImageData(d, 0, 0);
  }
  // Filigrane en diagonale, contour blanc pour rester lisible sur une illustration sombre.
  function drawMark(ctx, mark, gray) {
    if (!mark) return;
    const diag = Math.hypot(PX_W, PX_H);
    ctx.save();
    ctx.translate(PX_W / 2, PX_H / 2);
    ctx.rotate(-Math.atan2(PX_H, PX_W));
    let size = 120;
    ctx.font = `900 ${size}px system-ui, sans-serif`;
    const w = ctx.measureText(mark).width;
    if (w > diag * .78) { size = Math.max(28, Math.floor(size * diag * .78 / w)); ctx.font = `900 ${size}px system-ui, sans-serif`; }
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(4, size * .14);
    ctx.strokeStyle = "rgba(255,255,255,.85)"; ctx.strokeText(mark, 0, 0);
    ctx.fillStyle = gray ? "rgba(30,30,30,.78)" : "rgba(200,24,40,.8)"; ctx.fillText(mark, 0, 0);
    ctx.restore();
  }
  // Dessine une carte (image étirée aux proportions exactes 63 × 88 : l'écart avec les images
  // TCGdex est d'environ 1,5 %, invisible, et la carte reste entière, bords compris).
  function drawCard(canvas, c, img, env, o) {
    canvas.width = PX_W; canvas.height = PX_H;
    const ctx = canvas.getContext("2d", { willReadFrequently: !!o.gray });
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, PX_W, PX_H);
    if (img) {
      try { ctx.drawImage(img, 0, 0, PX_W, PX_H); } catch (e) { drawPlaceholder(ctx, c, env); }
    } else drawPlaceholder(ctx, c, env);
    if (o.gray) { try { toGray(ctx); } catch (e) { /* canvas illisible : on garde la couleur */ } }
    drawMark(ctx, o.mark, o.gray);
  }
  const toJpeg = canvas => new Promise((ok, ko) => {
    try { canvas.toBlob(b => b ? ok(b) : ko(new Error("JPEG impossible")), "image/jpeg", .82); } catch (e) { ko(e); }
  });

  /* Prépare toutes les cartes : [{blob, data, width, height, missing}] dans l'ordre de cards.
   * onProgress(fait, total). Une carte dont le canvas est illisible repasse en fiche de remplacement. */
  // `prev` : un rendu précédent avec les mêmes options — ses cartes réussies sont reprises, seules celles restées sans
  // image sont retentées (réseau revenu entre deux « PDF » / « Imprimer »).
  async function renderAll(cards, env, o, onProgress, alive, prev) {
    const out = new Array(cards.length);
    let next = 0, done = 0;
    const worker = async () => {
      const canvas = document.createElement("canvas");
      while (next < cards.length && alive()) {
        const k = next++, c = cards[k];
        if (prev && prev[k] && !prev[k].missing) { out[k] = prev[k]; onProgress(++done, cards.length); continue; }
        let img = await cardImage(c, env), blob;
        drawCard(canvas, c, img, env, o);
        try { blob = await toJpeg(canvas); }
        catch (e) { img = null; drawCard(canvas, c, null, env, o); blob = await toJpeg(canvas); }
        out[k] = { blob, data: new Uint8Array(await blob.arrayBuffer()), width: PX_W, height: PX_H, missing: !img };
        onProgress(++done, cards.length);
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    return alive() ? out : null;
  }

  // Page d'impression : mêmes positions que le PDF, en mm, dans un cadre invisible.
  function printHTML(lay, urls, cuts, title) {
    const W = lay.paper.w, H = lay.paper.h;
    const pages = lay.pages.map(p => `<section class="pg">${p.cards.map(c =>
      `<img src="${urls[c.i]}" alt="" style="left:${c.x}mm;top:${c.y}mm;width:${c.w}mm;height:${c.h}mm">`).join("")}${cuts ? p.cuts.map(([x1, y1, x2, y2]) =>
      `<i style="left:${Math.min(x1, x2) - (x1 === x2 ? .1 : 0)}mm;top:${Math.min(y1, y2) - (y1 === y2 ? .1 : 0)}mm;width:${x1 === x2 ? .2 : Math.abs(x2 - x1)}mm;height:${y1 === y2 ? .2 : Math.abs(y2 - y1)}mm"></i>`).join("") : ""}</section>`).join("");
    return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:${W}mm ${H}mm;margin:0}
html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.pg{position:relative;width:${W}mm;height:${H}mm;overflow:hidden;break-after:page;page-break-after:always}
.pg:last-child{break-after:auto;page-break-after:auto}
.pg img{position:absolute;display:block}
.pg i{position:absolute;background:#000}
</style></head><body>${pages}</body></html>`;
  }

  function printDoc(html) {
    return new Promise(done => {
      const fr = document.createElement("iframe");
      fr.setAttribute("aria-hidden", "true"); fr.tabIndex = -1;
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
      document.body.appendChild(fr);
      const d = fr.contentDocument;
      d.open(); d.write(html); d.close();
      const imgs = [...d.images];
      Promise.all(imgs.map(im => im.complete ? 0 : new Promise(r => { im.onload = im.onerror = r; }))).then(() => {
        const w = fr.contentWindow;
        const clean = () => setTimeout(() => fr.remove(), 1000);
        w.addEventListener("afterprint", clean, { once: true });
        setTimeout(clean, 60000);                      // filet si « afterprint » n'arrive jamais
        try { w.focus(); w.print(); done(true); } catch (e) { fr.remove(); done(false); }
      });
    });
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* Ouvre la fenêtre d'impression.
   * env = {dlg, set:{id,name}, cards:[{id,name,localId,image}], total, imgOf, fbImg, lang, toast, track} */
  // La fenêtre est réutilisée : un rendu lancé dans une ouverture précédente (fermée entre-temps) ne touche plus à la
  // nouvelle — ni sa note (« Préparation… 4/4 » restait), ni ses boutons (testeur)
  let ouverture = null;
  function open(env) {
    const dlg = env.dlg, cards = env.cards;
    if (!cards.length) { env.toast?.("Aucune carte manquante : l'extension est complète !"); return; }
    const ici = ouverture = {};
    const prefs = loadPrefs();
    const mark0 = typeof prefs.mark === "string" ? prefs.mark : P.DEFAULT_MARK;
    const paperOpts = Object.entries(P.PAPERS).map(([k, p]) =>
      `<option value="${k}"${(prefs.paper || "a4") === k ? " selected" : ""}>${esc(p.label)} (${String(p.w).replace(".", ",")} × ${String(p.h).replace(".", ",")} mm)</option>`).join("");
    dlg.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
    <div class="dlg print-dlg">
      <canvas class="print-preview" width="${PX_W}" height="${PX_H}" aria-label="Aperçu d'une carte imprimée"></canvas>
      <div>
        <h2>Imprimer les cartes manquantes</h2>
        <p class="sub" id="prSum"></p>
        <label class="pr-field">Filigrane sur chaque carte
          <input class="field" id="prMark" maxlength="${P.MARK_MAX}" value="${esc(mark0)}" placeholder="Laisser vide : pas de filigrane" autocomplete="off"></label>
        <label class="pr-field">Papier <select class="field" id="prPaper">${paperOpts}</select></label>
        <label class="pr-check"><input type="checkbox" id="prGray"${prefs.gray ? " checked" : ""}> Noir et blanc (économise l'encre couleur)</label>
        <label class="pr-check"><input type="checkbox" id="prCuts"${prefs.cuts === false ? "" : " checked"}> Traits de coupe dans les marges</label>
        <p class="pr-tip"><b>Taille réelle :</b> chaque carte mesure 63 × 88 mm, comme une vraie. Dans la fenêtre d'impression, choisis <b>« Taille réelle »</b> ou <b>« 100 % »</b>, pas « Ajuster à la page ».</p>
        <div class="pr-actions">
          <button type="button" class="btn primary" id="prPrint">Imprimer</button>
          <button type="button" class="btn" id="prPdf">Télécharger le PDF</button>
        </div>
        <p class="progress-note" id="prNote" role="status" aria-live="polite"></p>
      </div>
    </div>`;
    const $ = s => dlg.querySelector(s);
    const opts = () => ({ mark: P.cleanMark($("#prMark").value), paper: $("#prPaper").value, gray: $("#prGray").checked, cuts: $("#prCuts").checked });
    let token = {};                                   // change à chaque fermeture : stoppe une préparation en cours
    let cache = null;                                 // {key, rendered} : « Imprimer » puis « PDF » ne refait pas les images
    const busy = on => { if (ouverture !== ici) return; $("#prPrint").disabled = $("#prPdf").disabled = on; };

    const summary = () => {
      const o = opts(), lay = P.layout(cards.length, o);
      const n = cards.length, pg = lay.pages.length;
      $("#prSum").textContent = `${n} carte${n > 1 ? "s" : ""} manquante${n > 1 ? "s" : ""} · ${pg} feuille${pg > 1 ? "s" : ""} ${P.PAPERS[o.paper].label} · ${lay.perPage} cartes par feuille`;
    };
    // Aperçu : la 1ʳᵉ carte manquante, avec le filigrane et les options du moment.
    let previewImg, previewReady = cardImage(cards[0], env).then(im => { previewImg = im; });
    const preview = () => previewReady.then(() => { if (dlg.open) drawCard($(".print-preview"), cards[0], previewImg, env, opts()); });
    const changed = () => {
      const o = opts();
      savePrefs({ mark: o.mark, paper: o.paper, gray: o.gray, cuts: o.cuts });
      summary(); preview();
    };
    $("#prMark").addEventListener("input", changed);
    ["#prPaper", "#prGray", "#prCuts"].forEach(s => $(s).addEventListener("change", changed));
    $(".close").onclick = () => dlg.close();
    // Fermée : plus rien de cette ouverture ne touche la fenêtre (elle peut accueillir une fiche — relecteur)
    dlg.addEventListener("close", () => { token = {}; if (ouverture === ici) ouverture = null; }, { once: true });

    // Message sous les boutons : amené à l'écran (sur téléphone il tombait sous le bas de la fenêtre)
    // (progression : on ne défile qu'au premier pas, pour ne pas ramener de force qui fait défiler ailleurs)
    const note = (t, defiler = true) => { if (ouverture !== ici) return; const m = $("#prNote"); if (!m) return; m.textContent = t; if (defiler) m.scrollIntoView({ block: "nearest" }); };
    async function prepare() {
      const o = opts(), key = JSON.stringify([o.mark, o.gray]);
      // Même rendu déjà prêt : repris tel quel s'il est complet ; s'il lui manque des images (préparé hors ligne), elles
      // sont retentées — avant, la fenêtre ressortait les fiches de remplacement même le réseau revenu (architecte)
      const meme = cache && cache.key === key;
      if (meme && !cache.rendered.some(x => x.missing)) return { o, rendered: cache.rendered };
      const mine = token = {};
      // Le message du rendu précédent (« PDF prêt… ») ne reste pas affiché pendant le nouveau (testeur)
      note("Préparation des cartes…");
      const rendered = await renderAll(cards, env, o,
        (k, n) => { if (mine === token) note(`Préparation des cartes… ${k}/${n}`, k <= 1); }, () => mine === token && dlg.open, meme ? cache.rendered : null);
      if (!rendered) return null;
      cache = { key, rendered };
      return { o, rendered };
    }
    const title = `${env.set.name} — cartes manquantes`;
    async function run(kind) {
      busy(true);
      try {
        const r = await prepare();
        if (!r) return;
        const { o, rendered } = r, lay = P.layout(cards.length, o);
        const lost = rendered.filter(x => x.missing).length;
        const lostNote = lost ? ` ${lost} carte${lost > 1 ? "s" : ""} sans image : remplacée${lost > 1 ? "s" : ""} par une fiche avec le nom et le numéro.` : "";
        env.track?.("print_missing", { set: env.set.id, n: cards.length, kind });
        if (kind === "pdf") {
          const pdf = P.buildPdf({
            paper: lay.paper, title, images: rendered,
            pages: lay.pages.map(p => ({ cards: p.cards.map(c => ({ ...c, img: c.i })), cuts: o.cuts ? p.cuts : [] })),
          });
          download(new Blob([pdf], { type: "application/pdf" }), P.fileName(env.set.id));
          note(`PDF prêt : ${lay.pages.length} feuille${lay.pages.length > 1 ? "s" : ""}.${lostNote}`);
        } else {
          const urls = rendered.map(x => URL.createObjectURL(x.blob));
          const ok = await printDoc(printHTML(lay, urls, o.cuts, title));
          setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 60000);
          note(ok ? `Fenêtre d'impression ouverte.${lostNote}` : "Impression impossible ici : télécharge le PDF et imprime-le.");
        }
      } catch (e) {
        note("La préparation a échoué. Réessaie, ou vérifie ta connexion.");
      } finally { if (dlg.open) busy(false); }
    }
    $("#prPrint").onclick = () => run("print");
    $("#prPdf").onclick = () => run("pdf");

    summary(); preview();
    if (!dlg.open) dlg.showModal();
  }

  // Styles de la fenêtre, ajoutés une seule fois
  if (!document.getElementById("print-css")) {
    const st = document.createElement("style");
    st.id = "print-css";
    st.textContent = `
.print-dlg{grid-template-columns:minmax(0,220px) minmax(0,1fr);align-items:start}
.print-preview{width:100%;height:auto;aspect-ratio:63/88;border-radius:10px;box-shadow:0 6px 20px #18241d26;background:#fff}
.pr-field{display:grid;gap:6px;margin:12px 0;font-weight:600}
.pr-field .field{font-weight:400}
.pr-check{display:flex;gap:8px;align-items:center;margin:8px 0;cursor:pointer;min-height:32px}
.pr-tip{font-size:13px;color:var(--muted);background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin:14px 0}
.pr-actions{display:flex;gap:10px;flex-wrap:wrap}
@media(max-width:860px){.print-dlg{grid-template-columns:minmax(0,1fr)}.print-preview{max-width:170px;margin:0 auto;display:block}}`;
    document.head.appendChild(st);
  }

  window.PrintUI = { open };
})();
