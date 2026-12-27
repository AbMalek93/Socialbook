/* login.js - Login / sign-up page logic. */
(() => {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const notice = $("#notice");

  /* ---------- Tabs ---------- */
  function show(which) {
    ["in", "up"].forEach((k) => { $("#tab-" + k).setAttribute("aria-selected", k === which); $("#panel-" + k).hidden = k !== which; });
    notice.className = "notice";
    document.title = (which === "in" ? "Log in" : "Create account") + " | " + CONFIG.appName;
  }
  $("#tab-in").onclick = () => show("in");
  $("#tab-up").onclick = () => show("up");
  $$("[data-go]").forEach((b) => (b.onclick = () => { show(b.dataset.go); $(b.dataset.go === "in" ? "#li-email" : "#su-name").focus(); }));

  /* ---------- Helpers ---------- */
  function setError(id, text) {
    const el = $("#" + id), msg = $(`[data-error="${id}"]`), box = el.closest(".input");
    msg.textContent = text || ""; msg.hidden = !text;
    if (box) box.classList.toggle("has-error", !!text);
    el.setAttribute("aria-invalid", !!text);
    return !text;
  }
  function say(text, isError) { notice.textContent = text; notice.className = "notice is-visible" + (isError ? " notice--error" : ""); }
  function focusFirstError(ids, results) { const i = results.indexOf(false); if (i > -1) $("#" + ids[i]).focus(); return i > -1; }
  $$("input").forEach((i) => i.addEventListener("input", () => { if (i.id && $(`[data-error="${i.id}"]`)) setError(i.id, ""); }));

  async function submit(form, prefix, work) {
    const btn = form.querySelector("button[type=submit]"), label = btn.textContent;
    btn.disabled = true; btn.textContent = "Please wait…";
    const res = await work();
    if (res.ok && res.needsConfirm) { btn.disabled = false; btn.textContent = label; show("in"); say("Account created. Check your email to confirm it, then log in."); return; }
    if (res.ok) { say("Success. Opening your feed…"); setTimeout(() => (location.href = "index.html"), 500); return; }
    btn.disabled = false; btn.textContent = label;
    const id = prefix + (res.field === "password" ? "pass" : "email");
    setError(id, res.error); $("#" + id).focus();
  }

  /* ---------- Show / hide password ---------- */
  $$(".eye").forEach((b) => b.addEventListener("click", () => {
    const input = b.parentElement.querySelector("input"), hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    b.setAttribute("aria-label", hidden ? "Hide password" : "Show password");
    b.querySelector("use").setAttribute("href", hidden ? "#i-eyeoff" : "#i-eye");
  }));

  /* ---------- Password strength ---------- */
  const LABELS = ["Use 8 or more characters with letters and numbers.", "Weak password.", "Fair password. Add numbers or capitals.", "Good password.", "Strong password."];
  $("#su-pass").addEventListener("input", (e) => {
    const v = e.target.value;
    const level = !v ? 0 : [v.length >= 8, /[a-z]/.test(v) && /[A-Z]/.test(v), /\d/.test(v), /[^A-Za-z0-9]/.test(v)].filter(Boolean).length;
    $("#meter").dataset.level = level; $("#meter-text").textContent = LABELS[level];
  });

  /* ---------- Log in ---------- */
  $("#form-in").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("#li-email").value.trim(), pass = $("#li-pass").value;
    const ok = [
      setError("li-email", !email ? "Enter your email." : !emailOk(email) ? "Enter a valid email, like you@example.com." : ""),
      setError("li-pass", pass ? "" : "Enter your password."),
    ];
    if (focusFirstError(["li-email", "li-pass"], ok)) return;
    submit(e.target, "li-", () => Auth.logIn({ email, password: pass, remember: $("#remember").checked }));
  });

  /* ---------- Sign up ---------- */
  $("#form-up").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#su-name").value.trim(), email = $("#su-email").value.trim(), pass = $("#su-pass").value;
    const ids = ["su-name", "su-email", "su-pass", "terms"];
    const ok = [
      setError("su-name", name ? "" : "Enter your name."),
      setError("su-email", !email ? "Enter your email." : !emailOk(email) ? "Enter a valid email, like you@example.com." : ""),
      setError("su-pass", pass.length >= 8 ? "" : "Use at least 8 characters."),
      setError("terms", $("#terms").checked ? "" : "Agree to the terms to continue."),
    ];
    if (focusFirstError(ids, ok)) return;
    submit(e.target, "su-", () => Auth.signUp({ name, email, password: pass }));
  });

  /* ---------- Misc ---------- */
  $("#forgot").addEventListener("click", (e) => {
    e.preventDefault();
    const v = $("#li-email").value.trim();
    if (!emailOk(v)) { setError("li-email", "Enter your email first, then select Forgot password."); $("#li-email").focus(); return; }
    say("If an account exists for " + v + ", a reset link is on its way.");
  });
  $("#fill-demo").addEventListener("click", () => { $("#li-email").value = CONFIG.demoUser.email; $("#li-pass").value = CONFIG.demoUser.password; });

  if (Auth.remote) { const d = $(".demo"); if (d) d.hidden = true; } // demo account only exists in local mode
  Auth.ready.then(() => { if (Auth.error) say(Auth.error.message, true); });
  Auth.redirectIfLoggedIn();
})();
