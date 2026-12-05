/* Cardfolio — comptes, sauvegarde en ligne et profil d'échange (Supabase).
 *
 * Chargé après le script principal de index.html : utilise ses variables globales
 * (owned, items, custom, ownedMeta, wantPrefs, LS, onSyncedWrite, $, esc, toast…).
 *
 * Synchronisation : chaque modification locale est datée carte par carte (js/core.js), puis
 * l'app récupère la version en ligne, fusionne et renvoie le résultat. Deux appareils modifiés
 * hors-ligne ne s'écrasent donc plus : chaque carte garde sa modification la plus récente.
 *
 * Expose window.Cloud (utilisé par js/trade.js).
 */
"use strict";
(function initCloud(){
  const C = window.CardfolioCore;
  const cfg = window.CARDFOLIO_CONFIG || {};
  const accountBtn = $("#accountBtn");
  const listeners = new Set();
  const Cloud = window.Cloud = {
    enabled: false, ready: false, user: null, profile: null, api: null, isAdmin: false,
    on(fn){ listeners.add(fn); return () => listeners.delete(fn); },
    openAccount: () => {}, sync: async () => {}, errText,
    collection: currentCollection,
  };
  const emit = (type) => listeners.forEach(fn => { try{ fn(type); }catch(e){ console.warn(e); } });

  // Pour les tests de bout en bout : un faux serveur peut remplacer Supabase.
  const testApi = window.CARDFOLIO_TEST_API;
  const configured = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !/VOTRE_|YOUR_|xxxx/i.test(String(cfg.SUPABASE_URL) + String(cfg.SUPABASE_ANON_KEY)));
  if(!testApi && !configured){
    if(accountBtn) accountBtn.hidden = true;
    Cloud.ready = true;
    return;
  }
  Cloud.enabled = true;
  const siteUrl = location.href.split("#")[0];

  /* ---------------- Messages d'erreur du serveur ---------------- */
  const ERRORS = [
    [/duplicate|profiles_pseudo_lower/i, "Ce pseudo est déjà pris."],
    [/pseudo.*check|profiles_pseudo_check/i, "Pseudo invalide : 3 à 20 caractères, lettres, chiffres, - ou _."],
    [/unknown code/i, "Aucun utilisateur avec ce code ami."],
    [/yourself/i, "C'est ton propre code ami 🙂"],
    [/profile required/i, "Choisis d'abord un pseudo dans « Mon compte »."],
    [/recipient unavailable/i, "Cette personne n'est pas disponible pour un échange."],
    [/does not accept trades/i, "Cette personne n'accepte pas les propositions d'échange."],
    [/not in your trade list/i, "Une des cartes que tu donnes n'est plus dans tes doubles. Recharge la page et réessaie."],
    [/not in their trade list/i, "Une des cartes demandées n'est plus dans ses doubles."],
    [/too many pending/i, "Tu as déjà 20 propositions en attente : attends des réponses avant d'en envoyer d'autres."],
    [/too many cards/i, "50 cartes au maximum de chaque côté."],
    [/empty trade/i, "Choisis au moins une carte."],
    [/cannot counter/i, "Cette proposition ne peut plus recevoir de contre-proposition."],
    [/not allowed/i, "Cette action n'est plus possible (la proposition a changé entre-temps)."],
    [/no pending request/i, "Cette demande n'existe plus."],
    [/Failed to fetch|NetworkError|network/i, "Pas de connexion internet."],
  ];
  function errText(e){
    const m = String(e?.message || e || "");
    const hit = ERRORS.find(([re]) => re.test(m));
    return hit ? hit[1] : "Erreur : " + m;
  }

  /* ---------------- Accès au serveur (Supabase) ---------------- */
  function supabaseApi(supa){
    const unwrap = ({ data, error }) => { if(error) throw new Error(error.message || String(error)); return data; };
    const uid = () => Cloud.user?.id;
    return {
      async session(){ const { data } = await supa.auth.getSession(); return data?.session?.user || null; },
      onAuth(cb){ supa.auth.onAuthStateChange((event, s) => cb(event, s?.user || null)); },
      async signIn(email){ unwrap(await supa.auth.signInWithOtp({ email, options: { emailRedirectTo: siteUrl } })); },
      async signOut(){ await supa.auth.signOut(); },
      async loadCollection(){ return unwrap(await supa.from("collections").select("data").eq("user_id", uid()).maybeSingle())?.data || null; },
      async saveCollection(data){
        unwrap(await supa.from("collections").upsert({ user_id: uid(), data, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
      },
      async listBackups(){ return unwrap(await supa.from("collection_backups").select("id, created_at").order("created_at", { ascending: false })); },
      async getBackup(id){ return unwrap(await supa.from("collection_backups").select("data").eq("id", id).single()).data; },
      async getProfile(){ return unwrap(await supa.from("profiles").select("*").eq("user_id", uid()).maybeSingle()); },
      async createProfile(pseudo){ return unwrap(await supa.from("profiles").insert({ user_id: uid(), pseudo }).select().single()); },
      async updateProfile(patch){
        return unwrap(await supa.from("profiles").update({ ...patch, updated_at: new Date().toISOString() }).eq("user_id", uid()).select().single());
      },
      async publishLists(offers, wants){ unwrap(await supa.rpc("publish_lists", { p_offers: offers, p_wants: wants })); },
      async getShared(token){ return unwrap(await supa.rpc("get_shared", { p_token: token })); },
      async getUserLists(id){ return unwrap(await supa.rpc("get_user_lists", { p_user: id })); },
      async findMatches(){ return unwrap(await supa.rpc("find_matches")) || []; },
      async myFriends(){ return unwrap(await supa.rpc("my_friends")) || []; },
      async requestFriend(code){ return unwrap(await supa.rpc("request_friend", { p_code: code })); },
      async respondFriend(id, accept){ unwrap(await supa.rpc("respond_friend", { p_requester: id, p_accept: accept })); },
      async removeFriend(id){
        const me = uid();
        unwrap(await supa.from("friendships").delete()
          .or(`and(requester.eq.${me},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${me})`));
      },
      async blockUser(id){ unwrap(await supa.rpc("block_user", { p_user: id })); },
      async report(id, reason, tradeId){
        unwrap(await supa.from("reports").insert({ reporter: uid(), reported: id, reason, trade_id: tradeId || null }));
      },
      async myTrades(){ return unwrap(await supa.rpc("my_trades")) || []; },
      async proposeTrade(to, give, receive, parent, token){
        return unwrap(await supa.rpc("propose_trade", { p_to: to, p_give: give, p_receive: receive, p_parent: parent || null, p_token: token || null }));
      },
      async respondTrade(id, action){ return unwrap(await supa.rpc("respond_trade", { p_id: id, p_action: action })); },
      async deleteMyData(){ unwrap(await supa.rpc("delete_my_data")); },
      async logEvents(device, events, version){ unwrap(await supa.rpc("log_events", { p_device: device, p_events: events, p_version: version })); },
      async isAdmin(){ return !!unwrap(await supa.rpc("is_admin")); },
      async adminDashboard(days){ return unwrap(await supa.rpc("admin_dashboard", { p_days: days })); },
      async adminReports(status){ return unwrap(await supa.rpc("admin_reports", { p_status: status })) || []; },
      async adminResolveReport(id, status){ unwrap(await supa.rpc("admin_resolve_report", { p_id: id, p_status: status })); },
      async adminEvents(name, limit){ return unwrap(await supa.rpc("admin_events", { p_name: name, p_limit: limit })) || []; },
    };
  }

  /* ---------------- Collection locale ↔ document synchronisé ---------------- */
  const STAMPS = "pk.stamps", CLOUD_META = "pk.cloudMeta";
  const clone = o => JSON.parse(JSON.stringify(o));
  function currentCollection(){
    return { owned, items, custom, ownedMeta, prefs: { wantPrefs } };
  }
  let stamps = LS.get(STAMPS, null);
  if(!stamps){
    // Première ouverture avec la fusion carte par carte : les cartes existantes reçoivent la date de la dernière synchro
    const last = LS.get(CLOUD_META, {}).updatedAt;
    stamps = C.ensureStamps(currentCollection(), typeof last === "number" ? last : 1).stamps;
    LS.set(STAMPS, stamps);
  }
  let lastSnap = clone(currentCollection());
  let applying = false, pushTimer = 0, stampQueued = false;

  function localDoc(){
    return { v: 2, ...clone(currentCollection()), stamps: clone(stamps), updatedAt: LS.get(CLOUD_META, {}).updatedAt || 0 };
  }
  // Date les changements locaux (appelé après chaque écriture d'une clé synchronisée)
  function stampNow(){
    stampQueued = false;
    const cur = currentCollection();
    const n = C.stampChanges(lastSnap, cur, stamps, Date.now());
    lastSnap = clone(cur);
    if(n){
      LS.set(STAMPS, stamps);
      const m = LS.get(CLOUD_META, {}); m.updatedAt = Date.now(); LS.set(CLOUD_META, m);
      emit("local-change");
      schedulePush();
    }
  }
  onSyncedWrite = () => {
    if(applying || stampQueued) return;
    stampQueued = true;
    queueMicrotask(stampNow);     // plusieurs clés écrites d'affilée → un seul passage
  };

  function applyLocal(doc){
    applying = true;
    const prev = onSyncedWrite; onSyncedWrite = null;
    try{
      owned = doc.owned || {}; items = doc.items || {}; custom = doc.custom || {}; ownedMeta = doc.ownedMeta || {};
      wantPrefs = (doc.prefs && doc.prefs.wantPrefs) || {};
      LS.set("pk.owned", owned); LS.set("pk.items", items); LS.set("pk.custom", custom);
      LS.set("pk.ownedMeta", ownedMeta); LS.set("pk.wantPrefs", wantPrefs);
      stamps = doc.stamps || {}; LS.set(STAMPS, stamps);
      const m = LS.get(CLOUD_META, {}); m.updatedAt = doc.updatedAt || Date.now(); LS.set(CLOUD_META, m);
      lastSnap = clone(currentCollection());
    } finally { onSyncedWrite = prev; applying = false; }
    try{ updateGlobal(); renderSide(); if(view === "trades") renderTrades(); else if(current) renderSet(); }catch(e){}
    emit("local-change");
  }
  // Remplace la collection par un autre contenu (restauration d'une sauvegarde, échange terminé),
  // en datant les changements pour qu'ils l'emportent à la prochaine fusion.
  function replaceCollection(content){
    const next = C.normalize(content);
    C.stampChanges(currentCollection(), next, stamps, Date.now());
    applyLocal({ ...next, stamps, updatedAt: Date.now() });
    schedulePush();
  }
  Cloud.replaceCollection = replaceCollection;

  /* ---------------- Synchronisation : récupérer, fusionner, renvoyer ---------------- */
  let syncing = null, again = false;
  async function sync(){
    if(!Cloud.user) return;
    if(stampQueued) stampNow();
    if(syncing){ again = true; return syncing; }
    syncing = (async () => {
      try{
        const remote = await Cloud.api.loadCollection();
        const local = localDoc();
        const merged = remote ? C.mergeCollections(local, remote) : local;
        if(!C.sameContent(merged, local)) applyLocal(merged);
        if(!remote || !C.sameContent(merged, remote)){
          await Cloud.api.saveCollection({ v: 2, ...merged, legacy: undefined, updatedAt: Date.now() });
        }
        setStatus("ok");
      }catch(e){ console.warn("synchro", e); setStatus("error", e); }
    })();
    await syncing;
    syncing = null;
    if(again){ again = false; await sync(); }
  }
  Cloud.sync = sync;
  function schedulePush(){
    if(!Cloud.user || applying) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(sync, 1500);
  }
  let status = "idle";
  function setStatus(s, e){ status = s; if(e) console.warn(e); updateAccountUI(); }
  // Revenir sur l'app (autre appareil utilisé entre-temps) → on récupère les nouveautés
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible" && Cloud.user) sync(); });
  window.addEventListener("online", () => { if(Cloud.user) sync(); });

  /* ---------------- Profil ---------------- */
  async function loadProfile(){
    try{ Cloud.profile = Cloud.user ? await Cloud.api.getProfile() : null; }
    catch(e){ console.warn("profil", e); Cloud.profile = null; }
    try{ Cloud.isAdmin = Cloud.user ? await Cloud.api.isAdmin() : false; }
    catch(e){ Cloud.isAdmin = false; }
    emit("profile");
    updateAccountUI();
  }
  Cloud.loadProfile = loadProfile;
  async function updateProfile(patch){
    Cloud.profile = await Cloud.api.updateProfile(patch);
    emit("profile");
    updateAccountUI();
  }
  Cloud.updateProfile = updateProfile;
  async function createProfile(pseudo){
    if(!C.validPseudo(pseudo)) throw new Error("profiles_pseudo_check");
    Cloud.profile = await Cloud.api.createProfile(pseudo);
    window.track?.("profile_created");
    emit("profile");
    updateAccountUI();
  }
  Cloud.createProfile = createProfile;
  Cloud.shareUrl = () => Cloud.profile ? `${siteUrl}#u/${Cloud.profile.share_token}` : "";
  function randomToken(){
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, "0")).join("");
  }

  /* ---------------- Interface : bouton et fenêtre « Mon compte » ---------------- */
  function updateAccountUI(){
    if(!accountBtn) return;
    accountBtn.hidden = false;
    const u = Cloud.user;
    const name = Cloud.profile?.pseudo || (u?.email ? u.email.split("@")[0] : "Compte");
    accountBtn.textContent = u ? "👤 " + name + (status === "error" ? " ⚠" : "") : "Se connecter";
    accountBtn.title = u ? (status === "error" ? "Synchronisation impossible pour le moment" : "Connecté : " + (u.email || "")) : "Se connecter pour sauvegarder en ligne et échanger";
  }

  const VIS = [["private", "Privé", "personne ne voit tes listes (sauf avec ton lien, s'il est activé)"],
               ["friends", "Amis", "tes amis voient tes listes et peuvent te proposer un échange"],
               ["public", "Public", "tous les utilisateurs peuvent te trouver comme partenaire d'échange"]];

  function profileHTML(){
    const p = Cloud.profile;
    if(!p) return `<h3>Profil d'échange</h3>
      <p>Choisis un pseudo pour partager tes doubles et tes cartes manquantes, et proposer des échanges. Ton e-mail n'est jamais montré.</p>
      <form class="row" id="pfCreate"><input class="field" id="pfPseudo" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_\\-]{3,20}" placeholder="Pseudo (ex. Sacha_42)" aria-label="Pseudo" autocomplete="nickname">
        <button class="btn primary" type="submit">Créer mon profil</button></form>
      <p class="note">3 à 20 caractères : lettres sans accent, chiffres, - ou _. Évite ton vrai nom.</p>`;
    return `<h3>Profil d'échange</h3>
      <form class="row" id="pfRename"><label for="pfPseudo">Pseudo</label><input class="field" id="pfPseudo" value="${esc(p.pseudo)}" required minlength="3" maxlength="20" pattern="[A-Za-z0-9_\\-]{3,20}">
        <button class="btn" type="submit">Renommer</button></form>
      <p style="margin-top:10px"><b>Qui voit mes listes ?</b></p>
      <div style="display:grid;gap:4px">${VIS.map(([v, l, d]) => `<label style="display:flex;gap:8px;align-items:baseline;cursor:pointer"><input type="radio" name="pfVis" value="${v}"${p.visibility === v ? " checked" : ""}><span><b>${l}</b> <span class="note">— ${d}</span></span></label>`).join("")}</div>
      <label style="display:flex;gap:8px;align-items:center;margin-top:8px;cursor:pointer"><input type="checkbox" id="pfTrades"${p.accepts_trades ? " checked" : ""}> J'accepte les propositions d'échange</label>
      <label style="display:flex;gap:8px;align-items:center;margin-top:6px;cursor:pointer"><input type="checkbox" id="pfShare"${p.share_enabled ? " checked" : ""}> Partager mes listes avec un lien</label>
      ${p.share_enabled ? `<div class="row" style="margin-top:6px"><input class="field" id="pfLink" readonly value="${esc(Cloud.shareUrl())}" style="flex:1;min-width:200px" aria-label="Lien de partage">
        <button class="btn primary" type="button" id="pfCopy">Copier</button><button class="btn" type="button" id="pfNewLink" title="L'ancien lien ne marchera plus">Nouveau lien</button></div>
        <p class="note">Toute personne qui a ce lien voit ton pseudo, tes doubles et les cartes qu'il te manque.</p>` : ""}
      <p style="margin-top:10px">Mon code ami : <b style="font:700 15px var(--f-mono);letter-spacing:.08em">${esc(p.friend_code)}</b> <button class="btn" type="button" id="pfCode">Copier</button></p>`;
  }

  async function openAccountDialog(){
    const dlg = $("#dlg");
    const u = Cloud.user;
    if(!u){
      dlg.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
        <div class="dlg" style="grid-template-columns:minmax(0,1fr)"><div>
          <h2>Se connecter</h2>
          <p class="sub">Sauvegarde ta collection, retrouve-la sur tous tes appareils et échange avec d'autres collectionneurs.</p>
          <p>Entre ton e-mail : tu recevras un lien de connexion (sans mot de passe).</p>
          <form id="acForm" style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
            <input class="btn" style="flex:1;min-width:220px" type="email" id="acEmail" required placeholder="ton@email.fr" autocomplete="email">
            <button class="btn primary" type="submit">Recevoir le lien</button>
          </form>
          <p id="acMsg" class="sub" style="margin-top:10px" aria-live="polite"></p>
        </div></div>`;
      dlg.querySelector("#acForm").onsubmit = async (e) => {
        e.preventDefault();
        const email = dlg.querySelector("#acEmail").value.trim();
        if(!email) return;
        const msg = dlg.querySelector("#acMsg");
        msg.textContent = "Envoi en cours…";
        try{ await Cloud.api.signIn(email); msg.textContent = "Lien envoyé ! Vérifie ta boîte mail (et les spams)."; }
        catch(err){ msg.textContent = errText(err); }
      };
    } else {
      dlg.innerHTML = `<button type="button" class="close" aria-label="Fermer">×</button>
        <div class="dlg" style="grid-template-columns:minmax(0,1fr)"><div>
          <h2>Mon compte</h2>
          <p class="sub">Connecté : <b>${esc(u.email || "")}</b></p>
          <div id="acProfile">${profileHTML()}</div>
          <h3>Sauvegarde en ligne</h3>
          <p>Ta collection est sauvegardée en ligne et fusionnée carte par carte entre tes appareils. Une copie est gardée chaque jour (30 jours).</p>
          ${status === "error" ? `<p class="warnbox">La dernière synchronisation a échoué. Tes modifications restent sur cet appareil et seront envoyées dès que possible.</p>` : ""}
          <div class="row"><button class="btn" id="acSync">Synchroniser maintenant</button><button class="btn" id="acBackups">Voir les sauvegardes</button></div>
          <div id="acBackupList"></div>
          <h3>Compte</h3>
          <div class="row"><button class="btn" id="acOut">Se déconnecter</button><button class="btn" id="acDelete">Effacer mes données en ligne</button></div>
          <p id="acMsg" class="sub" style="margin-top:10px" aria-live="polite"></p>
        </div></div>`;
      bindAccount(dlg);
    }
    dlg.querySelector(".close").onclick = () => dlg.close();
    if(!dlg.open) dlg.showModal();
  }
  Cloud.openAccount = openAccountDialog;

  function bindAccount(dlg){
    const msg = t => { const m = dlg.querySelector("#acMsg"); if(m) m.textContent = t; };
    const run = async (fn, okText) => { try{ await fn(); if(okText) toast(okText); }catch(e){ msg(errText(e)); } };
    const reprofile = () => { dlg.querySelector("#acProfile").innerHTML = profileHTML(); bindProfile(); };
    function bindProfile(){
      const f = dlg.querySelector("#pfCreate");
      if(f) f.onsubmit = e => { e.preventDefault(); run(async () => { await createProfile(dlg.querySelector("#pfPseudo").value.trim()); reprofile(); }, "Profil créé ✓"); };
      const r = dlg.querySelector("#pfRename");
      if(r) r.onsubmit = e => { e.preventDefault(); run(async () => {
        const v = dlg.querySelector("#pfPseudo").value.trim();
        if(!C.validPseudo(v)) throw new Error("profiles_pseudo_check");
        await updateProfile({ pseudo: v }); reprofile(); }, "Pseudo modifié ✓"); };
      dlg.querySelectorAll('input[name="pfVis"]').forEach(x => x.onchange = () => run(async () => { await updateProfile({ visibility: x.value }); window.track?.("visibility_changed", { to: x.value }); reprofile(); }, "Visibilité enregistrée ✓"));
      const tr = dlg.querySelector("#pfTrades");
      if(tr) tr.onchange = () => run(() => updateProfile({ accepts_trades: tr.checked }), "Enregistré ✓");
      const sh = dlg.querySelector("#pfShare");
      if(sh) sh.onchange = () => run(async () => { await updateProfile({ share_enabled: sh.checked }); if(sh.checked) window.track?.("share_enabled"); reprofile(); }, sh.checked ? "Lien de partage activé" : "Lien de partage désactivé");
      const copy = (text, ok) => navigator.clipboard?.writeText(text).then(() => toast(ok), () => toast("Sélectionne le texte puis copie-le"));
      const cp = dlg.querySelector("#pfCopy"); if(cp) cp.onclick = () => copy(Cloud.shareUrl(), "Lien copié");
      const cc = dlg.querySelector("#pfCode"); if(cc) cc.onclick = () => copy(Cloud.profile.friend_code, "Code ami copié");
      const nl = dlg.querySelector("#pfNewLink");
      if(nl) nl.onclick = () => { if(confirm("Créer un nouveau lien ? L'ancien ne marchera plus.")) run(async () => { await updateProfile({ share_token: randomToken() }); reprofile(); }, "Nouveau lien créé"); };
    }
    bindProfile();
    dlg.querySelector("#acSync").onclick = () => run(sync, "À jour ✓");
    dlg.querySelector("#acOut").onclick = async () => { await Cloud.api.signOut(); dlg.close(); };
    dlg.querySelector("#acDelete").onclick = () => {
      if(!confirm("Effacer toutes tes données en ligne (collection sauvegardée, profil, listes, échanges) ? Ta collection reste sur cet appareil.")) return;
      run(async () => { await Cloud.api.deleteMyData(); Cloud.profile = null; emit("profile"); await Cloud.api.signOut(); dlg.close(); }, "Données en ligne effacées");
    };
    dlg.querySelector("#acBackups").onclick = () => run(async () => {
      const list = await Cloud.api.listBackups();
      const box = dlg.querySelector("#acBackupList");
      box.innerHTML = list.length ? `<ul class="people" style="margin-top:8px">${list.map(b => `<li><span class="who">${esc(new Date(b.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }))}</span>
          <button class="btn" data-restore="${esc(b.id)}">Restaurer</button></li>`).join("")}</ul>`
        : `<p class="note">Aucune sauvegarde pour l'instant (la première est faite à la prochaine modification).</p>`;
      box.querySelectorAll("[data-restore]").forEach(b => b.onclick = () => {
        if(!confirm("Remplacer ta collection actuelle par cette sauvegarde ? (La version actuelle sera elle-même sauvegardée.)")) return;
        run(async () => { const data = await Cloud.api.getBackup(b.dataset.restore); replaceCollection(data); await sync(); window.track?.("backup_restored"); }, "Sauvegarde restaurée ✓");
      });
    });
  }

  /* ---------------- Démarrage ---------------- */
  (async () => {
    try{
      if(testApi) Cloud.api = testApi;
      else{
        const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
        Cloud.api = supabaseApi(createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY,
          { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }));
      }
    }catch(e){
      console.warn("Supabase indisponible", e);
      if(accountBtn) accountBtn.hidden = true;
      Cloud.enabled = false; Cloud.ready = true; emit("ready");
      return;
    }
    accountBtn.addEventListener("click", openAccountDialog);
    try{ Cloud.user = await Cloud.api.session(); }catch(e){ Cloud.user = null; }
    updateAccountUI();
    if(Cloud.user){ await sync(); await loadProfile(); }
    Cloud.ready = true;
    emit("ready");

    Cloud.api.onAuth(async (event, user) => {
      const was = Cloud.user?.id;
      Cloud.user = user;
      updateAccountUI();
      if(event === "SIGNED_IN" && user && user.id !== was){ toast("Connecté ✓"); window.track?.("signin"); await sync(); await loadProfile(); emit("auth"); }
      else if(event === "SIGNED_OUT"){ Cloud.profile = null; Cloud.isAdmin = false; toast("Déconnecté"); emit("auth"); }
    });
  })();
})();
