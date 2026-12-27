/* postops.js - Actions behind the post "..." menu: edit, privacy, who can comment, archive, save, mute.
   Works in both modes: local demo (browser storage) and Supabase.
   PostOps.state(me) -> { saved: Set, muted: Set } (post ids as strings)
   PostOps.update(id, { text?, privacy?, commentPolicy?, archived? }, me)
   PostOps.toggle("saved" | "muted", id, on, me) */
const PostOps = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (e) => { if (e) throw new Error(e.message || "Something went wrong. Try again."); };

  /* ---------- Local demo mode ---------- */
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (x) { return d; } };
  const wr = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (x) { return false; } };
  const KEY = (name, me) => `sb_${name}_${me.email}`;

  const local = {
    async state(me) { return { saved: new Set(rd(KEY("saved", me), [])), muted: new Set(rd(KEY("muted", me), [])) }; },
    async update(id, f, me) {
      const k = "sb_posts_" + me.email, list = rd(k, []), p = list.find((x) => String(x.id) === String(id));
      if (!p) throw new Error("Only your own posts can be changed.");
      Object.assign(p, f); if ("text" in f) p.edited = true;
      if (!wr(k, list)) throw new Error("Browser storage is full.");
    },
    async toggle(kind, id, on, me) {
      const k = KEY(kind, me), set = new Set(rd(k, []));
      on ? set.add(String(id)) : set.delete(String(id));
      wr(k, [...set]);
    },
  };

  /* ---------- Supabase mode ---------- */
  const cloud = {
    async state(me) {
      const [s, m] = await Promise.all([db().from("saved_posts").select("post_id").eq("user_id", me.id), db().from("post_mutes").select("post_id").eq("user_id", me.id)]);
      fail(s.error); fail(m.error);
      return { saved: new Set(s.data.map((r) => String(r.post_id))), muted: new Set(m.data.map((r) => String(r.post_id))) };
    },
    async update(id, f) {
      const row = {};
      if ("text" in f) { row.text = f.text; row.edited_at = new Date().toISOString(); }
      if ("privacy" in f) row.privacy = f.privacy;
      if ("commentPolicy" in f) row.comment_policy = f.commentPolicy;
      if ("archived" in f) row.archived = f.archived;
      fail((await db().from("posts").update(row).eq("id", id)).error);
    },
    async toggle(kind, id, on, me) {
      const table = kind === "saved" ? "saved_posts" : "post_mutes";
      fail((on ? await db().from(table).insert({ post_id: id }) : await db().from(table).delete().eq("post_id", id).eq("user_id", me.id)).error);
    },
  };
  return remote ? cloud : local;
})();
