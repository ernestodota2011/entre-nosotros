import { useEffect, useRef, useState } from "react";
import { hasSavedServerUrl, isAndroid, isTauri, serverLabel } from "./config.ts";
import { Admin } from "./pages/Admin.tsx";
import { Family } from "./pages/Family.tsx";
import { Home } from "./pages/Home.tsx";
import { Join } from "./pages/Join.tsx";
import { MyResult } from "./pages/MyResult.tsx";
import { Brand, ErrorCard, ServerSettings, parseRoute, type Route } from "./ui.tsx";

export function App() {
  const [route, setRoute] = useState<Route>({ kind: "home" });
  const settingsDialog = useRef<HTMLDialogElement>(null);
  const desktop = isTauri();
  const android = isAndroid();

  useEffect(() => {
    const update = () => setRoute(parseRoute());
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  useEffect(() => {
    if (desktop && android && !hasSavedServerUrl()) settingsDialog.current?.showModal();
  }, [desktop, android]);

  return (
    <main className="site-shell">
      <header className="site-header">
        <Brand />
        {desktop ? (
          <button
            className="text-button"
            type="button"
            onClick={() => settingsDialog.current?.showModal()}
            title="Cambiar la dirección del servidor"
          >
            {serverLabel()}
          </button>
        ) : (
          <span className="header-note">Privado y familiar</span>
        )}
      </header>
      {route.kind === "home" && <Home />}
      {route.kind === "admin" && <Admin key={`admin:${route.eventId}:${route.token}`} route={route} />}
      {route.kind === "join" && <Join key={`join:${route.eventId}:${route.token}`} route={route} />}
      {route.kind === "familia" && <Family key={`familia:${route.eventId}:${route.token}`} route={route} />}
      {route.kind === "me" && <MyResult key={`me:${route.eventId}:${route.token}`} route={route} />}
      {route.kind === "invalid" && (
        <ErrorCard error="Este enlace no tiene el formato esperado o está incompleto." home />
      )}
      <footer className="site-footer">Entre Nosotros · Un regalo, una sorpresa, un secreto.</footer>
      {desktop && (
        <dialog ref={settingsDialog} aria-labelledby="server-settings-title">
          <ServerSettings onClose={() => settingsDialog.current?.close()} />
        </dialog>
      )}
    </main>
  );
}
