(() => {
  const tones = {
    neon: "#100b20",
    minimal: "#f4f4f2",
    midcentury: "#f3e7d0",
    eco: "#edf0e3",
  };
  const key = "kino-theme-v1";
  const root = document.documentElement;
  const meta = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    const chosen = Object.hasOwn(tones, theme) ? theme : "neon";
    root.dataset.theme = chosen;
    meta.content = tones[chosen];
    document.querySelectorAll("[data-theme-option]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.themeOption === chosen));
    });
  }

  let stored;
  try { stored = localStorage.getItem(key); } catch {}
  applyTheme(stored);

  document.addEventListener("DOMContentLoaded", () => {
    const picker = document.querySelector("#theme-picker");
    const trigger = picker.querySelector("summary");
    picker.hidden = false;
    applyTheme(root.dataset.theme);

    picker.addEventListener("click", event => {
      const button = event.target.closest("[data-theme-option]");
      if (!button) return;
      const theme = button.dataset.themeOption;
      applyTheme(theme);
      try { localStorage.setItem(key, theme); } catch {}
      picker.open = false;
      trigger.focus();
    });
    document.addEventListener("click", event => {
      if (picker.open && !picker.contains(event.target)) picker.open = false;
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && picker.open) {
        picker.open = false;
        trigger.focus();
      }
    });
    window.addEventListener("storage", event => {
      if (event.key === key || event.key === null) applyTheme(event.newValue);
    });
  });
})();
