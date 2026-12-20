import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { hash } from "@entre-nosotros/core";
import { forgetAccess, readAccesses, saveAccess, type DeviceAccess } from "@entre-nosotros/core";
import { getServerUrl, isAndroid, normalizeServerUrl, saveServerUrl } from "./config.ts";

export type Route =
  | { kind: "home" }
  | { kind: "invalid" }
  | { kind: "admin"; eventId: string; token: string }
  | { kind: "join"; eventId: string; token: string }
  | { kind: "familia"; eventId: string; token: string }
  | { kind: "me"; eventId: string; token: string };
export type PendingCreate = {
  kind: "create";
  id: string;
  name: string;
  date: string;
  budget: string;
  adminToken: string;
  inviteToken: string;
};
export type PendingJoin = {
  kind: "join";
  eventId: string;
  inviteToken: string;
  name: string;
  partnerName: string;
  participantToken: string;
};

export const pendingCreateKey = "entre-nosotros:pending-create";
export const pendingJoinKey = (eventId: string) => `entre-nosotros:pending-join:${eventId}`;

export function parseRoute(): Route {
  if (typeof window === "undefined" || !window.location.hash) return { kind: "home" };
  const match = /^#(admin|join|me|familia)=([^.]+)\.([a-f0-9]{64})$/i.exec(window.location.hash);
  if (!match) return { kind: "invalid" };
  return {
    kind: match[1] as "admin" | "join" | "me" | "familia",
    eventId: match[2]!,
    token: match[3]!,
  };
}

export function makeToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

export async function inviteTokenFrom(adminToken: string) {
  return hash(`invite:${adminToken}`);
}

export function formatDate(date: string) {
  if (!date) return "";
  try {
    return new Intl.DateTimeFormat("es", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(`${date}T12:00:00`));
  } catch {
    return date;
  }
}

export function eventDetails(event: { date: string; budget: string }) {
  return [formatDate(event.date), event.budget ? `Presupuesto: ${event.budget}` : ""].filter(Boolean).join(" · ");
}

export function readSession<T>(key: string): { value: T | null; unreadable: boolean } {
  try {
    const value = sessionStorage.getItem(key);
    return {
      value: value ? (JSON.parse(value) as T) : null,
      unreadable: false,
    };
  } catch {
    return { value: null, unreadable: true };
  }
}
export function storeSession(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export function clearSession(key: string) {
  try {
    sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function Brand() {
  return (
    <a className="brand" href="#" aria-label="Entre Nosotros, inicio">
      <span className="brand-mark" aria-hidden="true">
        EN
      </span>
      <span>
        <strong>Entre Nosotros</strong>
        <small>Amigo secreto familiar</small>
      </span>
    </a>
  );
}

export function EventMeta({ event }: { event: { name: string; date: string; budget: string; status: "open" | "drawn" } }) {
  return (
    <div className="event-meta">
      <p className="eyebrow">{event.status === "drawn" ? "Sorteo cerrado" : "Evento familiar"}</p>
      <h1>{event.name}</h1>
      {eventDetails(event) && <p>{eventDetails(event)}</p>}
    </div>
  );
}

export function Notice({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warning" }) {
  return (
    <div className={`notice notice-${tone}`} role="status">
      {children}
    </div>
  );
}

export function Loading() {
  return (
    <section className="card loading" aria-live="polite">
      Cargando el evento…
    </section>
  );
}

export function ErrorCard({ error, home = false, retry }: { error: string; home?: boolean; retry?: () => void }) {
  return (
    <section className="card error-card" role="alert">
      <p className="eyebrow">No se pudo abrir</p>
      <h1>Revisa el enlace</h1>
      <p>{error}</p>
      {retry && (
        <button className="button" type="button" onClick={retry}>
          Reintentar
        </button>
      )}
      {home && (
        <a className="button button-secondary" href="#">
          Volver al inicio
        </a>
      )}
    </section>
  );
}

export function CopyField({ label, value, help }: { label: string; value: string; help: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Enlace copiado.");
    } catch {
      setMessage("Selecciona el enlace y cópialo manualmente.");
    }
  }
  return (
    <div className="copy-field">
      <label>
        <span>{label}</span>
        <input
          aria-label={label}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button className="button button-small button-quiet" type="button" onClick={copy}>
        Copiar
      </button>
      <p className="field-help">{message || help}</p>
    </div>
  );
}

export function deviceRead(): { entries: DeviceAccess[]; damaged: boolean } | null {
  try {
    return readAccesses(window.localStorage);
  } catch {
    return null;
  }
}
export function deviceSave(access: DeviceAccess): boolean {
  try {
    return saveAccess(window.localStorage, access);
  } catch {
    return false;
  }
}
export function deviceForget(eventId: string, token: string): boolean {
  try {
    return forgetAccess(window.localStorage, eventId, token);
  } catch {
    return false;
  }
}

export function DeviceAccesses({
  eventId,
  onForgot,
  busy = false,
}: {
  eventId?: string;
  onForgot?: (eventId: string, token: string) => void;
  busy?: boolean;
}) {
  const [saved, setSaved] = useState<{ entries: DeviceAccess[]; damaged: boolean } | null>({
    entries: [],
    damaged: false,
  });
  const [message, setMessage] = useState("");
  useEffect(() => {
    const update = () => setSaved(deviceRead());
    update();
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [eventId]);
  const visible = saved?.entries.filter((entry) => !eventId || entry.eventId === eventId);
  if (saved && !saved.damaged && !visible?.length && !message) return null;
  return (
    <section className="card device-access" aria-label="Tu participación en este dispositivo">
      <h2>Tu participación en este dispositivo</h2>
      {saved === null ? (
        <p>No pudimos leer los accesos guardados en este navegador.</p>
      ) : (
        <>
          {saved.damaged && (
            <p role="alert">No pudimos leer uno o más accesos guardados. Los demás siguen disponibles.</p>
          )}
          <p>
            Estos enlaces son privados y dependen del almacenamiento de este navegador y dispositivo. En un
            dispositivo compartido otras personas podrían abrirlos.
          </p>
          {visible?.map((entry) => (
            <div className="device-entry" key={`${entry.eventId}.${entry.token}`}>
              <strong>
                {entry.name} · {entry.eventName}
              </strong>
              <span>{entry.confirmed ? "Inscripción confirmada" : "Inscripción pendiente de comprobar"}</span>
              <a className="text-button" href={`#me=${entry.eventId}.${entry.token}`}>
                Abrir enlace personal
              </a>
              {!entry.confirmed && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    const existing = readSession<PendingJoin>(pendingJoinKey(entry.eventId));
                    if (existing.unreadable || (existing.value && existing.value.participantToken !== entry.token)) {
                      setMessage("Ya hay otra solicitud pendiente en esta pestaña. Resuélvela antes de continuar.");
                      return;
                    }
                    if (
                      !storeSession(pendingJoinKey(entry.eventId), {
                        kind: "join",
                        eventId: entry.eventId,
                        inviteToken: entry.inviteToken,
                        name: entry.name,
                        partnerName: entry.partnerName,
                        participantToken: entry.token,
                      })
                    ) {
                      setMessage("No pudimos recuperar la solicitud en esta pestaña.");
                      return;
                    }
                    window.location.hash = `join=${entry.eventId}.${entry.inviteToken}`;
                    if (eventId === entry.eventId) window.location.reload();
                  }}
                >
                  Continuar registro pendiente
                </button>
              )}
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  if (!deviceForget(entry.eventId, entry.token)) {
                    setMessage("No pudimos olvidar el acceso en este navegador.");
                    return;
                  }
                  const pending = readSession<PendingJoin>(pendingJoinKey(entry.eventId));
                  const matching = pending.value?.participantToken === entry.token;
                  const cleaned = !matching || clearSession(pendingJoinKey(entry.eventId));
                  if (pending.unreadable || !cleaned) {
                    setMessage(
                      "El acceso se olvidó en este dispositivo, pero no pudimos limpiar una solicitud pendiente de esta pestaña.",
                    );
                  } else setMessage("");
                  setSaved(deviceRead());
                  if (!pending.unreadable && cleaned) onForgot?.(entry.eventId, entry.token);
                }}
              >
                Olvidar acceso de este dispositivo
              </button>
            </div>
          ))}
          <p>Olvidar un acceso no cancela la inscripción.</p>
        </>
      )}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}

