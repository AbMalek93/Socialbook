/* theme.js - Light/dark theme. Load in <head> so the page never flashes. */
const Theme = (() => {
  const KEY = "sb_theme";
  const root = document.documentElement;
  const systemDark = () => matchMedia("(prefers-color-scheme: dark)").matches;
  const get = () => localStorage.getItem(KEY) || (systemDark() ? "dark" : "light");
  const apply = (t) => { root.dataset.theme = t; };
  apply(get());
  return {
    isDark: () => root.dataset.theme === "dark",
    toggle() {
      const next = this.isDark() ? "light" : "dark";
      try { localStorage.setItem(KEY, next); } catch (e) {}
      apply(next);
      return next;
    },
  };
})();
