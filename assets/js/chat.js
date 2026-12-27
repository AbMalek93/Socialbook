/* chat.js - Direct messages: inbox dropdown and chat window.
   Supports text, stickers, images and files, deleting one message, and deleting a whole chat.
   Works in both modes: local demo (browser storage + automatic replies) and Supabase (polls every 4 seconds). */
const Chat = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (e) => { if (e) throw new Error(e.message || "Something went wrong. Try again."); };
  const MAX_MB = remote ? 25 : 1.5; // local demo keeps files in browser storage, so the limit is small

  const preview = (m) => ({ image: "📷 Photo", file: "📎 " + (m.name || "File"), sticker: "Sticker" })[m.kind] || m.text;
  const ext = (name) => ((name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)) || "bin";

  // Shrink photos before sending so they load fast and fit in storage.
  const resizeImage = (file, maxW = 1000) => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file is not a readable image.")); };
    img.onload = () => {
      const k = Math.min(1, maxW / img.width), c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not process the image."))), "image/jpeg", 0.8);
    };
    img.src = url;
  });
  const toDataUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });

  /* ---------- Local demo mode ---------- */
  const REPLIES = ["Thanks for your message! 😊", "Sounds good to me.", "Nice, tell me more!", "Haha, I agree 😄", "Got it, thanks! 👍"];
  const KEY = (me) => "sb_chat_" + me.email;
  const load = (me) => {
    try { const s = JSON.parse(localStorage.getItem(KEY(me))); if (s) return s; } catch (e) {}
    return { threads: { mark: [{ id: 1, mine: false, kind: "text", text: "Hey! Welcome to Socialbook 👋", ts: Date.now() - 3600000 }] } };
  };
  const save = (me, s) => { try { localStorage.setItem(KEY(me), JSON.stringify(s)); return true; } catch (e) { return false; } };
  const edit = (id, me, fn) => { const s = load(me); s.threads[id] = fn(s.threads[id] || []); save(me, s); };

  const local = {
    async conversations(me) {
      return Object.entries(load(me).threads).filter(([id, m]) => m.length && PEOPLE[id])
        .map(([id, m]) => ({ userId: id, name: PEOPLE[id].name, avatarUrl: avatar(id), last: m[m.length - 1] })).sort((a, b) => b.last.ts - a.last.ts);
    },
    async thread(id, me) { return load(me).threads[id] || []; },
    async send(id, { kind = "text", text = "", file }, me) {
      const m = { id: Date.now(), mine: true, kind, text };
      if (file) { m.url = await toDataUrl(kind === "image" ? await resizeImage(file) : file); m.name = file.name; m.text = file.name; }
      m.ts = Date.now();
      const s = load(me); (s.threads[id] = s.threads[id] || []).push(m);
      if (!save(me, s)) throw new Error("Browser storage is full. Delete some chats or files first.");
      setTimeout(() => edit(id, me, (t) => [...t, { id: Date.now() + 1, mine: false, kind: "text", text: REPLIES[Math.floor(Math.random() * REPLIES.length)], ts: Date.now() }]), 1500);
      return m;
    },
    async remove(id, msg, me) { edit(id, me, (t) => t.filter((m) => m.id !== msg.id)); },
    async clear(id, me) { edit(id, me, () => []); },
  };

  /* ---------- Supabase mode ---------- */
  const COLS = "id, sender, recipient, body, kind, attachment_url, attachment_name, attachment_path, created_at";
  const norm = (r, me) => ({ id: r.id, mine: r.sender === me.id, kind: r.kind || "text", text: r.body, url: r.attachment_url, name: r.attachment_name, path: r.attachment_path, ts: new Date(r.created_at).getTime() });
  const pair = (a, b) => `and(sender.eq.${a},recipient.eq.${b}),and(sender.eq.${b},recipient.eq.${a})`;
  const clears = async (me) => {
    const { data, error } = await db().from("chat_clears").select("other_id, cleared_at").eq("user_id", me.id);
    fail(error);
    return Object.fromEntries(data.map((c) => [c.other_id, new Date(c.cleared_at).getTime()]));
  };

  const cloud = {
    async conversations(me) {
      const [{ data, error }, cl] = await Promise.all([
        db().from("messages").select(COLS).or(`sender.eq.${me.id},recipient.eq.${me.id}`).order("created_at", { ascending: false }).limit(200), clears(me)]);
      fail(error);
      const last = new Map();
      for (const r of data) {
        const other = r.sender === me.id ? r.recipient : r.sender, m = norm(r, me);
        if (!last.has(other) && !(cl[other] && m.ts <= cl[other])) last.set(other, m);
      }
      const ids = [...last.keys()];
      if (!ids.length) return [];
      const { data: ps, error: e2 } = await db().from("profiles").select("id, name, avatar_url").in("id", ids);
      fail(e2);
      const by = Object.fromEntries(ps.map((p) => [p.id, p]));
      return ids.map((id) => ({ userId: id, name: (by[id] && by[id].name) || "Member", avatarUrl: by[id] && by[id].avatar_url, last: last.get(id) }));
    },
    async thread(id, me) {
      const [{ data, error }, cl] = await Promise.all([
        db().from("messages").select(COLS).or(pair(me.id, id)).order("created_at", { ascending: false }).limit(100), clears(me)]);
      fail(error);
      return data.reverse().map((r) => norm(r, me)).filter((m) => !(cl[id] && m.ts <= cl[id]));
    },
    async send(id, { kind = "text", text = "", file }, me) {
      const row = { recipient: id, kind, body: text || (file && file.name) || "" };
      let path = null;
      if (file) {
        const blob = kind === "image" ? await resizeImage(file) : file;
        path = `${me.id}/chat/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${kind === "image" ? "jpg" : ext(file.name)}`;
        const up = await db().storage.from("media").upload(path, blob, { contentType: blob.type || "application/octet-stream", upsert: false });
        fail(up.error);
        row.attachment_url = db().storage.from("media").getPublicUrl(path).data.publicUrl;
        row.attachment_name = file.name.slice(0, 120); row.attachment_path = path;
      }
      const { data, error } = await db().from("messages").insert(row).select(COLS).single();
      if (error) {
        if (path) await db().storage.from("media").remove([path]);
        if (/row-level security/i.test(error.message)) throw new Error("This person only accepts messages from friends.");
        fail(error);
      }
      return norm(data, me);
    },
    async remove(id, msg) {
      fail((await db().from("messages").delete().eq("id", msg.id)).error);
      if (msg.path) await db().storage.from("media").remove([msg.path]);
    },
    async clear(id, me) {
      fail((await db().from("chat_clears").upsert({ user_id: me.id, other_id: id, cleared_at: new Date().toISOString() }, { onConflict: "user_id,other_id" })).error);
    },
  };

  const impl = remote ? cloud : local;
  impl.maxMb = MAX_MB; impl.preview = preview;
  return impl;
})();

