import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { startLang } from "./i18n";
import { applyTheme, getTheme } from "./theme";
import "./fonts/en.css"; // Hindi's and Tamil's letters load with their words (src/i18n)
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/controls.css";
import "./styles/shelf.css";
import "./styles/screens.css";
import "./styles/shopping.css";
import "./styles/foods.css";
import "./styles/bill.css";

applyTheme(getTheme()); // before the first render, so a dark-theme visitor never sees a white flash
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
