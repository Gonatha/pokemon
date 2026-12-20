// Faux serveur en mémoire qui reproduit les règles de supabase-setup.sql (testées à part dans tests/sql).
// Il permet de faire dialoguer plusieurs navigateurs (Alice, Bob…) dans les tests de bout en bout.
"use strict";
const crypto = require("node:crypto");

class FakeServer {
  constructor(){
    this.users = new Map();          // id → {id, email}
    this.collections = new Map();    // id → data
    this.backups = [];               // {id, user_id, data, created_at}
    this.profiles = new Map();       // id → profil
    this.details = new Map();        // id → {first_name, last_name, birth_date} (privé)
    this.passwords = new Map();      // email → mot de passe
    this.offers = new Map();         // id → [cartes]
    this.wants = new Map();
    this.friendships = [];           // {requester, addressee, status}
    this.blocks = [];
    this.reports = [];
    this.trades = [];
    this.calls = [];
    this.admins = new Set();
    this.events = [];
  }
  addUser(id, email, password = "secret-pass"){ this.users.set(id, { id, email }); this.passwords.set(email, password); return id; }
  setDetails(id, d){ this.details.set(id, { first_name: "Test", last_name: "Utilisateur", birth_date: "2000-01-01", ...d }); }
  // Profil d'échange (les comptes de test ont aussi leurs informations personnelles, comme après l'inscription)
  setProfile(id, p){
    if(!this.details.has(id)) this.setDetails(id, {});
    this.profiles.set(id, { user_id: id, visibility: "private", accepts_trades: true, share_enabled: false,
      share_token: crypto.randomBytes(16).toString("hex"), friend_code: crypto.randomBytes(4).toString("hex").toUpperCase(), ...p });
  }
  areFriends(a, b){ return this.friendships.some(f => f.status === "accepted" && ((f.requester === a && f.addressee === b) || (f.requester === b && f.addressee === a))); }
  isBlocked(a, b){ return this.blocks.some(x => (x.blocker === a && x.blocked === b) || (x.blocker === b && x.blocked === a)); }
  canSee(viewer, owner){
    if(viewer && viewer === owner) return true;
    const p = this.profiles.get(owner);
    return !!(viewer && p && !this.isBlocked(viewer, owner) && (p.visibility === "public" || (p.visibility === "friends" && this.areFriends(viewer, owner))));
  }
  lists(owner, viewer){
    const p = this.profiles.get(owner);
    return { profile: { user_id: owner, pseudo: p.pseudo, accepts_trades: p.accepts_trades, is_friend: this.areFriends(viewer, owner) },
      offers: this.offers.get(owner) || [], wants: this.wants.get(owner) || [] };
  }
  withPseudo(t, me){ const other = t.proposer === me ? t.recipient : t.proposer; return { ...t, partner_pseudo: this.profiles.get(other)?.pseudo }; }

