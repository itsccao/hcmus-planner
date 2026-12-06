(() => {
  const button = document.getElementById("theme");
  const icon = button.querySelector("use");
  const system = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  const apply = value => {
    const theme = value === "dark" || value === "light" ? value : system;
    document.documentElement.dataset.theme = theme;
    const dark = theme === "dark";
    const label = dark ? "Bật giao diện sáng" : "Bật giao diện tối";
    icon.setAttribute("href", dark ? "icons/icons.svg#sun" : "icons/icons.svg#moon");
    button.setAttribute("aria-label", label);
    button.title = label;
  };
  apply(system);
  chrome.storage.local.get("appearanceTheme").then(({ appearanceTheme }) => apply(appearanceTheme), () => {});
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.appearanceTheme) apply(changes.appearanceTheme.newValue);
  });
  button.addEventListener("click", () => {
    const appearanceTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    apply(appearanceTheme);
    void chrome.storage.local.set({ appearanceTheme });
  });
})();
