/* auth.js - Login for both modes.
   - Local demo mode (config.js empty): accounts live in this browser. Not secure.
   - Supabase mode (config.js filled): real accounts, passwords handled by Supabase.
   The pages only use: signUp, logIn, logOut, currentUser, requireLogin, redirectIfLoggedIn,
   plus ready (a promise), remote (true/false), client and error. */
const Auth = (() => {
  const remote = !!(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
  const SUPABASE_JS = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js";
  const normalize = (email) => email.trim().toLowerCase();
  const self = { remote, client: null, error: null };

  /* ---------- Supabase mode ---------- */
  let session = null;
  const toUser = (s) => (s && s.user ? {
    id: s.user.id, email: s.user.email,
    name: (s.user.user_metadata && s.user.user_metadata.name) || s.user.email.split("@")[0],
  } : null);
  const loadScript = (src) => new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = src; el.onload = resolve; el.onerror = () => reject(new Error("Could not load the Supabase library. Check your internet connection."));
    document.head.appendChild(el);
  });

  self.ready = remote ? (async () => {
    await loadScript(SUPABASE_JS);
    self.client = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);
    const { data } = await self.client.auth.getSession();
    session = data.session;
    self.client.auth.onAuthStateChange((_event, s) => { session = s; });
  })().catch((e) => { self.error = e; }) : Promise.resolve();

  /* ---------- Local demo mode ---------- */
  const USERS = "sb_users", SESSION = "sb_session";
  const read = (store, key) => { try { return JSON.parse(store.getItem(key)); } catch (e) { return null; } };
  const write = (store, key, v) => { try { store.setItem(key, JSON.stringify(v)); } catch (e) {} };
  const users = () => read(localStorage, USERS) || [];
  async function hash(text) {
    if (!(window.crypto && crypto.subtle)) return "plain:" + text;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function ensureDemo() {
    const d = CONFIG.demoUser;
    if (users().some((u) => u.email === d.email)) return;
    write(localStorage, USERS, [...users(), { name: d.name, email: d.email, pass: await hash(d.password) }]);
  }

  /* ---------- Public methods ---------- */
  self.signUp = async function ({ name, email, password }) {
    if (remote) {
      await self.ready; if (self.error) return { ok: false, field: "email", error: self.error.message };
      const { data, error } = await self.client.auth.signUp({ email: normalize(email), password, options: { data: { name: name.trim() } } });
      if (error) return { ok: false, field: /registered|exists/i.test(error.message) ? "email" : "password", error: error.message };
      if (!data.session) return { ok: true, needsConfirm: true }; // email confirmation is switched on in Supabase
      session = data.session;
      return { ok: true, user: toUser(session) };
    }
    await ensureDemo();
    email = normalize(email);
    if (users().some((u) => u.email === email)) return { ok: false, field: "email", error: "An account with this email already exists. Log in instead." };
    write(localStorage, USERS, [...users(), { name: name.trim(), email, pass: await hash(password) }]);
    return self.logIn({ email, password, remember: true });
  };

  self.logIn = async function ({ email, password, remember }) {
    if (remote) {
      await self.ready; if (self.error) return { ok: false, field: "password", error: self.error.message };
      const { data, error } = await self.client.auth.signInWithPassword({ email: normalize(email), password });
      if (error) {
        if (/not confirmed/i.test(error.message)) return { ok: false, field: "email", error: "Confirm your email first. Check your inbox for the link." };
        return { ok: false, field: "password", error: "Email or password is incorrect." };
      }
      session = data.session;
      return { ok: true, user: toUser(session) };
    }
    await ensureDemo();
    const user = users().find((u) => u.email === normalize(email));
    if (!user || user.pass !== (await hash(password))) return { ok: false, field: "password", error: "Email or password is incorrect." };
    const s = { name: user.name, email: user.email };
    (remember ? localStorage : sessionStorage).setItem(SESSION, JSON.stringify(s));
    return { ok: true, user: s };
  };

  self.logOut = async function () {
    if (remote) { await self.ready; if (self.client) await self.client.auth.signOut(); session = null; return; }
    localStorage.removeItem(SESSION); sessionStorage.removeItem(SESSION);
  };

  self.changePassword = async function (password) {
    if (remote) {
      await self.ready;
      const { error } = await self.client.auth.updateUser({ password });
      return error ? { ok: false, error: error.message } : { ok: true };
    }
    const all = users(), u = all.find((x) => x.email === self.currentUser().email);
    if (!u) return { ok: false, error: "Account not found." };
    u.pass = await hash(password); write(localStorage, USERS, all);
    return { ok: true };
  };

  self.currentUser = () => (remote ? toUser(session) : read(localStorage, SESSION) || read(sessionStorage, SESSION));
  self.requireLogin = () => self.ready.then(() => { if (!self.error && !self.currentUser()) location.replace("login.html"); });
  self.redirectIfLoggedIn = () => self.ready.then(() => { if (!self.error && self.currentUser()) location.replace("index.html"); });
  return self;
})();
