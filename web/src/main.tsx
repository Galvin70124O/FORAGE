import "@fontsource-variable/fraunces";
import "@fontsource-variable/manrope";
import "@fontsource-variable/noto-sans-devanagari";
import "@fontsource-variable/noto-sans-tamil";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startLang } from "./i18n";
import { applyTheme, getTheme } from "./theme";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/app.css";

applyTheme(getTheme()); // before the first render, so a light-theme visitor never sees a dark flash
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // production only: a worker in the dev server would keep serving yesterday's files
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => console.warn("Service worker not registered", error));
  });
}
const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
void startLang().then(() => // the words are loaded before the first render, so a Tamil reader never sees English flash
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ));
