import { getState, settings, storedTheme, write } from "../account/vault.js";

/** The color theme: follow the device, or the typist's own choice. */
export type Theme = "system" | "light" | "dark";

const KEY = "peckless.theme";

export function loadTheme(): Theme {
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

/** Paints the theme and remembers it on this device for an instant start. */
function paint(theme: Theme): void {
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === "system") window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, theme);
  } catch {
    // The choice still holds for this visit.
  }
}

/** The typist picked a theme: apply it here and on every signed in device. */
export function applyTheme(theme: Theme): void {
  paint(theme);
  if (getState().account) write("settings", { ...settings(), theme });
}

/** Takes up the theme stored with the account, when there is one. */
export function followAccountTheme(): void {
  const theme = storedTheme();
  if (getState().account && theme && theme !== loadTheme()) paint(theme);
}
