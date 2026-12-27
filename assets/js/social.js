/* social.js - Friend requests, follow/followers/following and notifications.
   Works in both modes: local demo (browser storage, demo people) and Supabase.
   Methods (id = the other person, me = the logged-in user):
   relation, counts, requestFriend, cancel, accept, decline, unfriend, follow, unfollow, notifications. */
const Social = (() => {
  const remote = Auth.remote;
  const db = () => Auth.client;
  const fail = (e) => { if (e) throw new Error(e.message || "Something went wrong. Try again."); };

  /* ---------- Local demo mode ---------- */
  const KEY = (me) => "sb_social_" + me.email;
  const load = (me) => {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY(me))); } catch (e) {}
    return s || { t0: Date.now(), friends: [], sent: [], incoming: ["rony", "sazzad"], following: [], followers: ["bill", "elon"] };
  };
  const save = (me, s) => { try { localStorage.setItem(KEY(me), JSON.stringify(s)); } catch (e) {} };
  const drop = (list, id) => list.filter((x) => x !== id);
  const edit = (fn) => async (id, me) => { const s = load(me); fn(s, id); save(me, s); };

  const local = {
    async relation(id, me) {
      const s = load(me);
      const status = s.friends.includes(id) ? "friends" : s.sent.includes(id) ? "sent" : s.incoming.includes(id) ? "received" : "none";
      return { status, following: s.following.includes(id) };
    },
    async counts(id, me) { if (id !== "me") return null; const s = load(me); return { friends: s.friends.length, followers: s.followers.length, following: s.following.length }; },
    async list(kind, me) {
      const s = load(me), ids = { friends: s.friends, requests: s.incoming, followers: s.followers, following: s.following }[kind] || [];
      return ids.filter((id) => PEOPLE[id]).map((id) => ({ id, name: PEOPLE[id].name, avatarUrl: avatar(id) }));
    },
    requestFriend: edit((s, id) => { if (!s.sent.includes(id)) s.sent.push(id); }),
    cancel: edit((s, id) => { s.sent = drop(s.sent, id); }),
    accept: edit((s, id) => { s.incoming = drop(s.incoming, id); if (!s.friends.includes(id)) s.friends.push(id); }),
    decline: edit((s, id) => { s.incoming = drop(s.incoming, id); }),
    unfriend: edit((s, id) => { s.friends = drop(s.friends, id); }),
    follow: edit((s, id) => { if (!s.following.includes(id)) s.following.push(id); }),
    unfollow: edit((s, id) => { s.following = drop(s.following, id); }),
    async notifications(me) {
      const s = load(me), who = (id) => ({ actorId: id, name: PEOPLE[id].name, avatarUrl: avatar(id) });
      return [
        ...s.incoming.map((id, i) => ({ id: "r" + id, type: "request", ts: s.t0 - i * 60000, ...who(id) })),
        ...s.followers.map((id, i) => ({ id: "f" + id, type: "follower", ts: s.t0 - (i + 2) * 60000, ...who(id) })),
      ].sort((a, b) => b.ts - a.ts);
    },
  };

  /* ---------- Supabase mode ---------- */
  const pair = (a, b) => `and(requester.eq.${a},addressee.eq.${b}),and(requester.eq.${b},addressee.eq.${a})`;
  const head = (table) => db().from(table).select("*", { count: "exact", head: true });

  const cloud = {
    async relation(id, me) {
      const [f, fo] = await Promise.all([
        db().from("friendships").select("requester, status").or(pair(me.id, id)),
        db().from("follows").select("follower").eq("follower", me.id).eq("following", id),
      ]);
      fail(f.error); fail(fo.error);
      const row = f.data[0];
      const status = !row ? "none" : row.status === "accepted" ? "friends" : row.requester === me.id ? "sent" : "received";
      return { status, following: fo.data.length > 0 };
    },
    async counts(id) {
      const [f, fo, fi] = await Promise.all([
        head("friendships").eq("status", "accepted").or(`requester.eq.${id},addressee.eq.${id}`),
        head("follows").eq("following", id), head("follows").eq("follower", id),
      ]);
      [f, fo, fi].forEach((r) => fail(r.error));
      return { friends: f.count || 0, followers: fo.count || 0, following: fi.count || 0 };
    },
    // kind: "friends" | "requests" | "followers" | "following" -> [{ id, name, avatarUrl }]
    async list(kind, me) {
      let q;
      if (kind === "friends") q = db().from("friendships").select("requester, addressee").eq("status", "accepted").or(`requester.eq.${me.id},addressee.eq.${me.id}`);
      else if (kind === "requests") q = db().from("friendships").select("requester").eq("addressee", me.id).eq("status", "pending");
      else if (kind === "followers") q = db().from("follows").select("follower").eq("following", me.id);
      else q = db().from("follows").select("following").eq("follower", me.id);
      const { data, error } = await q;
      fail(error);
      const ids = [...new Set(data.map((r) => (r.requester === me.id ? r.addressee : r.requester) || r.follower || r.following))];
      if (!ids.length) return [];
      const { data: ps, error: e2 } = await db().from("profiles").select("id, name, avatar_url").in("id", ids);
      fail(e2);
      return ps.map((p) => ({ id: p.id, name: p.name, avatarUrl: p.avatar_url }));
    },
    async requestFriend(id) { fail((await db().from("friendships").insert({ addressee: id })).error); },
    async cancel(id, me) { fail((await db().from("friendships").delete().or(pair(me.id, id))).error); },
    async accept(id, me) { fail((await db().from("friendships").update({ status: "accepted" }).eq("requester", id).eq("addressee", me.id)).error); },
    async decline(id, me) { return this.cancel(id, me); },
    async unfriend(id, me) { return this.cancel(id, me); },
    async follow(id) { fail((await db().from("follows").insert({ following: id })).error); },
    async unfollow(id, me) { fail((await db().from("follows").delete().eq("follower", me.id).eq("following", id)).error); },
    async notifications(me) {
      const [req, fol, com, mu] = await Promise.all([
        db().from("friendships").select("requester, created_at").eq("addressee", me.id).eq("status", "pending"),
        db().from("follows").select("follower, created_at").eq("following", me.id).order("created_at", { ascending: false }).limit(15),
        db().from("comments").select("id, body, created_at, user_id, post_id, profiles(name, avatar_url), posts!inner(user_id)")
          .eq("posts.user_id", me.id).neq("user_id", me.id).order("created_at", { ascending: false }).limit(15),
        db().from("post_mutes").select("post_id").eq("user_id", me.id),
      ]);
      [req, fol, com].forEach((r) => fail(r.error));
      const muted = new Set((mu.data || []).map((r) => r.post_id)); // posts you turned notifications off for
      const ids = [...new Set([...req.data.map((r) => r.requester), ...fol.data.map((r) => r.follower)])];
      let byId = {};
      if (ids.length) { const { data } = await db().from("profiles").select("id, name, avatar_url").in("id", ids); byId = Object.fromEntries((data || []).map((p) => [p.id, p])); }
      const who = (id) => ({ actorId: id, name: (byId[id] && byId[id].name) || "Someone", avatarUrl: byId[id] && byId[id].avatar_url });
      return [
        ...req.data.map((r) => ({ id: "r" + r.requester, type: "request", ts: new Date(r.created_at).getTime(), ...who(r.requester) })),
        ...fol.data.map((r) => ({ id: "f" + r.follower, type: "follower", ts: new Date(r.created_at).getTime(), ...who(r.follower) })),
        ...com.data.filter((r) => !muted.has(r.post_id)).map((r) => ({ id: "c" + r.id, type: "comment", ts: new Date(r.created_at).getTime(), actorId: r.user_id,
          name: (r.profiles && r.profiles.name) || "Someone", avatarUrl: r.profiles && r.profiles.avatar_url, text: r.body })),
      ].sort((a, b) => b.ts - a.ts);
    },
  };

  return remote ? cloud : local;
})();
