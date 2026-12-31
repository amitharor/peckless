import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/atkinson-hyperlegible-mono";
import "./styles/tokens.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { start, subscribe } from "./account/vault.js";
import { startAnalytics } from "./analytics.js";
import { followScroll } from "./layout/scrolled.js";
import { followAccountTheme } from "./menu/theme.js";

start();
startAnalytics();
followScroll();
subscribe(followAccountTheme);

const root = document.getElementById("root");
if (!root) throw new Error("missing #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
