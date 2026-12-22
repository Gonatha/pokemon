// Harnais UX : mesures objectives d'un écran, prises dans le navigateur. Plus c'est bas, mieux c'est.
"use strict";
const LIBELLES = {
  debordement: "débordement horizontal (px)",
  cibles24: "cibles tactiles sous 24 px (minimum WCAG 2.2)",
  cibles44: "cibles tactiles sous 44 px (confort)",
  petitTexte: "textes sous 12 px",
  contraste: "textes au contraste insuffisant (WCAG AA)",
  tailles: "tailles de police différentes",
  avantContenu: "pixels avant le premier contenu utile",
};
function dansLaPage({ mobile, contenu }){
  const court = el => (el.id ? "#" + el.id : el.tagName.toLowerCase() + [...el.classList].map(c => "." + c).join(""))
    + " « " + (el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 30) + " »";
  const vu = el => el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  // Une fenêtre modale ouverte, ou le menu « Plus » déplié sur téléphone (voile sur la page) : on ne juge qu'eux
  const feuille = document.querySelector("#moreBtn[aria-expanded=true] + .settings");
  const zone = [...document.querySelectorAll("dialog:modal")].pop()
    || (feuille && getComputedStyle(feuille).position === "fixed" ? feuille : document.body);
  const d = { cibles24: [], cibles44: [], petitTexte: [], contraste: [] };
  const premier = contenu && document.querySelector(contenu);
  const avantContenu = premier ? Math.round(premier.getBoundingClientRect().top + scrollY) : null;
  const debordement = Math.max(0, document.documentElement.scrollWidth - innerWidth, zone === document.body ? 0 : zone.scrollWidth - zone.clientWidth);

  /* Textes : taille et contraste */
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const p = cv.getImageData(0, 0, 1, 1).data; return [p[0], p[1], p[2], p[3] / 255]; };
  const pose = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
  const lum = c => c.slice(0, 3).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const tailles = new Set(), it = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), faits = new Set();
  while(it.nextNode()){
    const el = it.currentNode.parentElement;
    if(!it.currentNode.textContent.trim() || faits.has(el) || el.closest("svg,script,style,option,[aria-hidden=true]") || !vu(el)) continue;
    faits.add(el);
    const r = el.getBoundingClientRect(); if(r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el), px = parseFloat(cs.fontSize);
    tailles.add(Math.round(px * 10) / 10);
    if(px < 12) d.petitTexte.push(court(el));
    if(el.closest(":disabled")) continue;   // WCAG : un contrôle inactif n'est pas concerné
    const couches = []; let op = 1, image = false;
    for(let e = el; e; e = e.parentElement){
      const s = getComputedStyle(e); op *= +s.opacity;
      if(s.backgroundImage !== "none"){ image = true; break; }
      const b = rgba(s.backgroundColor); if(b[3]) couches.push(b);
      if(b[3] === 1) break;
    }
    // Texte posé sur une image ou une illustration : non mesurable ici, à juger sur la capture
    if(image || el.closest(".pic,.holo-card")) continue;
    let fond = [255, 255, 255]; for(const b of couches.reverse()) fond = pose(b, fond);
    const t = rgba(cs.color); t[3] *= op;
    const [a, b] = [lum(pose(t, fond)), lum(fond)].sort((x, y) => y - x), ratio = (a + .05) / (b + .05);
    const grand = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if(ratio < (grand ? 3 : 4.5)) d.contraste.push(court(el) + " " + ratio.toFixed(2));
  }

  /* Cibles : le doigt posé à ±demi-taille du centre touche-t-il bien l'élément (ou son libellé) ? */
  if(mobile) for(const el of zone.querySelectorAll("button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button]")){
    if(!vu(el) || el.disabled) continue;
    if(el.matches("a,.linkbtn") && el.closest("p,.legal,.sub") && getComputedStyle(el).display === "inline") continue;   // lien au fil du texte : exempté
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const boite = el.labels?.[0] && el.matches("[type=checkbox],[type=radio]") ? el.labels[0] : el;
    const r = boite.getBoundingClientRect(); if(!r.width || !r.height) continue;
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const touche = demi => [[-demi, 0], [demi, 0], [0, -demi], [0, demi]].every(([x, y]) => {
      const h = document.elementFromPoint(cx + x, cy + y); return h && (boite.contains(h) || el.contains(h)); });
    // Son centre doit répondre (sinon il est recouvert). Au bord de l'écran, les points voisins sortent : sa taille suffit alors
    const c = document.elementFromPoint(cx, cy), libre = !!c && (boite.contains(c) || el.contains(c));
    const ok = demi => touche(demi) || libre && (r.width >= 2 * demi && r.height >= 2 * demi);
    if(!ok(11.5)) d.cibles24.push(court(el));
    if(!ok(21)) d.cibles44.push(court(el));
  }
  scrollTo(0, 0);
  return { valeurs: { debordement, tailles: tailles.size, ...(avantContenu === null ? {} : { avantContenu }),
    ...Object.fromEntries(Object.entries(d).filter(([k]) => mobile || !k.startsWith("cibles")).map(([k, l]) => [k, l.length])) }, details: d };
}
const mesurer = (page, ecran, vue) => page.evaluate(dansLaPage, { mobile: !!vue.mobile, contenu: ecran.contenu });
module.exports = { mesurer, LIBELLES };
