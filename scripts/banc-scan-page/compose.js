// Banc d'essai du scan de page : dessine (dans le navigateur) une page de classeur photographiée à partir
// de vraies images de cartes : pochettes, inclinaison, trapèze, reflets, éclairage inégal, flou, bruit, JPEG.
// opts: {cols, rows, W, H, fill, rot, keystone, glare, blur, seed, cards:[url]}
window.composePage = async function(opts){
  let seed = opts.seed || 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const R = (a, b) => a + (b - a) * rnd();
  const imgs = await Promise.all(opts.cards.map(u => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = u; })));
  const {cols, rows, W, H} = opts;
  // page dessinée « à plat » d'abord
  const gap = 0.07, cw0 = 630, ch0 = 880, pg = Math.round(cw0 * gap);
  const pw = cols * cw0 + (cols + 1) * pg + (opts.spine ? 160 : 0), ph = rows * ch0 + (rows + 1) * pg;
  const flat = document.createElement("canvas"); flat.width = pw; flat.height = ph;
  const g = flat.getContext("2d");
  g.fillStyle = opts.bg || "#1d1f24"; g.fillRect(0, 0, pw, ph);
  imgs.forEach((im, k) => { if(opts.empty && opts.empty.includes(k)) { const c0 = k % cols, r0 = Math.floor(k / cols); g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(pg + c0 * (cw0 + pg) - pg * .35, pg + r0 * (ch0 + pg) - pg * .35, cw0 + pg * .7, ch0 + pg * .7); return; }
    const c = k % cols, r = Math.floor(k / cols);
    const extra = (opts.spine && c >= cols / 2) ? 160 : 0;
    const x = pg + c * (cw0 + pg) + extra, y = pg + r * (ch0 + pg);
    // pochette
    g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(x - pg * .35, y - pg * .35, cw0 + pg * .7, ch0 + pg * .7);
    g.save(); g.translate(x + cw0 / 2 + R(-6, 6), y + ch0 / 2 + R(-6, 6)); g.rotate(R(-1.2, 1.2) * Math.PI / 180);
    const s = R(.965, 1);
    g.drawImage(im, -cw0 * s / 2, -ch0 * s / 2, cw0 * s, ch0 * s); g.restore();
  });
  // photo : fond, rotation, échelle, trapèze (approché en bandes)
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const o = out.getContext("2d");
  const bgc = opts.table || "#6b5a48"; o.fillStyle = bgc; o.fillRect(0, 0, W, H);
  const sc = Math.min(W / pw, H / ph) * opts.fill;
  const rot = opts.rot * Math.PI / 180, ks = opts.keystone || 0;
  const cx = W / 2 + R(-1, 1) * W * (1 - opts.fill) / 3, cy = H / 2 + R(-1, 1) * H * (1 - opts.fill) / 3;
  const bands = 120;
  for(let b = 0; b < bands; b++){
    const y0 = ph * b / bands, y1 = ph * (b + 1) / bands, t = (b + .5) / bands;
    const kx = 1 - ks * (1 - t);                 // haut plus étroit
    o.save(); o.translate(cx, cy); o.rotate(rot);
    o.translate(-pw * sc * kx / 2, -ph * sc / 2 + y0 * sc);
    o.drawImage(flat, 0, y0, pw, y1 - y0 + 1, 0, 0, pw * sc * kx, (y1 - y0) * sc + 1);
    o.restore();
  }
  // éclairage inégal + reflets de pochette
  const lg = o.createLinearGradient(0, 0, W, H); lg.addColorStop(0, `rgba(255,255,255,${opts.light||0})`); lg.addColorStop(1, `rgba(0,0,0,${opts.light||0})`);
  o.fillStyle = lg; o.fillRect(0, 0, W, H);
  for(let i = 0; i < (opts.glare || 0); i++){
    const gx = R(0, W), gy = R(0, H), gr = R(.05, .16) * W;
    const rg = o.createRadialGradient(gx, gy, 0, gx, gy, gr);
    rg.addColorStop(0, `rgba(255,255,255,${R(.35, .75)})`); rg.addColorStop(1, "rgba(255,255,255,0)");
    o.fillStyle = rg; o.fillRect(gx - gr, gy - gr, 2 * gr, 2 * gr);
  }
  let res = out;
  if(opts.blur){ const b2 = document.createElement("canvas"); b2.width = W; b2.height = H; const bg = b2.getContext("2d"); bg.filter = `blur(${opts.blur}px)`; bg.drawImage(out, 0, 0); res = b2; }
  // bruit capteur
  const rg2 = res.getContext("2d"); const d = rg2.getImageData(0, 0, W, H), p = d.data;
  for(let i = 0; i < p.length; i += 4){ const n = (rnd() - .5) * (opts.noise || 10); p[i] += n; p[i+1] += n; p[i+2] += n; }
  rg2.putImageData(d, 0, 0);
  const url = res.toDataURL("image/jpeg", .82);
  const img = new Image(); img.src = url; await img.decode();
  return img;
};
