/* Cardfolio — comptes, sauvegarde en ligne et profil d'échange (Supabase).
 *
 * Chargé après le script principal de index.html : utilise ses variables globales
 * (owned, items, custom, ownedMeta, wantPrefs, LS, onSyncedWrite, $, esc, toast…).
 *
 * Comptes : e-mail + mot de passe. L'inscription demande prénom, nom, date de naissance (privés)
 * et un pseudo (profil d'échange) ; un compte incomplet est complété à la connexion.
 *
 * Synchronisation automatique et continue : chaque modification locale est datée carte par carte
 * (js/core.js) et envoyée dans la seconde ; l'app vérifie aussi régulièrement si un autre appareil
 * a modifié la collection. Fusion carte par carte : chaque carte garde sa modification la plus récente.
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
    [/invalid login credentials/i, "E-mail ou mot de passe incorrect."],
    [/email not confirmed/i, "Adresse pas encore confirmée : clique sur le lien reçu par e-mail, puis connecte-toi."],
    [/already registered|already been registered|user_already_exists/i, "Un compte existe déjà avec cet e-mail : connecte-toi (ou « Mot de passe oublié »)."],
    [/password should be|weak_password|password.*(short|characters)/i, "Mot de passe trop faible : 8 caractères au moins."],
    [/same_password|different from the old/i, "Choisis un mot de passe différent de l'ancien."],
    [/rate limit|too many requests|over_email_send_rate/i, "Trop de tentatives : réessaie dans quelques minutes."],
    [/invalid birth date|account_details_birth_date/i, "Date de naissance invalide."],
    [/account_details_(first|last)_name/i, "Prénom et nom sont obligatoires (50 caractères au plus)."],
    [/signups? not allowed|signup_disabled/i, "Les inscriptions sont fermées pour le moment."],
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
    // Requête réseau échouée alors que l'appareil est bien en ligne : c'est le serveur
    // qui est injoignable (projet Supabase en pause, panne…), pas la connexion.
    if(hit && /internet/.test(hit[1]) && typeof navigator !== "undefined" && navigator.onLine !== false)
      return "Le serveur de sauvegarde est injoignable pour le moment. Réessaie plus tard (ta collection reste enregistrée sur cet appareil).";
    return hit ? hit[1] : "Erreur : " + m;
  }

  /* ---------------- Accès au serveur (Supabase) ---------------- */
  function supabaseApi(supa){
    const unwrap = ({ data, error }) => { if(error) throw new Error(error.message || String(error)); return data; };
    const uid = () => Cloud.user?.id;
    return {
      async session(){ const { data } = await supa.auth.getSession(); return data?.session?.user || null; },
      onAuth(cb){ supa.auth.onAuthStateChange((event, s) => cb(event, s?.user || null)); },
      async signIn(email, password){ return unwrap(await supa.auth.signInWithPassword({ email, password }))?.user || null; },
      async signUp(email, password, details){
        const data = unwrap(await supa.auth.signUp({ email, password, options: { emailRedirectTo: siteUrl, data: details } }));
        // Adresse déjà inscrite (avec confirmation par e-mail) : Supabase renvoie un compte sans identité
        if(data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) throw new Error("User already registered");
        return { user: data?.session ? data.user : null, confirm: !data?.session };
      },
      async resetPassword(email){ unwrap(await supa.auth.resetPasswordForEmail(email, { redirectTo: siteUrl })); },
      async updatePassword(password){ unwrap(await supa.auth.updateUser({ password })); },
      // « Se déconnecter » : CET appareil (portée locale — la session est retirée de l'appareil avant la requête,
      // sans dépendre du réseau). Avant, portée globale par défaut : se déconnecter du téléphone déconnectait
      // l'ordinateur, et sans réseau la session restait alors que l'écran disait « Déconnecté » (avocat).
      // `partout` : tous les appareils (après « Effacer mes données en ligne »).
      // Partout refusé (réseau tombé après l'effacement…) : au moins CET appareil, sinon la session restait alors que
      // l'écran dit « Déconnecté » (relecteur)
      async signOut(opts){
        const partout = !!(opts && opts.partout);
        const r = await supa.auth.signOut({ scope: partout ? "global" : "local" });
        if(partout && r && r.error) await supa.auth.signOut({ scope: "local" });
      },
      async getDetails(){ return unwrap(await supa.from("account_details").select("first_name, last_name, birth_date").eq("user_id", uid()).maybeSingle()); },
      async saveDetails(d){
        return unwrap(await supa.from("account_details").upsert({ user_id: uid(), ...d, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
          .select("first_name, last_name, birth_date").single());
      },
      // Date de la dernière sauvegarde en ligne (petite requête, pour savoir s'il faut tout recharger)
      async collectionVersion(){ return unwrap(await supa.from("collections").select("v:data->updatedAt").eq("user_id", uid()).maybeSingle())?.v ?? null; },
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
      async logEvents(device, events, version){ unwrap(await supa.rpc("log_events", { p_device: device, p_events: C.wellFormed(events), p_version: version })); },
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
  // Forme commune de la collection en mémoire et de celle enregistrée sur l'appareil (diskCollection) :
  // une seule définition, pour que les deux ne divergent jamais.
  // Chaque classeur est une préférence à part (« binder:<id> ») : la fusion se fait classeur par classeur
  function collectionOf(owned, items, custom, ownedMeta, wantPrefs, binders){
    const prefs = { wantPrefs };
    for(const id of Object.keys(binders || {})) prefs["binder:" + id] = binders[id];
    return { owned, items, custom, ownedMeta, prefs };
  }
  function currentCollection(){ return collectionOf(owned, items, custom, ownedMeta, wantPrefs, binders); }
  let stamps = LS.get(STAMPS, null);
  if(!stamps){
    // Première ouverture avec la fusion carte par carte : les cartes existantes reçoivent la date de la dernière synchro
    const last = LS.get(CLOUD_META, {}).updatedAt;
    stamps = C.ensureStamps(currentCollection(), typeof last === "number" ? last : 1).stamps;
    LS.set(STAMPS, stamps);
  }
  let lastSnap = clone(currentCollection());
  let applying = false, pushTimer = 0, stampQueued = false, dirty = false, status = "idle";

  function diskCollection(){
    return collectionOf(LS.get("pk.owned", {}), LS.get("pk.items", {}), LS.get("pk.custom", {}),
      LS.get("pk.ownedMeta", {}), LS.get("pk.wantPrefs", {}), LS.get("pk.binders", {}));
  }
  // Enregistre les tampons. Si une donnée de la collection n'a pas pu s'écrire (stockage plein), on
  // n'enregistre pas de tampon neuf pour elle : au rechargement, la version du cloud (plus récente)
  // l'emporte au lieu d'être effacée par l'ancienne version restée sur l'appareil.
  function saveStamps(){
    if(LS.failed) LS.failed.healed = false;
    const s = LS.failed && LS.failed.size ? C.stampsToPersist(currentCollection(), diskCollection(), stamps, LS.get(STAMPS, {})) : stamps;
    LS.set(STAMPS, s);
  }
  function localDoc(){
    return { v: 2, ...clone(currentCollection()), stamps: clone(stamps), updatedAt: LS.get(CLOUD_META, {}).updatedAt || 0 };
  }
  // Import d'une sauvegarde : les entrées qu'il ajoute ou complète sont datées du fichier (C.importStamp),
  // pas de maintenant. À appeler juste AVANT d'écrire la collection importée.
  let dateImport = null;
  Cloud.importAt = date => {
    if(stampQueued) stampNow();   // une saisie déjà en attente garde sa propre date
    const t = typeof date === "number" ? date : Date.parse(date);
    dateImport = Number.isFinite(t) ? t : 1;
    // Aucune écriture synchronisée ne suit (rien d'importé) : la date ne doit pas dater la saisie suivante
    queueMicrotask(() => { if(!stampQueued) dateImport = null; });
  };
  // Date les changements locaux (appelé après chaque écriture d'une clé synchronisée)
  function stampNow(){
    stampQueued = false;
    const cur = currentCollection(), now = Date.now(), avant = dateImport != null ? { ...stamps } : null;
    const n = C.stampChanges(lastSnap, cur, stamps, now);
    if(avant){
      // Classeurs : leur propre règle (date de modification du classeur, voir prefStamp)
      for(const k of Object.keys(stamps)) if(stamps[k] === now && avant[k] !== now && !k.startsWith("#binder:")) stamps[k] = C.importStamp(avant[k], now, dateImport);
      dateImport = null;
    }
    lastSnap = clone(cur);
    if(n){
      saveStamps();
      const m = LS.get(CLOUD_META, {}); m.updatedAt = Date.now(); LS.set(CLOUD_META, m);
      dirty = true;
      if(Cloud.user && status !== "syncing" && status !== "offline") setStatus("pending");
      emit("local-change");
      schedulePush();
    } else if(LS.failed && LS.failed.healed){
      saveStamps();   // une donnée en échec vient enfin de s'écrire, sans autre changement : son tampon aussi
    }
  }
  onSyncedWrite = () => {
    if(applying || stampQueued) return;
    stampQueued = true;
    queueMicrotask(stampNow);     // plusieurs clés écrites d'affilée → un seul passage
  };

  function applyLocal(doc){
    applying = true;
    const before = { owned, items, binders, custom, wantPrefs };   // custom, wantPrefs : la fiche ouverte suit aussi
    const prev = onSyncedWrite; onSyncedWrite = null;
    try{
      owned = doc.owned || {}; items = doc.items || {}; custom = doc.custom || {}; ownedMeta = doc.ownedMeta || {};
      wantPrefs = (doc.prefs && doc.prefs.wantPrefs) || {};
      // Identifiants filtrés (pas de « __proto__ »), classeur rangé sous son propre identifiant
      if(window.CardfolioBinder) binders = CardfolioBinder.fromPrefs(doc.prefs);
      LS.set("pk.owned", owned); LS.set("pk.items", items); LS.set("pk.custom", custom);
      LS.set("pk.ownedMeta", ownedMeta); LS.set("pk.wantPrefs", wantPrefs); LS.set("pk.binders", binders);
      stamps = doc.stamps || {}; saveStamps();
      const m = LS.get(CLOUD_META, {}); m.updatedAt = doc.updatedAt || Date.now(); LS.set(CLOUD_META, m);
      lastSnap = clone(currentCollection());
    } finally { onSyncedWrite = prev; applying = false; }
    if(typeof collectionReplaced === "function") collectionReplaced(before);   // purge des mémoires + rendu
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
  // Un autre onglet a écrit la collection (et ses tampons) : on reprend ses tampons et on repart de cet
  // état, sans rien dater ni envoyer — c'est cet autre onglet qui envoie ses propres changements.
  Cloud.reloadLocal = () => {
    stamps = LS.get(STAMPS, null) || stamps;
    lastSnap = clone(currentCollection());
    emit("local-change");
  };


  /* ---------------- Synchronisation automatique : récupérer, fusionner, renvoyer ----------------
   * - chaque modification est envoyée ~1 s après (plusieurs clics d'affilée → un seul envoi) ;
   * - toutes les 15 s (app visible), une petite requête vérifie si un autre appareil a modifié la collection ;
   * - au retour sur l'app, au retour de la connexion et en quittant l'app (modifications en attente) ;
   * - en cas d'échec, nouvel essai automatique (5 s, 10 s, 20 s… jusqu'à 1 min).
   * Hors connexion, tout reste enregistré sur l'appareil et part dès que possible. */
  const PUSH_DELAY = 1000, POLL_MS = 15000;
  let syncing = null, again = false, remoteStamp = null, failures = 0, retryTimer = 0;
  Cloud.lastSyncAt = 0;
  // Début de la lecture du cloud de la dernière synchro réussie : ce qui a été écrit avant y est forcément
  Cloud.lastSyncFrom = 0;
  // Données en ligne effacées depuis un autre appareil (« Effacer mes données en ligne ») : cet appareil, encore
  // connecté, renvoyait toute sa collection au prochain envoi (architecte, reproduit). Repère local
  // `enLigne` = « une collection existait en ligne pour ce compte » ; si elle a disparu, rien n'est envoyé et
  // l'appareil se déconnecte. Se reconnecter par le formulaire (geste volontaire) la remet en ligne.
  // Le repère n'est oublié QUE par une connexion au formulaire : une session qui survit (autre onglet, déconnexion
  // ratée, page rechargée) doit continuer à refuser d'envoyer (relecteur). `effacement` : aucune synchro pendant
  // « Effacer mes données en ligne » (elle renverrait la collection, ou se croirait effacée ailleurs).
  let effaceAilleurs = false, effacement = false;
  async function sync(){
    if(!Cloud.user || effacement) return;
    if(stampQueued) stampNow();
    if(syncing){ again = true; return syncing; }
    clearTimeout(pushTimer); clearTimeout(retryTimer);
    if(navigator.onLine === false){ setStatus("offline"); return; }
    setStatus("syncing");
    syncing = (async () => {
      const debutLecture = Date.now();
      try{
        const remote = await Cloud.api.loadCollection();
        if(!remote && LS.get(CLOUD_META, {}).enLigne === Cloud.user.id){
          // Sans session valide, la lecture rend « rien » sans erreur : ce n'est pas un effacement
          const s = await Cloud.api.session();
          if(!s || s.id !== Cloud.user.id) throw new Error("session perdue");
          effaceAilleurs = true;
          return;
        }
        // Une collection existe en ligne pour ce compte (même si l'envoi qui suit échoue)
        if(remote){ const m = LS.get(CLOUD_META, {}); if(m.enLigne !== Cloud.user.id){ m.enLigne = Cloud.user.id; LS.set(CLOUD_META, m); } }
        dirty = false;              // une modification faite pendant l'envoi le remettra à true (et relancera un envoi)
        // Première synchro après une connexion PAR LE FORMULAIRE, sur un appareil qui n'a jamais fusionné
        // avec ce compte : le compte l'emporte sur ce qui a été saisi avant de se connecter
        // (C.yieldToAccount) ; les ajouts de l'appareil restent. Jamais ailleurs : un appareil déjà en
        // service (session retrouvée, jeton renouvelé…) garde ses modifications en attente.
        const uid = Cloud.user.id, meta = LS.get(CLOUD_META, {});
        const cede = meta.cede === true && meta.syncedWith !== uid;
        const local = cede && remote ? C.yieldToAccount(localDoc(), remote) : localDoc();
        // Texte mal formé (demi-emoji, nul) réparé AVANT l'envoi : PostgreSQL refuserait tout le document, à chaque
        // essai. La réparation est enregistrée ici aussi (applyLocal), à l'identique sur chaque appareil.
        const merged = C.wellFormed(remote ? C.mergeCollections(local, remote) : local);
        if(!C.sameContent(merged, local)) applyLocal(merged);
        // Fusion appliquée : cet appareil connaît désormais ce compte (même si l'envoi qui suit échoue —
        // sinon une saisie faite entre-temps céderait au compte au nouvel essai)
        { const m = LS.get(CLOUD_META, {}); if(m.syncedWith !== uid || "cede" in m){ m.syncedWith = uid; delete m.cede; LS.set(CLOUD_META, m); } }
        if(!remote || !C.sameContent(merged, remote)){
          const doc = { v: 2, ...merged, legacy: undefined, updatedAt: Date.now() };
          await Cloud.api.saveCollection(doc);
          remoteStamp = doc.updatedAt;
        } else remoteStamp = remote.updatedAt ?? null;
        { const m = LS.get(CLOUD_META, {}); if(m.enLigne !== uid){ m.enLigne = uid; LS.set(CLOUD_META, m); } }
        failures = 0;
        Cloud.lastSyncAt = Date.now();
        Cloud.lastSyncFrom = debutLecture;
        setStatus(dirty ? "pending" : "ok");
      }catch(e){
        console.warn("synchro", e);
        dirty = true;
        failures++;
        setStatus(navigator.onLine === false ? "offline" : "error");
        clearTimeout(retryTimer);
        retryTimer = setTimeout(sync, Math.min(60000, 5000 * 2 ** (failures - 1)));
      }
    })();
    await syncing;
    syncing = null;
    // Hors de la synchro (signOut en relancerait une) : déconnexion sans rien envoyer, message qui reste
    if(effaceAilleurs){ effaceAilleurs = false; again = false; await effaceDepuisAilleurs(); return; }
    if(again){ again = false; await sync(); }
  }
  async function effaceDepuisAilleurs(){
    dirty = false; stampQueued = false; clearTimeout(pushTimer);   // rien ne doit repartir (le repère reste)
    if(dlg.open) dlg.close();
    signedOut();
    try{ await Cloud.api.signOut(); }catch(e){ console.warn(e); }
    alert("Tes données en ligne ont été effacées (depuis cet appareil ou un autre). Tu es déconnecté ; ta collection reste sur cet appareil. Pour la remettre en ligne, reconnecte-toi.");
  }
  Cloud.sync = sync;
  function schedulePush(){
    if(!Cloud.user || applying) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(sync, PUSH_DELAY);
  }
  // Un autre appareil a-t-il modifié la collection ? (ne télécharge la collection que si c'est le cas)
  async function checkRemote(){
    if(!Cloud.user || syncing || navigator.onLine === false) return;
    if(dirty) return sync();
    try{
      const v = await Cloud.api.collectionVersion();
      if(v !== remoteStamp) await sync();
    }catch(e){ /* réessayé au prochain passage */ }
  }
  Cloud.checkRemote = checkRemote;
  setInterval(() => { if(document.visibilityState === "visible") checkRemote(); }, POLL_MS);
  document.addEventListener("visibilitychange", () => {
    if(!Cloud.user) return;
    if(document.visibilityState === "visible") sync();
    else if(dirty || stampQueued) sync();          // on quitte l'app : envoyer tout de suite ce qui attend
  });
  window.addEventListener("pagehide", () => { if(Cloud.user && (dirty || stampQueued)) sync(); });
  window.addEventListener("online", () => { if(Cloud.user) sync(); });
  window.addEventListener("offline", () => { if(Cloud.user) setStatus("offline"); });

  const STATUS = {
    idle:    ["", ""],
    syncing: ["⟳", "Sauvegarde en cours…"],
    pending: ["⟳", "Sauvegarde en cours…"],
    ok:      ["✓", "Collection sauvegardée en ligne"],
    offline: ["⏸", "Hors connexion : tes modifications sont gardées sur cet appareil et seront envoyées au retour de la connexion"],
    error:   ["⚠", "Sauvegarde momentanément impossible : nouvel essai automatique"],
  };
  function setStatus(s){ status = s; updateAccountUI(); }
  function statusText(){
    const [, text] = STATUS[status] || STATUS.idle;
    if(status === "ok" && Cloud.lastSyncAt){
      return text + " · " + new Date(Cloud.lastSyncAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    }
    return text;
  }
  Cloud.syncStatus = () => status;

  /* ---------------- Informations personnelles et profil ---------------- */
  // undefined = inconnu (serveur injoignable) ; null = pas encore renseigné
  Cloud.details = undefined;
  async function loadProfile(){
    // Un échec ne vaut pas « pas de profil » : ce qu'on savait déjà est gardé, et le profil sera redemandé
    // (relireProfil) — avant, un serveur injoignable faisait réclamer un pseudo à qui en avait un.
    const uid = Cloud.user?.id;
    try{
      const p = Cloud.user ? await Cloud.api.getProfile() : null;
      if(Cloud.user?.id === uid){ Cloud.profile = p; Cloud.profileKnown = true; }   // réponse tardive d'un autre compte : ignorée
    }
    catch(e){ console.warn("profil", e); }
    try{ Cloud.details = Cloud.user ? await Cloud.api.getDetails() : null; }
    catch(e){ console.warn("informations", e); Cloud.details = undefined; }
    try{ Cloud.isAdmin = Cloud.user ? await Cloud.api.isAdmin() : false; }
    catch(e){ Cloud.isAdmin = false; }
    emit("profile");
    updateAccountUI();
  }
  Cloud.loadProfile = loadProfile;
  // Profil pas encore lu (serveur injoignable) : nouvel essai au retour du réseau, sur l'app, ou à l'ouverture
  // d'un écran qui en a besoin. Un seul à la fois ; ignoré si l'utilisateur a changé entre-temps.
  let relecture = null;
  function relireProfil(){
    if(!Cloud.user || Cloud.profileKnown || relecture || navigator.onLine === false) return relecture;
    const uid = Cloud.user.id;
    relecture = (async () => {
      try{
        const p = await Cloud.api.getProfile();
        if(Cloud.user?.id !== uid || Cloud.profileKnown) return;
        Cloud.profile = p; Cloud.profileKnown = true;
        emit("profile");
        emit("profile-revenu");   // pages partenaire / partagée : redessinées (elles disaient « ne se charge pas »)
        updateAccountUI();
      }catch(e){ /* nouvel essai au prochain signal */ }
      finally{ relecture = null; }
    })();
    return relecture;
  }
  Cloud.relireProfil = relireProfil;
  window.addEventListener("online", relireProfil);
  document.addEventListener("visibilitychange", () => { if(document.visibilityState === "visible") relireProfil(); });
  async function updateProfile(patch){
    Cloud.profile = await Cloud.api.updateProfile(patch);
    emit("profile");
    updateAccountUI();
  }
  Cloud.updateProfile = updateProfile;
  async function createProfile(pseudo){
    if(!C.validPseudo(pseudo)) throw new Error("profiles_pseudo_check");
    Cloud.profile = await Cloud.api.createProfile(pseudo);
    Cloud.profileKnown = true;
    window.track?.("profile_created");
    emit("profile");
    updateAccountUI();
  }
  Cloud.createProfile = createProfile;
  async function saveDetails(d){
    const err = detailsError(d);
    if(err) throw new Error(err);
    Cloud.details = await Cloud.api.saveDetails(d);
    updateAccountUI();
  }
  Cloud.shareUrl = () => Cloud.profile ? `${siteUrl}#u/${Cloud.profile.share_token}` : "";
  function randomToken(){
    const a = new Uint8Array(16); crypto.getRandomValues(a);
    return [...a].map(b => b.toString(16).padStart(2, "0")).join("");
  }
  // Jour du téléphone, comme le reste de l'app (le jour UTC laissait passer « demain » à l'ouest de Greenwich). Le
  // serveur compare encore à SON jour (`current_date`, supabase-setup.sql) : né « aujourd'hui » au petit matin à l'est
  // de Greenwich reste refusé par lui, avec le même message — cas théorique, laissé tel quel (relecteur)
  const today = () => C.localDay();
  // Message d'erreur (texte affiché tel quel) ou "" si tout est bon
  function detailsError(d){
    if(!d.first_name || d.first_name.length > 50) return "Indique ton prénom (50 caractères au plus).";
    if(!d.last_name || d.last_name.length > 50) return "Indique ton nom (50 caractères au plus).";
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d.birth_date || "") || isNaN(Date.parse(d.birth_date))) return "Indique ta date de naissance.";
    if(d.birth_date < "1900-01-01" || d.birth_date > today()) return "Date de naissance invalide.";
    return "";
  }
  const readDetails = root => ({
    first_name: root.querySelector("[name=first_name]").value.trim(),
    last_name: root.querySelector("[name=last_name]").value.trim(),
    birth_date: root.querySelector("[name=birth_date]").value,
  });
  // Un compte doit avoir ses informations et un pseudo : sinon on les demande (une seule fois connu comme manquant)
  const needsCompletion = () => !!Cloud.user && (Cloud.details === null || (Cloud.profileKnown && !Cloud.profile));

  /* ---------------- Interface : bouton du compte et état de la sauvegarde ---------------- */
  function updateAccountUI(){
    if(!accountBtn) return;
    accountBtn.hidden = false;
    const u = Cloud.user;
    if(!u){
      accountBtn.textContent = "Se connecter";
      accountBtn.title = "Se connecter pour sauvegarder en ligne et échanger";
    } else {
      const name = Cloud.profile?.pseudo || Cloud.details?.first_name || (u.email ? u.email.split("@")[0] : "Compte");
      const [icon] = STATUS[status] || STATUS.idle;
      accountBtn.innerHTML = `👤 ${esc(name)}${icon ? ` <span class="syncstate s-${status}" aria-hidden="true">${icon}</span>` : ""}`;
      accountBtn.title = (statusText() || "Mon compte") + (u.email ? "\nConnecté : " + u.email : "");
    }
    const line = $("#acSyncState");
    if(line){
      line.textContent = statusText() || "—";
      line.className = "syncline s-" + status;
      const retry = $("#acRetry"); if(retry) retry.hidden = status !== "error";
    }
  }

  const VIS = [["private", "Privé", "personne ne voit tes listes (sauf avec ton lien, s'il est activé)"],
               ["friends", "Amis", "tes amis voient tes listes et peuvent te proposer un échange"],
               ["public", "Public", "tous les utilisateurs peuvent te trouver comme partenaire d'échange"]];
  const PSEUDO_INPUT = `minlength="3" maxlength="20" pattern="[A-Za-z0-9_\\-]{3,20}"`;
  const PSEUDO_NOTE = `<p class="note">Pseudo : 3 à 20 caractères (lettres sans accent, chiffres, - ou _). C'est le seul nom visible des autres collectionneurs : évite ton vrai nom.</p>`;
  function detailsFields(d = {}){
    return `<div class="formgrid">
      <label>Prénom<input class="field" name="first_name" required maxlength="50" autocomplete="given-name" value="${esc(d.first_name || "")}"></label>
      <label>Nom<input class="field" name="last_name" required maxlength="50" autocomplete="family-name" value="${esc(d.last_name || "")}"></label>
      <label>Date de naissance<input class="field" name="birth_date" type="date" required min="1900-01-01" max="${today()}" autocomplete="bday" value="${esc(d.birth_date || "")}"></label>
    </div>`;
  }

  function profileHTML(){
    const p = Cloud.profile;
    if(!p && Cloud.user && !Cloud.profileKnown) return `<h3>Profil d'échange <span class="note">(visible des autres)</span></h3>
      <p data-injoignable>Ton profil ne se charge pas pour le moment. On réessaiera tout seul.</p>`;
    if(!p) return `<h3>Profil d'échange <span class="note">(visible des autres)</span></h3>
      <p>Choisis un pseudo pour partager tes doubles et tes cartes manquantes, et proposer des échanges. Ton e-mail, ton nom et ta date de naissance ne sont jamais montrés.</p>
      <form class="row" id="pfCreate"><input class="field" id="pfPseudo" required ${PSEUDO_INPUT} placeholder="Pseudo (ex. Sacha_42)" aria-label="Pseudo" autocomplete="nickname">
        <button class="btn primary" type="submit">Créer mon profil</button></form>
      ${PSEUDO_NOTE}`;
    return `<h3>Profil d'échange <span class="note">(visible des autres)</span></h3>
      <form class="row" id="pfRename"><label for="pfPseudo">Pseudo</label><input class="field" id="pfPseudo" value="${esc(p.pseudo)}" required ${PSEUDO_INPUT}>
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

  const dlg = $("#dlg");
  // Fenêtre qu'on ne peut pas fermer (profil à compléter) : ni Échap, ni clic à côté
  dlg.addEventListener("cancel", e => { if(dlg.dataset.locked) e.preventDefault(); });
  dlg.addEventListener("close", () => { delete dlg.dataset.locked; });
  function showDialog(html, { locked = false } = {}){
    delete dlg.dataset.card;   // la fenêtre n'est plus une fiche carte (voir collectionReplaced)
    if(locked) dlg.dataset.locked = "1"; else delete dlg.dataset.locked;
    dlg.innerHTML = (locked ? "" : `<button type="button" class="close" aria-label="Fermer">×</button>`)
      + `<div class="dlg" style="grid-template-columns:minmax(0,1fr)"><div>${html}<p id="acMsg" class="sub" style="margin-top:10px" aria-live="polite"></p></div></div>`;
    const x = dlg.querySelector(".close"); if(x) x.onclick = () => dlg.close();
    if(!dlg.open) dlg.showModal();
    return dlg;
  }
  // Le message naît en bas de la fenêtre : sur téléphone il tombait hors de l'écran, sous le bouton touché.
  // On l'amène à l'écran au plus près (le bouton reste visible juste au-dessus).
  const say = (t, erreur = false) => { const m = dlg.querySelector("#acMsg"); if(m){ m.classList.toggle("err", erreur); m.textContent = t; if(t) m.scrollIntoView({ block: "nearest" }); } };
  const sayErr = t => say(t, true);   // barre rouge : une erreur ne ressemble pas à « Lien envoyé ! »
  // Désactive le bouton pendant l'envoi et affiche l'erreur éventuelle (celle de l'essai précédent s'efface)
  async function busy(form, fn){
    const btn = form.querySelector("button[type=submit]");
    if(btn) btn.disabled = true;
    say("");
    try{ await fn(); }
    catch(e){ sayErr(errText(e)); }
    finally{ if(btn && btn.isConnected) btn.disabled = false; }
  }

  /* ---------- Connexion, inscription, mot de passe oublié ---------- */
  function openAuthDialog(mode = "login", email = ""){
    const tabs = `<div class="authtabs" role="tablist">
      <button type="button" role="tab" class="btn" data-mode="login" aria-selected="${mode === "login"}">Se connecter</button>
      <button type="button" role="tab" class="btn" data-mode="signup" aria-selected="${mode === "signup"}">Créer un compte</button></div>`;
    const emailField = `<label>E-mail<input class="field" type="email" name="email" required autocomplete="email" placeholder="ton@email.fr" value="${esc(email)}"></label>`;
    let html;
    if(mode === "signup"){
      html = `<h2>Créer un compte</h2>${tabs}
        <p class="sub">Sauvegarde ta collection en continu, retrouve-la sur tous tes appareils et échange avec d'autres collectionneurs.</p>
        <form id="authForm" class="authform" novalidate>
          <h3>Tes informations <span class="note">(privées, jamais montrées)</span></h3>
          ${detailsFields()}
          <h3>Ton profil d'échange <span class="note">(visible des autres)</span></h3>
          <label>Pseudo<input class="field" name="pseudo" required ${PSEUDO_INPUT} autocomplete="nickname" placeholder="ex. Sacha_42"></label>
          ${PSEUDO_NOTE}
          <h3>Connexion</h3>
          ${emailField}
          <label>Mot de passe<input class="field" type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="8 caractères au moins"></label>
          <label>Confirme le mot de passe<input class="field" type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
          <button class="btn primary" type="submit">Créer mon compte</button>
        </form>`;
    } else if(mode === "forgot"){
      html = `<h2>Mot de passe oublié</h2>
        <p class="sub">Entre ton e-mail : tu recevras un lien pour choisir un nouveau mot de passe.</p>
        <form id="authForm" class="authform">${emailField}<button class="btn primary" type="submit">Recevoir le lien</button></form>
        <p><button type="button" class="linkbtn" data-mode="login">← Retour à la connexion</button></p>`;
    } else {
      html = `<h2>Se connecter</h2>${tabs}
        <p class="sub">Retrouve ta collection, sauvegardée en continu sur tous tes appareils.</p>
        <form id="authForm" class="authform">
          ${emailField}
          <label>Mot de passe<input class="field" type="password" name="password" required autocomplete="current-password"></label>
          <button class="btn primary" type="submit">Se connecter</button>
        </form>
        <p><button type="button" class="linkbtn" data-mode="forgot">Mot de passe oublié ?</button></p>
        <p class="note">Tu te connectais avant avec un lien reçu par e-mail ? Utilise « Mot de passe oublié » pour choisir ton mot de passe.</p>`;
    }
    showDialog(html);
    dlg.querySelectorAll("[data-mode]").forEach(b => b.onclick = () =>
      openAuthDialog(b.dataset.mode, dlg.querySelector("[name=email]")?.value.trim() || email));
    const form = dlg.querySelector("#authForm");
    form.onsubmit = e => {
      e.preventDefault();
      const v = name => form.querySelector(`[name=${name}]`)?.value || "";
      const mail = v("email").trim();
      if(!/^\S+@\S+\.\S+$/.test(mail)) return sayErr("Indique une adresse e-mail valide.");
      busy(form, async () => {
        if(mode === "forgot"){
          await Cloud.api.resetPassword(mail);
          say("Lien envoyé ! Vérifie ta boîte mail (et les spams).");
        } else if(mode === "signup"){
          const details = readDetails(form);
          const pseudo = v("pseudo").trim();
          const err = detailsError(details) || (!C.validPseudo(pseudo) ? "Pseudo invalide : 3 à 20 caractères, lettres sans accent, chiffres, - ou _." : "")
            || (v("password").length < 8 ? "Mot de passe trop court : 8 caractères au moins." : "")
            || (v("password") !== v("password2") ? "Les deux mots de passe ne sont pas identiques." : "");
          if(err) return sayErr(err);
          say("Création du compte…");
          cederAuCompte();
          const res = await Cloud.api.signUp(mail, v("password"), { ...details, pseudo });
          window.track?.("signup");
          if(res.user){ dlg.close(); await signedIn(res.user); }
          else showDialog(`<h2>Confirme ton adresse e-mail</h2>
            <p>Ton compte est créé. Clique sur le lien envoyé à <b>${esc(mail)}</b> (pense aux spams) : tu seras connecté automatiquement.</p>
            <p><button type="button" class="btn" data-mode="login">J'ai confirmé : me connecter</button></p>`)
            .querySelector("[data-mode]").onclick = () => openAuthDialog("login", mail);
        } else {
          if(!v("password")) return sayErr("Indique ton mot de passe.");
          cederAuCompte();
          const user = await Cloud.api.signIn(mail, v("password"));
          dlg.close();
          await signedIn(user);
        }
      });
    };
    form.querySelector("input:not([value]), input[value='']")?.focus();
  }

  // Lien « mot de passe oublié » ouvert : choisir le nouveau mot de passe
  function openNewPasswordDialog(){
    showDialog(`<h2>Nouveau mot de passe</h2>
      <form id="pwForm" class="authform">
        <label>Nouveau mot de passe<input class="field" type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="8 caractères au moins"></label>
        <label>Confirme le mot de passe<input class="field" type="password" name="password2" required minlength="8" autocomplete="new-password"></label>
        <button class="btn primary" type="submit">Enregistrer</button>
      </form>`);
    const form = dlg.querySelector("#pwForm");
    form.onsubmit = e => {
      e.preventDefault();
      const a = form.password.value, b = form.password2.value;
      if(a.length < 8) return sayErr("Mot de passe trop court : 8 caractères au moins.");
      if(a !== b) return sayErr("Les deux mots de passe ne sont pas identiques.");
      busy(form, async () => { await Cloud.api.updatePassword(a); dlg.close(); toast("Mot de passe enregistré ✓"); requireCompletion(); });
    };
  }

  /* ---------- Compte incomplet : informations et pseudo demandés à la connexion ---------- */
  function requireCompletion(){
    if(!needsCompletion()) return;
    const needDetails = Cloud.details === null, needPseudo = Cloud.profileKnown && !Cloud.profile;
    showDialog(`<h2>Complète ton profil</h2>
      <p class="sub">Pour terminer la création de ton compte${Cloud.user.email ? ` (<b>${esc(Cloud.user.email)}</b>)` : ""}, il nous manque quelques informations.</p>
      <form id="cpForm" class="authform" novalidate>
        ${needDetails ? `<h3>Tes informations <span class="note">(privées, jamais montrées)</span></h3>${detailsFields()}` : ""}
        ${needPseudo ? `<h3>Ton profil d'échange <span class="note">(visible des autres)</span></h3>
          <label>Pseudo<input class="field" name="pseudo" required ${PSEUDO_INPUT} autocomplete="nickname" placeholder="ex. Sacha_42"></label>${PSEUDO_NOTE}` : ""}
        <div class="row"><button class="btn primary" type="submit">Enregistrer</button><button class="btn" type="button" id="cpOut">Se déconnecter</button></div>
      </form>`, { locked: true });
    const form = dlg.querySelector("#cpForm");
    dlg.querySelector("#cpOut").onclick = () => signOut();
    form.onsubmit = e => {
      e.preventDefault();
      const details = needDetails ? readDetails(form) : null;
      const pseudo = needPseudo ? form.pseudo.value.trim() : "";
      const err = (details && detailsError(details)) || (needPseudo && !C.validPseudo(pseudo) ? "Pseudo invalide : 3 à 20 caractères, lettres sans accent, chiffres, - ou _." : "");
      if(err) return sayErr(err);
      busy(form, async () => {
        if(details && Cloud.details === null) await saveDetails(details);
        if(needPseudo && !Cloud.profile) await createProfile(pseudo);
        dlg.close();
        toast("Profil enregistré ✓");
      });
    };
  }
  Cloud.requireCompletion = requireCompletion;

  /* ---------- « Mon compte » ---------- */
  function openAccountDialog(){
    const u = Cloud.user;
    if(!u) return openAuthDialog("login");
    if(needsCompletion()) return requireCompletion();
    showDialog(`<h2>Mon compte</h2>
      <p class="sub">Connecté : <b>${esc(u.email || "")}</b></p>
      <h3>Mes informations <span class="note">(privées, jamais montrées)</span></h3>
      ${Cloud.details === undefined ? `<p class="note">Informations indisponibles pour le moment.</p>` : `<form id="acDetails" novalidate>${detailsFields(Cloud.details || {})}
        <div class="row" style="margin-top:8px"><button class="btn" type="submit">Enregistrer</button></div></form>`}
      <div id="acProfile">${profileHTML()}</div>
      <h3>Sauvegarde en ligne</h3>
      <p>Ta collection est sauvegardée <b>automatiquement</b> à chaque modification et mise à jour en continu sur tous tes appareils (fusion carte par carte). Hors connexion, tes modifications restent sur l'appareil et partent dès le retour du réseau. Une copie est gardée chaque jour (30 jours).</p>
      <p class="row" style="align-items:center"><span id="acSyncState" class="syncline" aria-live="polite"></span>
        <button class="btn" id="acRetry" type="button" hidden>Réessayer maintenant</button></p>
      <div class="row"><button class="btn" id="acBackups">Voir les sauvegardes</button></div>
      <div id="acBackupList"></div>
      <h3>Compte</h3>
      <div class="row"><button class="btn" id="acPw">Changer mon mot de passe</button><button class="btn" id="acOut">Se déconnecter</button><button class="btn" id="acDelete">Effacer mes données en ligne</button></div>`);
    updateAccountUI();
    bindAccount();
  }
  Cloud.openAccount = openAccountDialog;

  function bindAccount(){
    const run = async (fn, okText) => { say(""); try{ await fn(); if(okText) toast(okText); }catch(e){ sayErr(errText(e)); } };
    // Réglages du profil : envoyés un par un, dans l'ordre des gestes. Après le dernier, réussi ou non, les cases
    // reviennent à ce qui est vraiment enregistré : « Privé » restait coché après un échec, listes toujours visibles.
    let file = Promise.resolve(), enAttente = 0;
    const recaler = () => {
      const p = Cloud.profile || {}, t = dlg.querySelector("#pfTrades"), s = dlg.querySelector("#pfShare");
      dlg.querySelectorAll('input[name="pfVis"]').forEach(x => { x.checked = x.value === p.visibility; });
      if(t) t.checked = !!p.accepts_trades;
      if(s) s.checked = !!p.share_enabled;
    };
    const regler = patch => {
      enAttente++;
      const envoi = file.then(() => updateProfile(patch)).finally(() => { if(!--enAttente) recaler(); });
      file = envoi.catch(() => {});
      return envoi;
    };
    const reprofile = () => { dlg.querySelector("#acProfile").innerHTML = profileHTML(); bindProfile(); };
    // Profil injoignable à l'ouverture : redemandé ; s'il revient, la zone est redessinée (elle ne contient
    // alors aucune saisie)
    const off = Cloud.on(t => { if(t === "profile" && dlg.open && dlg.querySelector("#acProfile [data-injoignable]")) reprofile(); });
    dlg.addEventListener("close", off, { once: true });
    relireProfil();
    function bindProfile(){
      const f = dlg.querySelector("#pfCreate");
      if(f) f.onsubmit = e => { e.preventDefault(); run(async () => { await createProfile(dlg.querySelector("#pfPseudo").value.trim()); reprofile(); }, "Profil créé ✓"); };
      const r = dlg.querySelector("#pfRename");
      if(r) r.onsubmit = e => { e.preventDefault(); run(async () => {
        const v = dlg.querySelector("#pfPseudo").value.trim();
        if(!C.validPseudo(v)) throw new Error("profiles_pseudo_check");
        await updateProfile({ pseudo: v }); reprofile(); }, "Pseudo modifié ✓"); };
      dlg.querySelectorAll('input[name="pfVis"]').forEach(x => x.onchange = () => run(async () => { await regler({ visibility: x.value }); window.track?.("visibility_changed", { to: x.value }); reprofile(); }, "Visibilité enregistrée ✓"));
      const tr = dlg.querySelector("#pfTrades");
      if(tr) tr.onchange = () => run(() => regler({ accepts_trades: tr.checked }), "Enregistré ✓");
      const sh = dlg.querySelector("#pfShare");
      if(sh) sh.onchange = () => run(async () => { await regler({ share_enabled: sh.checked }); if(sh.checked) window.track?.("share_enabled"); reprofile(); }, sh.checked ? "Lien de partage activé" : "Lien de partage désactivé");
      const copy = (text, ok) => navigator.clipboard?.writeText(text).then(() => toast(ok), () => toast("Sélectionne le texte puis copie-le"));
      const cp = dlg.querySelector("#pfCopy"); if(cp) cp.onclick = () => copy(Cloud.shareUrl(), "Lien copié");
      const cc = dlg.querySelector("#pfCode"); if(cc) cc.onclick = () => copy(Cloud.profile.friend_code, "Code ami copié");
      const nl = dlg.querySelector("#pfNewLink");
      if(nl) nl.onclick = () => { if(confirm("Créer un nouveau lien ? L'ancien ne marchera plus.")) run(async () => { await updateProfile({ share_token: randomToken() }); reprofile(); }, "Nouveau lien créé"); };
    }
    bindProfile();
    const df = dlg.querySelector("#acDetails");
    if(df) df.onsubmit = e => { e.preventDefault(); busy(df, async () => { await saveDetails(readDetails(df)); toast("Informations enregistrées ✓"); }); };
    dlg.querySelector("#acRetry").onclick = () => sync();
    dlg.querySelector("#acPw").onclick = openNewPasswordDialog;
    dlg.querySelector("#acOut").onclick = () => signOut();
    dlg.querySelector("#acDelete").onclick = () => {
      if(!confirm("Effacer toutes tes données en ligne (collection sauvegardée, informations, profil, listes, échanges) ? Ta collection reste sur tes appareils, mais ils ne seront plus synchronisés. Se reconnecter sur l'un d'eux la remet en ligne.")) return;
      run(async () => {
        effacement = true;   // plus aucune synchro ne démarre…
        try{
          while(syncing) await syncing.catch(() => {});   // …et celle en cours se termine avant l'effacement
          await Cloud.api.deleteMyData();
          // Rien ne repart en se déconnectant (avant : des modifications en attente recréaient la collection)
          dirty = false; stampQueued = false; clearTimeout(pushTimer); clearTimeout(retryTimer);
          // Données effacées : tous les appareils sont déconnectés (comme avant), aucun ne les renverra
          Cloud.profile = null; Cloud.details = null; emit("profile"); await signOut(true);
        } finally { effacement = false; }
      }, "Données en ligne effacées");
    };
    dlg.querySelector("#acBackups").onclick = () => run(async () => {
      const list = await Cloud.api.listBackups();
      const box = dlg.querySelector("#acBackupList");
      box.innerHTML = list.length ? `<ul class="people" style="margin-top:8px">${list.map(b => `<li><span class="who">${esc(new Date(b.created_at).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }))}</span>
          <button class="btn" data-restore="${esc(b.id)}">Restaurer</button></li>`).join("")}</ul>`
        : `<p class="note">Aucune sauvegarde pour l'instant (la première est faite à la prochaine modification).</p>`;
      box.querySelectorAll("[data-restore]").forEach(b => b.onclick = () => {
        const quand = b.closest("li")?.querySelector(".who")?.textContent || "";
        // Message exact : la version actuelle n'est copiée automatiquement que si la dernière copie a plus de 20 h
        if(!confirm(`Restaurer la sauvegarde du ${quand} ?\n\nCartes, quantités, prix perso et priorités reviennent à cette date, sur tous tes appareils : les ajouts faits depuis seront retirés.\nLes classeurs sauvegardés reprennent leur ancienne version (un classeur supprimé depuis revient) ; les autres sont gardés.\n\nPour pouvoir récupérer les cartes ajoutées depuis, exporte d'abord une sauvegarde (menu « Plus ») — les exemplaires en plus et les changements dans les classeurs ne reviendront pas.`)) return;
        run(async () => {
          const data = await Cloud.api.getBackup(b.dataset.restore);
          // Partir de la version la plus récente du compte : une synchro dont la LECTURE a commencé après
          // le clic (une synchro déjà en cours a pu lire avant). Sans elle, la restauration se calculait sur
          // une copie en retard et annonçait « restaurée ✓ » sans avoir restauré (ajouts d'un autre appareil
          // gardés, cartes de la sauvegarde retirées).
          const debut = Date.now();
          await sync();
          if(!(Cloud.lastSyncFrom >= debut)) await sync();
          if(!(Cloud.lastSyncFrom >= debut)) throw new Error("Impossible de lire ta collection en ligne : rien n'a été changé. Réessaie quand le réseau sera revenu.");
          const content = C.restoreContent(currentCollection(), data);
          if(!content) throw new Error("Cette sauvegarde est illisible : rien n'a été changé.");
          replaceCollection(content);
          // Même règle à l'envoi : une synchro lancée avant (relance « again ») a pu lire avant la restauration
          const envoi = Date.now();
          await sync();
          if(!(Cloud.lastSyncFrom >= envoi)) await sync();
          window.track?.("backup_restored");
          toast(Cloud.lastSyncFrom >= envoi ? "Sauvegarde restaurée ✓"
            : "Sauvegarde restaurée sur cet appareil : elle partira sur tes autres appareils au retour du réseau.", 5000);
        });
      });
    });
  }

  /* ---------------- Connexion / déconnexion ---------------- */
  let activeUser = null;
  // Connexion par le formulaire : la prochaine synchro (la première avec ce compte, si l'appareil ne l'a
  // jamais fusionné) cède au compte ce qui a été saisi avant (voir sync)
  // Le repère « en ligne » est oublié : se reconnecter est le geste qui remet la collection en ligne
  function cederAuCompte(){ const m = LS.get(CLOUD_META, {}); m.cede = true; delete m.enLigne; LS.set(CLOUD_META, m); }
  // Appelé une seule fois par connexion (formulaire, lien de confirmation, session déjà ouverte)
  async function signedIn(user, { quiet = false } = {}){
    if(!user) return;
    Cloud.user = user;
    if(activeUser === user.id){ updateAccountUI(); return; }
    activeUser = user.id;
    Cloud.profile = null; Cloud.profileKnown = false;   // celui d'un autre compte ne doit pas rester
    Cloud.lastSyncFrom = 0;   // la collection de CE compte n'a pas encore été lue (voir la publication des listes)
    status = "idle"; failures = 0; remoteStamp = null;
    updateAccountUI();
    if(!quiet){ toast("Connecté ✓"); window.track?.("signin"); }
    await sync();
    if(!Cloud.user) return;   // déconnecté par la synchro (données effacées ailleurs)
    await loadProfile();
    if(Cloud.ready) emit("auth");
    requireCompletion();
  }
  function signedOut(){
    if(activeUser === null && !Cloud.user) return;
    activeUser = null;
    Cloud.user = null; Cloud.profile = null; Cloud.details = undefined; Cloud.profileKnown = false; Cloud.isAdmin = false;
    clearTimeout(pushTimer); clearTimeout(retryTimer);
    status = "idle"; remoteStamp = null;
    updateAccountUI();
    toast("Déconnecté");
    emit("auth");
  }
  async function signOut(partout){
    // Dernier envoi des modifications en attente avant de couper la session
    if(dirty || stampQueued){ try{ await sync(); }catch(e){} }
    try{ await Cloud.api.signOut({ partout: partout === true }); }catch(e){ console.warn(e); }
    if(dlg.open) dlg.close();
    signedOut();
  }

  /* ---------------- Démarrage ---------------- */
  (async () => {
    // Lien « mot de passe oublié » : repéré avant que Supabase ne nettoie l'adresse
    const recovering = /type=recovery/.test(location.hash) || /type=recovery/.test(location.search);
    // Le lien « mot de passe oublié » est un geste volontaire, comme le formulaire : il oublie le repère « en ligne »
    // (sinon un appareil dont les données ont été effacées se déconnectait aussitôt, en boucle — relecteur)
    const oublierEnLigne = () => { const m = LS.get(CLOUD_META, {}); if("enLigne" in m){ delete m.enLigne; LS.set(CLOUD_META, m); } };
    if(recovering) oublierEnLigne();
    // Aucune synchro avant que TOUS les scripts de la page aient tourné : une collection reçue du cloud
    // avant le module des classeurs (js/binder.js, chargé après celui-ci) perdait ses classeurs en mémoire
    // mais gardait leurs tampons — et la synchro suivante les supprimait du cloud.
    if(document.readyState === "loading") await new Promise(r => document.addEventListener("DOMContentLoaded", r, { once: true }));
    try{
      // Module des classeurs absent (échec de chargement) : pas de synchro plutôt qu'une perte
      if(!window.CardfolioBinder) throw new Error("module des classeurs non chargé");
      if(testApi) Cloud.api = testApi;
      else{
        const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
        Cloud.api = supabaseApi(createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY,
          { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }));
      }
    }catch(e){
      console.warn("Synchro désactivée pour cette ouverture", e);
      if(accountBtn) accountBtn.hidden = true;
      Cloud.enabled = false; Cloud.ready = true; emit("ready");
      return;
    }
    accountBtn.addEventListener("click", openAccountDialog);
    let recoveryShown = false;
    const showRecovery = () => { if(!recoveryShown){ recoveryShown = true; openNewPasswordDialog(); } };
    Cloud.api.onAuth((event, user) => {
      if(event === "PASSWORD_RECOVERY"){ oublierEnLigne(); if(user) signedIn(user, { quiet: true }); showRecovery(); }
      else if(event === "SIGNED_IN" || event === "INITIAL_SESSION"){ if(user) signedIn(user, { quiet: !Cloud.ready || event === "INITIAL_SESSION" }); }
      else if(event === "SIGNED_OUT") signedOut();
      else if(user && Cloud.user && user.id === Cloud.user.id) Cloud.user = user;   // jeton renouvelé, e-mail modifié…
    });
    let user = null;
    try{ user = await Cloud.api.session(); }catch(e){ user = null; }
    updateAccountUI();
    if(user) await signedIn(user, { quiet: true });
    Cloud.ready = true;
    emit("ready");
    if(recovering && Cloud.user) showRecovery();
  })();
})();