/* ---------- Chat interface ---------- */
(() => {
  const $ = (s) => document.querySelector(s);
  const STICKERS = ["😀", "😂", "😍", "🥳", "😎", "😭", "😡", "😴", "👍", "👏", "🙏", "🤝", "🔥", "💯", "❤️", "🎉"];
  const ico = (n) => `<svg class="icon"><use href="#i-${n}"/></svg>`;
  const safe = (u) => (/^(https?:|data:|blob:)/i.test(u || "") ? u : "#"); // never allow javascript: links from message data
  let me = null, convos = [], current = null, poll = null, thread = [], sig = "";
  const H = () => window.SB; // helpers shared from app.js (esc, initialsUri, timeAgo)
  const e = (s) => H().esc(s);
  const seenKey = () => "sb_chat_seen_" + me.email;
  const seen = () => { try { return JSON.parse(localStorage.getItem(seenKey())) || {}; } catch (x) { return {}; } };
  const markSeen = (id) => { const s = seen(); s[id] = Date.now(); try { localStorage.setItem(seenKey(), JSON.stringify(s)); } catch (x) {} };
  const unread = (c) => !c.last.mine && c.last.ts > (seen()[c.userId] || 0);
  const face = (p) => p.avatarUrl || H().initialsUri(p.name);

  /* Inbox list */
  function renderList() {
    const n = convos.filter(unread).length, badge = $("#chat-badge");
    badge.hidden = !n; badge.textContent = n > 9 ? "9+" : n;
    $("#chat-list").innerHTML = convos.length ? convos.map((c) => `
      <div class="note chat-row ${unread(c) ? "is-new" : ""}">
        <button class="chat-row__open" data-open="${e(c.userId)}"><img class="avatar avatar--sm" src="${face(c)}" alt=""><div><b>${e(c.name)}</b><p>${c.last.mine ? "You: " : ""}${e(Chat.preview(c.last))}</p></div></button>
        <button class="icon-btn" data-clear="${e(c.userId)}" aria-label="Delete chat with ${e(c.name)}">${ico("trash")}</button>
      </div>`).join("") : `<p class="comments__empty" style="padding:10px">No messages yet. Open a profile and press Message.</p>`;
  }
  async function loadConvos() {
    try { convos = await Chat.conversations(me); } catch (x) { convos = []; }
    renderList();
  }

  /* Chat window */
  function bubble(m) {
    const t = `<time>${e(H().timeAgo(m.ts))}</time>`;
    if (m.kind === "sticker") return `<div class="sticker">${e(m.text)}${t}</div>`;
    if (m.kind === "image") return `<div class="bubble bubble--media"><img class="chat-img" tabindex="0" src="${e(safe(m.url))}" alt="${e(m.name || "Photo")}" loading="lazy">${t}</div>`;
    if (m.kind === "file") return `<div class="bubble"><a class="chat-file" href="${e(safe(m.url))}" download="${e(m.name || "file")}" target="_blank" rel="noopener">📎 ${e(m.name || "File")}</a>${t}</div>`;
    return `<div class="bubble">${e(m.text)}${t}</div>`;
  }

  async function refreshThread(forceScroll, forceRender) {
    if (!current) return;
    const id = current.id;
    try {
      const msgs = await Chat.thread(id, me);
      if (!current || current.id !== id) return;
      thread = msgs;
      const next = msgs.map((m) => m.id).join(",");
      if (next !== sig || forceRender) {
        sig = next;
        const log = $("#chat-log"), atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
        log.innerHTML = msgs.map((m) => `<div class="msg ${m.mine ? "msg--me" : ""}" data-mid="${e(m.id)}">${m.mine ? `<button class="msg__del" data-del aria-label="Delete message">${ico("trash")}</button>` : ""}${bubble(m)}</div>`).join("")
          || `<p class="comments__empty">Say hello 👋</p>`;
        if (forceScroll || atBottom) log.scrollTop = log.scrollHeight;
      }
      markSeen(id); renderList();
    } catch (x) {}
  }

  function openChat(p) {
    current = { id: String(p.id), name: p.name, avatarUrl: p.avatarUrl }; sig = ""; thread = [];
    $("#chat-avatar").src = face(current); $("#chat-name").textContent = current.name;
    $("#chatbox").hidden = false; $("#chat-log").innerHTML = ""; $("#sticker-tray").hidden = true;
    clearInterval(poll); poll = setInterval(() => refreshThread(false), 4000);
    refreshThread(true); loadConvos();
    $("#chat-form").m.focus();
  }
  function closeChat() { current = null; clearInterval(poll); $("#chatbox").hidden = true; }

  async function send(payload) {
    if (!current) return false;
    try { await Chat.send(current.id, payload, me); } catch (x) { alert("Could not send: " + x.message); return false; }
    refreshThread(true, true); loadConvos();
    return true;
  }
  async function clearChat(id) {
    if (!confirm("Delete this chat? Only you will stop seeing these messages.")) return;
    try { await Chat.clear(id, me); } catch (x) { alert("Could not delete: " + x.message); return; }
    if (current && current.id === String(id)) closeChat();
    loadConvos();
  }

  document.addEventListener("DOMContentLoaded", async () => {
    await Auth.ready;
    me = Auth.currentUser();
    if (!me || !$("#chat-btn")) return;
    window.SB = Object.assign(window.SB || {}, { openChat });

    const btn = $("#chat-btn"), panel = $("#chat-panel");
    btn.addEventListener("click", (ev) => { ev.stopPropagation(); btn.setAttribute("aria-expanded", panel.classList.toggle("is-open")); });
    document.addEventListener("click", (ev) => { if (!panel.contains(ev.target)) { panel.classList.remove("is-open"); btn.setAttribute("aria-expanded", "false"); } });
    panel.addEventListener("click", (ev) => {
      const del = ev.target.closest("[data-clear]");
      if (del) return clearChat(del.dataset.clear);
      const row = ev.target.closest("[data-open]");
      if (!row) return;
      const c = convos.find((x) => String(x.userId) === row.dataset.open);
      panel.classList.remove("is-open"); if (c) openChat({ id: c.userId, name: c.name, avatarUrl: c.avatarUrl });
    });

    $("#chat-close").addEventListener("click", closeChat);
    $("#chat-clear").addEventListener("click", () => current && clearChat(current.id));
    $("#chat-log").addEventListener("click", async (ev) => {
      const del = ev.target.closest("[data-del]");
      if (!del || !confirm("Delete this message?")) return;
      const m = thread.find((x) => String(x.id) === del.closest(".msg").dataset.mid);
      try { await Chat.remove(current.id, m, me); } catch (x) { return alert("Could not delete: " + x.message); }
      refreshThread(false, true); loadConvos();
    });

    $("#chat-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const input = ev.target.m, text = input.value.trim();
      if (!text) return;
      input.value = "";
      if (!(await send({ kind: "text", text }))) input.value = text;
    });

    // Stickers
    const tray = $("#sticker-tray");
    tray.innerHTML = STICKERS.map((s) => `<button type="button" data-sticker="${s}" aria-label="Send sticker ${s}">${s}</button>`).join("");
    $("#chat-sticker").addEventListener("click", () => { tray.hidden = !tray.hidden; });
    tray.addEventListener("click", async (ev) => { const b = ev.target.closest("[data-sticker]"); if (b) { tray.hidden = true; send({ kind: "sticker", text: b.dataset.sticker }); } });

    // Images and files
    const attach = (btnSel, inputSel, kind) => {
      $(btnSel).addEventListener("click", () => $(inputSel).click());
      $(inputSel).addEventListener("change", (ev) => {
        const f = ev.target.files[0]; ev.target.value = "";
        if (!f) return;
        if (f.size > Chat.maxMb * 1024 * 1024) return alert(`That file is too large. The limit is ${Chat.maxMb} MB.`);
        if (kind === "image" && !f.type.startsWith("image/")) return alert("Please choose an image file.");
        send({ kind, file: f });
      });
    };
    attach("#chat-image-btn", "#chat-image", "image"); attach("#chat-file-btn", "#chat-file", "file");

    loadConvos(); setInterval(loadConvos, 20000);
  });
})();
