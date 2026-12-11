import "@fontsource-variable/figtree";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { applyBrowserTab, refreshBrowserTab } from "./ui";

// Título e favicon da aba: aplica o último conhecido na hora e confere com o servidor.
try {
  const cached = JSON.parse(localStorage.getItem("mokka-aba") || "null");
  if (cached) applyBrowserTab(cached);
} catch {
  /* sem armazenamento */
}
refreshBrowserTab().catch(() => {});

createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);

// PWA: guarda o convite de instalação do navegador para o banner "Instalar app" usar depois.
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  window.dispatchEvent(new Event("mokka-install-ready"));
});
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}