export function ServerSettings({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState(getServerUrl());
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const android = isAndroid();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const normalized = normalizeServerUrl(url);
    if (!normalized) {
      setStatus("Escribe una dirección que empiece por http:// o https://.");
      return;
    }
    setBusy(true);
    setStatus("Comprobando el servidor…");
    try {
      const response = await fetch(`${normalized}/api/health`, { cache: "no-store" });
      const body: unknown = await response.json();
      if (!response.ok || !body || typeof body !== "object" || !("ok" in body) || body.ok !== true) {
        throw new Error("respuesta inesperada");
      }
      if (!saveServerUrl(normalized)) {
        setStatus("No pudimos guardar la dirección en este dispositivo.");
        return;
      }
      window.location.reload();
    } catch {
      setStatus("No pudimos conectar con ese servidor. Revisa la dirección y que el servidor esté en ejecución.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="dialog-content" onSubmit={(event) => void submit(event)} noValidate>
      <p className="eyebrow">{android ? "Aplicación para Android" : "Aplicación de escritorio"}</p>
      <h1 id="server-settings-title">Dirección del servidor</h1>
      <p>
        {android
          ? "La aplicación se conecta al servidor de Entre Nosotros donde viven los eventos. Escribe la dirección pública HTTPS del servidor. Para pruebas locales en la red usa la compilación de depuración."
          : "La aplicación se conecta al servidor de Entre Nosotros donde viven los eventos. Usa la dirección pública del servidor o una dirección local si lo ejecutas en este equipo."}
      </p>
      <label htmlFor="server-url">URL del servidor</label>
      <input
        id="server-url"
        type="url"
        inputMode="url"
        autoComplete="url"
        placeholder="https://eventos.ejemplo.com"
        value={url}
        onChange={(event) => {
          setUrl(event.target.value);
          setStatus("");
        }}
        disabled={busy}
      />
      <p className="field-help">Al guardar se comprobará la conexión y se recargará la aplicación.</p>
      {status && (
        <p className="form-error" role="alert">
          {status}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button button-secondary" type="button" onClick={onClose} disabled={busy}>
          Cancelar
        </button>
        <button className="button" type="submit" disabled={busy}>
          {busy ? "Comprobando…" : "Guardar y recargar"}
        </button>
      </div>
    </form>
  );
}
