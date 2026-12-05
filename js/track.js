/* Cardfolio — journal d'utilisation anonyme (pour le tableau de bord admin).
 *
 *  - identifiant d'appareil aléatoire (pk.device), jamais d'adresse e-mail ni d'adresse IP enregistrée
 *  - événements mis en file (pk.events) puis envoyés par lots de 50 au plus
 *  - désactivable dans « Mentions » (pk.noStats) ; rien n'est envoyé sans synchro en ligne configurée
 *
 * Utilisation : track("set_open", { set: "sv01" }). Chargé après js/cloud.js.
 */
"use strict";
(function initTrack(){
  const C = window.CardfolioCore;
  const Cloud = window.Cloud || { enabled: false, on(){} };
  const APP_VERSION = "1.7.0";
  const MAX_QUEUE = 300;
  const off = () => LS.get("pk.noStats", false) === true;
  let device = LS.get("pk.device", "");
  if(!/^[a-z0-9]{16,40}$/.test(device)){ device = C.newDeviceId(); LS.set("pk.device", device); }

  function track(name, props){
    if(!Cloud.enabled || off()) return;
    const e = C.sanitizeEvent(name, props);
    if(!e) return;
    const q = LS.get("pk.events", []);
    q.push(e);
    LS.set("pk.events", q.slice(-MAX_QUEUE));
    scheduleFlush();
  }
  window.track = track;
  track.setEnabled = on => { LS.set("pk.noStats", !on); if(!on) LS.set("pk.events", []); };
  track.enabled = () => !off();

  let timer = 0, flushing = false;
  function scheduleFlush(delay = 15000){ if(!timer) timer = setTimeout(() => { timer = 0; flush(); }, delay); }
  async function flush(){
    if(flushing || !Cloud.api || !Cloud.ready || off()) return;
    const q = LS.get("pk.events", []);
    if(!q.length) return;
    flushing = true;
    const batch = q.slice(0, 50);
    try{
      await Cloud.api.logEvents(device, batch, APP_VERSION);
      LS.set("pk.events", LS.get("pk.events", []).slice(batch.length));
      if(q.length > batch.length) scheduleFlush(1000);
    }catch(e){ scheduleFlush(60000); }   // hors-ligne : on réessaie plus tard, la file est gardée
    finally{ flushing = false; }
  }
  track.flush = flush;
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "hidden") flush(); });
  Cloud.on(t => { if(t === "ready") flush(); });

  // Erreurs JavaScript (message court uniquement, pour repérer les bugs)
  let errors = 0;
  const onError = msg => { if(errors++ < 5) track("error", { msg: String(msg || "erreur").slice(0, 160) }); };
  window.addEventListener("error", e => onError(e.message));
  window.addEventListener("unhandledrejection", e => onError(e.reason?.message || e.reason));

  track("app_open", {
    lang,
    standalone: matchMedia("(display-mode: standalone)").matches || navigator.standalone === true,
    mobile: matchMedia("(max-width:860px)").matches,
  });
})();