  // Méthodes appelées par le navigateur (mêmes noms que l'objet api de js/cloud.js). `me` = utilisateur de la page.
  handle(me, method, args){
    this.calls.push({ me, method });
    const need = () => { if(!me) throw new Error("not authenticated"); };
    const needProfile = () => { need(); if(!this.profiles.has(me)) throw new Error("profile required"); };
    switch(method){
      case "session": return me ? this.users.get(me) : null;
      case "signIn": {
        const [email, password] = args;
        const user = [...this.users.values()].find(u => u.email === email);
        if(!user || this.passwords.get(email) !== password) throw new Error("Invalid login credentials");
        return user;
      }
      case "signUp": {
        const [email, password, d] = args;
        if([...this.users.values()].some(u => u.email === email)) throw new Error("User already registered");
        if(String(password).length < 6) throw new Error("Password should be at least 6 characters");
        const id = crypto.randomUUID();
        this.addUser(id, email, password);
        // Comme le déclencheur create_account_from_signup : informations + profil si le pseudo est libre
        this.setDetails(id, { first_name: d.first_name, last_name: d.last_name, birth_date: d.birth_date });
        if(![...this.profiles.values()].some(p => p.pseudo.toLowerCase() === String(d.pseudo).toLowerCase())) this.setProfile(id, { pseudo: d.pseudo });
        return { user: this.users.get(id), confirm: false };
      }
      case "resetPassword": return null;
      case "updatePassword": need(); this.passwords.set(this.users.get(me).email, args[0]); return null;
      case "signOut": return null;
      case "getDetails": need(); return this.details.get(me) || null;
      case "saveDetails": need(); this.details.set(me, { ...args[0] }); return this.details.get(me);
      case "collectionVersion": need(); return this.collections.get(me)?.updatedAt ?? null;
      case "loadCollection": need(); return this.collections.get(me) || null;
      case "saveCollection": need(); this.collections.set(me, JSON.parse(JSON.stringify(args[0]))); return null;
      case "listBackups": need(); return this.backups.filter(b => b.user_id === me).map(({ id, created_at }) => ({ id, created_at }));
      case "getBackup": need(); return this.backups.find(b => b.user_id === me && b.id === args[0]).data;
      case "getProfile": need(); return this.profiles.get(me) || null;
      case "createProfile": {
        need();
        const pseudo = args[0];
        if([...this.profiles.values()].some(p => p.pseudo.toLowerCase() === pseudo.toLowerCase())) throw new Error("duplicate key value violates unique constraint \"profiles_pseudo_lower\"");
        this.setProfile(me, { pseudo }); return this.profiles.get(me);
      }
      case "updateProfile": need(); Object.assign(this.profiles.get(me), args[0]); return this.profiles.get(me);
      case "publishLists": needProfile(); this.offers.set(me, args[0]); this.wants.set(me, args[1]); return null;
      case "getShared": {
        const owner = [...this.profiles.values()].find(p => p.share_enabled && p.share_token === args[0])?.user_id;
        if(!owner || (me && this.isBlocked(me, owner))) return null;
        return this.lists(owner, me);
      }
      case "getUserLists": need(); return this.canSee(me, args[0]) ? this.lists(args[0], me) : null;
      case "findMatches": {
        need();
        const myWants = new Set((this.wants.get(me) || []).map(w => w.card_id));
        const myOffers = new Set((this.offers.get(me) || []).map(o => o.card_id));
        return [...this.profiles.values()].filter(p => p.user_id !== me && p.accepts_trades && this.canSee(me, p.user_id)).map(p => ({
          user_id: p.user_id, pseudo: p.pseudo, is_friend: this.areFriends(me, p.user_id),
          they_have: (this.offers.get(p.user_id) || []).filter(o => myWants.has(o.card_id)).length,
          i_have: (this.wants.get(p.user_id) || []).filter(w => myOffers.has(w.card_id)).length,
        })).filter(m => m.they_have || m.i_have);
      }
      case "myFriends": need(); return this.friendships.filter(f => f.requester === me || f.addressee === me).map(f => {
        const other = f.requester === me ? f.addressee : f.requester;
        return { user_id: other, pseudo: this.profiles.get(other)?.pseudo, status: f.status, direction: f.requester === me ? "outgoing" : "incoming" };
      });
      case "requestFriend": {
        needProfile();
        const other = [...this.profiles.values()].find(p => p.friend_code === String(args[0]).trim().toUpperCase());
        if(!other || this.isBlocked(me, other.user_id)) throw new Error("unknown code");
        if(other.user_id === me) throw new Error("cannot befriend yourself");
        const rev = this.friendships.find(f => f.requester === other.user_id && f.addressee === me);
        if(rev){ rev.status = "accepted"; return { user_id: other.user_id, pseudo: other.pseudo, status: "accepted" }; }
        if(!this.friendships.some(f => f.requester === me && f.addressee === other.user_id)) this.friendships.push({ requester: me, addressee: other.user_id, status: "pending" });
        return { user_id: other.user_id, pseudo: other.pseudo, status: "pending" };
      }
      case "respondFriend": {
        const f = this.friendships.find(f => f.requester === args[0] && f.addressee === me);
        if(!f) throw new Error("no pending request");
        if(args[1]) f.status = "accepted"; else this.friendships.splice(this.friendships.indexOf(f), 1);
        return null;
      }
      case "removeFriend": this.friendships = this.friendships.filter(f => !((f.requester === me && f.addressee === args[0]) || (f.requester === args[0] && f.addressee === me))); return null;
      case "blockUser":
        this.blocks.push({ blocker: me, blocked: args[0] });
        this.friendships = this.friendships.filter(f => !((f.requester === me && f.addressee === args[0]) || (f.requester === args[0] && f.addressee === me)));
        this.trades.forEach(t => { if(["pending", "accepted"].includes(t.status) && [t.proposer, t.recipient].includes(args[0]) && [t.proposer, t.recipient].includes(me)) t.status = "cancelled"; });
        return null;
      case "report": this.reports.push({ reporter: me, reported: args[0], reason: args[1] }); return null;
      case "myTrades": need(); return this.trades.filter(t => t.proposer === me || t.recipient === me).map(t => this.withPseudo(t, me)).reverse();
      case "proposeTrade": {
        needProfile();
        const [to, give, receive, parent, token] = args;
        if(!to || to === me) throw new Error("invalid recipient");
        if(this.isBlocked(me, to)) throw new Error("recipient unavailable");
        const p = this.profiles.get(to);
        if(!p || !p.accepts_trades) throw new Error("recipient does not accept trades");
        if(!give.length && !receive.length) throw new Error("empty trade");
        let par = null;
        if(parent){
          par = this.trades.find(t => t.id === parent);
          if(!par || par.status !== "pending" || par.recipient !== me || par.proposer !== to) throw new Error("cannot counter this trade");
        } else if(!(this.canSee(me, to) || (p.share_enabled && p.share_token === token))) throw new Error("recipient unavailable");
        const has = (u, id) => (this.offers.get(u) || []).some(o => o.card_id === id);
        if(give.some(c => !has(me, c.card_id))) throw new Error("card not in your trade list");
        if(receive.some(c => !has(to, c.card_id))) throw new Error("card not in their trade list");
        const t = { id: crypto.randomUUID(), proposer: me, recipient: to, give, receive, status: "pending", parent_id: parent || null,
          proposer_done: false, recipient_done: false, proposer_applied: false, recipient_applied: false,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        this.trades.push(t);
        if(par) par.status = "countered";
        return t.id;
      }
      case "respondTrade": {
        const [id, action] = args;
        const t = this.trades.find(x => x.id === id);
        if(!t || ![t.proposer, t.recipient].includes(me)) throw new Error("trade not found");
        const isP = me === t.proposer, isR = me === t.recipient;
        if(action === "accept" && isR && t.status === "pending") t.status = "accepted";
        else if(action === "decline" && isR && t.status === "pending") t.status = "declined";
        else if(action === "cancel" && ((isP && t.status === "pending") || t.status === "accepted")) t.status = "cancelled";
        else if(action === "done" && t.status === "accepted"){
          if(isP) t.proposer_done = true; else t.recipient_done = true;
          if(t.proposer_done && t.recipient_done) t.status = "completed";
        } else if(action === "applied" && t.status === "completed" && !(isP ? t.proposer_applied : t.recipient_applied)){
          if(isP) t.proposer_applied = true; else t.recipient_applied = true;
        } else throw new Error(`action ${action} not allowed in status ${t.status}`);
        t.updated_at = new Date().toISOString();
        return t;
      }
      case "deleteMyAccount":
        need();
        this.handle(me, "deleteMyData", []);
        this.friendships = this.friendships.filter(f => f.requester !== me && f.addressee !== me);
        this.blocks = this.blocks.filter(b => b.blocker !== me && b.blocked !== me);
        this.reports = this.reports.filter(r => r.reporter !== me && r.reported !== me);
        this.backups = this.backups.filter(b => b.user_id !== me);
        this.passwords.delete(this.users.get(me)?.email);
        this.users.delete(me);
        this.admins.delete(me);
        return null;
      case "deleteMyData":
        this.collections.delete(me); this.profiles.delete(me); this.details.delete(me); this.offers.delete(me); this.wants.delete(me);
        this.trades = this.trades.filter(t => t.proposer !== me && t.recipient !== me);
        return null;
      case "logEvents": {
        const [device, events, version] = args;
        if(!/^[a-z0-9]{16,40}$/.test(device)) throw new Error("invalid events");
        for(const e of events) this.events.push({ id: this.events.length + 1, created_at: e.at, name: e.name, device_id: device, user_id: me, props: e.props, app_version: version });
        return events.length;
      }
      case "isAdmin": return !!me && this.admins.has(me);
      case "adminDashboard": case "adminReports": case "adminResolveReport": case "adminEvents": {
        if(!me || !this.admins.has(me)) throw new Error("admin only");
        if(method === "adminReports") return this.reports.map((r, i) => ({ id: i + 1, created_at: new Date().toISOString(), reporter: this.profiles.get(r.reporter)?.pseudo,
          reported: this.profiles.get(r.reported)?.pseudo, reported_id: r.reported, reason: r.reason, trade_id: null, status: r.status || "open" })).filter(r => !args[0] || r.status === args[0]);
        if(method === "adminResolveReport"){ this.reports[args[0] - 1].status = args[1]; return null; }
        if(method === "adminEvents") return this.events.filter(e => !args[0] || e.name === args[0]).slice(-(args[1] || 100)).reverse()
          .map(e => ({ id: e.id, created_at: e.created_at, name: e.name, device: e.device_id.slice(0, 6), pseudo: this.profiles.get(e.user_id)?.pseudo || null, props: e.props, app_version: e.app_version }));
        // Version simplifiée de admin_dashboard (le calcul réel est testé dans tests/sql)
        const days = args[0] || 30, now = Date.now(), from = now - days * 864e5;
        const cur = this.events.filter(e => Date.parse(e.created_at) >= from);
        const uniq = (list, k) => new Set(list.map(x => x[k]).filter(Boolean)).size;
        const daily = Array.from({ length: days }, (_, i) => {
          const d = new Date(now - (days - 1 - i) * 864e5).toISOString().slice(0, 10);
          const of = cur.filter(e => e.created_at.slice(0, 10) === d);
          return { day: d, devices: uniq(of, "device_id"), users: uniq(of, "user_id") };
        });
        const count = st => this.trades.filter(t => st.includes(t.status)).length;
        const byName = {};
        cur.forEach(e => { if(e.name !== "app_open" && e.name !== "error"){ (byName[e.name] ||= { name: e.name, count: 0, dv: new Set() }).count++; byName[e.name].dv.add(e.device_id); } });
        const prof = [...this.profiles.values()];
        return {
          period: { days, from: new Date(from).toISOString(), to: new Date(now).toISOString() },
          active: { devices: uniq(cur, "device_id"), devices_prev: 0, users: uniq(cur, "user_id"), users_prev: 0, dau_avg: 1, retention_w1: null },
          daily,
          accounts: { total: this.users.size, new: this.users.size, new_prev: 0, profiles: prof.length,
            private: prof.filter(p => p.visibility === "private").length, friends: prof.filter(p => p.visibility === "friends").length,
            public: prof.filter(p => p.visibility === "public").length, share_enabled: prof.filter(p => p.share_enabled).length,
            friendships: this.friendships.filter(f => f.status === "accepted").length },
          collections: { count: this.collections.size, cards: 0, avg_cards: 0 },
          lists: { traders: this.offers.size, offers: 0, wants: 0 },
          trades: { proposed: this.trades.length, proposed_prev: 0, accepted: count(["accepted", "completed"]), completed: count(["completed"]),
            declined: count(["declined"]), cancelled: count(["cancelled"]), countered: count(["countered"]), pending_now: count(["pending"]),
            accept_rate: null, completion_rate: null, median_hours: null, value: 0, cards: 0 },
          features: Object.values(byName).map(f => ({ name: f.name, count: f.count, devices: f.dv.size })).sort((a, b) => b.count - a.count),
          top_sets: [],
          errors: { count: cur.filter(e => e.name === "error").length, top: [] },
          moderation: { reports_open: this.reports.filter(r => (r.status || "open") === "open").length, blocks: this.blocks.length },
        };
      }
      default: throw new Error("méthode inconnue : " + method);
    }
  }
}
module.exports = { FakeServer };
