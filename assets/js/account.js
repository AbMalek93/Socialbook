/* account.js - Friends list (friends, requests, followers, following) and Settings and privacy.
   Plugs into app.js through SB.routeHandlers. Works in both modes. */
(() => {
  window.SB = window.SB || {};
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const me = () => Auth.currentUser();
  const e = (s) => SB.esc(s);

  (SB.routeHandlers = SB.routeHandlers || []).push((hash) => {
    if (hash === "#friends") { SB.enter(); showFriends(); return true; }
    if (hash === "#settings") { SB.enter(); showSettings(); return true; }
    return false;
  });

  /* ---------- Friends list ---------- */
  const EMPTY = { friends: "No friends yet. Visit a profile and press Add friend.", requests: "No pending friend requests.", followers: "Nobody follows you yet.", following: "You are not following anyone yet." };
  let kind = "friends", people = [];

  const buttons = (p) => {
    const b = (act, label, cls = "btn--ghost") => `<button class="btn ${cls}" data-fa="${act}" data-id="${e(p.id)}">${label}</button>`;
    if (kind === "friends") return b("message", "Message") + b("unfriend", "Unfriend");
    if (kind === "requests") return b("accept", "Accept", "btn--primary") + b("decline", "Decline");
    if (kind === "following") return b("unfollow", "Unfollow");
    return "";
  };

  async function loadList() {
    const box = $("#f-list");
    $$("#f-tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.kind === kind));
    box.textContent = "Loading…";
    try {
      people = await Social.list(kind, me());
      box.innerHTML = people.map((p) => `
        <div class="gitem"><a class="gitem__main" href="#u/${encodeURIComponent(p.id)}"><img class="avatar" src="${p.avatarUrl || SB.initialsUri(p.name)}" alt=""><div><b>${e(p.name)}</b></div></a>${buttons(p)}</div>`).join("")
        || `<p class="comments__empty">${EMPTY[kind]}</p>`;
    } catch (x) { box.textContent = "Could not load: " + x.message; }
  }

  function showFriends() { $("#friends-view").hidden = false; document.title = "Friends | " + CONFIG.appName; loadList(); }

  document.addEventListener("DOMContentLoaded", () => {
    $("#f-tabs").addEventListener("click", (ev) => { const b = ev.target.closest("button[data-kind]"); if (b) { kind = b.dataset.kind; loadList(); } });
    $("#f-list").addEventListener("click", async (ev) => {
      const b = ev.target.closest("[data-fa]");
      if (!b) return;
      const p = people.find((x) => String(x.id) === b.dataset.id), act = b.dataset.fa;
      if (act === "message") return SB.openChat({ id: p.id, name: p.name, avatarUrl: p.avatarUrl });
      if (act === "unfriend" && !confirm("Remove " + p.name + " from your friends?")) return;
      b.disabled = true;
      try { await Social[act](b.dataset.id, me()); } catch (x) { alert(x.message); }
      loadList();
    });

    /* ---------- Settings ---------- */
    const themeBtn = $("#s-theme");
    themeBtn.addEventListener("click", () => { const dark = Theme.toggle() === "dark"; themeBtn.setAttribute("aria-pressed", dark); $("#theme-btn").setAttribute("aria-pressed", dark); });
    $("#s-logout").addEventListener("click", async () => { await Auth.logOut(); location.href = "login.html"; });

    $("#s-msg").addEventListener("change", async (ev) => {
      const note = $("#s-note"); note.textContent = "Saving…";
      try { await setPrivacy(ev.target.value); note.textContent = "Saved."; } catch (x) { note.textContent = "Could not save: " + x.message; }
    });

    $("#s-pass").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const a = $("#s-new").value, b = $("#s-new2").value, out = $("#s-pass-msg");
      out.hidden = false;
      if (a.length < 8) { out.textContent = "Use at least 8 characters."; return; }
      if (a !== b) { out.textContent = "The two passwords do not match."; return; }
      const res = await Auth.changePassword(a);
      out.textContent = res.ok ? "Password changed." : res.error;
      if (res.ok) { $("#s-new").value = ""; $("#s-new2").value = ""; }
    });
  });

  // Privacy: "who can message me". Supabase enforces it with a database rule; local demo only stores it.
  const privacyKey = () => "sb_privacy_" + me().email;
  async function getPrivacy() {
    if (Auth.remote) {
      const { data, error } = await Auth.client.from("profiles").select("message_from").eq("id", me().id).single();
      if (error) throw new Error(error.message);
      return data.message_from;
    }
    try { return JSON.parse(localStorage.getItem(privacyKey())).message_from; } catch (x) { return "everyone"; }
  }
  async function setPrivacy(value) {
    if (Auth.remote) {
      const { error } = await Auth.client.from("profiles").update({ message_from: value }).eq("id", me().id);
      if (error) throw new Error(error.message);
    } else localStorage.setItem(privacyKey(), JSON.stringify({ message_from: value }));
  }

  async function showSettings() {
    $("#settings-view").hidden = false; document.title = "Settings and privacy | " + CONFIG.appName;
    $("#s-email").textContent = me().email || ""; $("#s-theme").setAttribute("aria-pressed", Theme.isDark());
    $("#s-pass-msg").hidden = true; $("#s-note").textContent = Auth.remote ? "" : "Demo mode: saved in this browser only.";
    try { $("#s-msg").value = await getPrivacy(); } catch (x) { $("#s-note").textContent = "Could not load privacy settings: " + x.message; }
  }
})();
