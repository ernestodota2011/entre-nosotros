import { useEffect, useRef, useState } from "react";
import { api, viewUrl, type EventSummary } from "../api.ts";
import {
  ErrorCard,
  Loading,
  Notice,
  deviceRead,
  eventDetails,
  type Route,
} from "../ui.tsx";

function savedNames(eventId: string) {
  return (
    deviceRead()
      ?.entries.filter((item) => item.eventId === eventId && item.confirmed)
      .map((item) => item.name) ?? []
  );
}

export function Family({ route }: { route: Extract<Route, { kind: "familia" }> }) {
  const [event, setEvent] = useState<EventSummary | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState("");
  const [recipient, setRecipient] = useState("");
  const [error, setError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const key = "entre-nosotros:family-name:" + route.eventId;
  const url = viewUrl(route.eventId, "family");
  const active = useRef(false);

  useEffect(() => {
    let current = true;
    active.current = true;
    setError("");
    setEvent(null);
    void api<{ event: EventSummary }>(url, route.token)
      .then(({ event }) => {
        if (!current) return;
        setEvent(event);
        if (event.status !== "drawn") return;
        const saved = savedNames(route.eventId);
        try {
          const last = localStorage.getItem(key);
          if (last && last.length <= 60) saved.unshift(last);
        } catch {
          setStorageWarning("Este navegador no permite recordar tu nombre. Puedes consultarlo de todos modos.");
        }
        const unique = [...new Set(saved)];
        setOptions(unique);
        if (unique.length === 1) setSelected(unique[0]!);
      })
      .catch((caught) => {
        if (current) setError(caught instanceof Error ? caught.message : "No pudimos abrir el intercambio.");
      });
    return () => {
      current = false;
      active.current = false;
    };
  }, [attempt, url, key, route.eventId, route.token]);

  async function consult(action: "find" | "reveal") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ name?: string; recipientName?: string }>(url, route.token, {
        method: "POST",
        body: JSON.stringify({ action, name: action === "find" ? name : selected }),
      });
      if (!active.current) return;
      if (action === "find" && result.name) {
        setName("");
        setSelected(result.name);
      } else if (action === "reveal" && result.recipientName) {
        setRecipient(result.recipientName);
        try {
          localStorage.setItem(key, selected);
          setStorageWarning("");
        } catch {
          setStorageWarning("No pudimos recordar tu nombre en este navegador.");
        }
      } else {
        setError("No pudimos leer la respuesta. Vuelve a intentarlo.");
      }
    } catch (caught) {
      if (active.current) setError(caught instanceof Error ? caught.message : "No pudimos hacer la consulta.");
    } finally {
      if (active.current) setBusy(false);
    }
  }

  function changeName() {
    setRecipient("");
    setSelected("");
    setOptions([...new Set(savedNames(route.eventId))]);
    setName("");
    setError("");
    try {
      localStorage.removeItem(key);
    } catch {
      setStorageWarning("No pudimos borrar la selección guardada en este navegador.");
    }
  }

  if (!event && error) return <ErrorCard error={error} retry={() => setAttempt(attempt + 1)} />;
  if (!event) return <Loading />;
  return (
    <div className="narrow-layout family-layout">
      <section className="card family-card" aria-live="polite">
        <p className="eyebrow">{event.name}</p>
        {event.status === "open" ? (
          <>
            <h1>El sorteo aún no se ha hecho</h1>
            <p>Vuelve a este enlace cuando la familia haya hecho el sorteo.</p>
            <button type="button" className="button" onClick={() => setAttempt(attempt + 1)}>
              Actualizar
            </button>
          </>
        ) : recipient ? (
          <>
            <h1>¡Hola, {selected}!</h1>
            <div className="reveal">
              <span>Te toca regalar a</span>
              <strong>{recipient}</strong>
              <p>¡Guarda el secreto!</p>
            </div>
            <p>{eventDetails(event)}</p>
            <button className="button" type="button" onClick={() => setRecipient("")}>
              Ocultar resultado
            </button>
            <button className="text-button" type="button" onClick={changeName}>
              Olvidar selección
            </button>
          </>
        ) : selected ? (
          <>
            <h1>¿Eres {selected}?</h1>
            <p>Confirma que es tu nombre antes de abrir la sorpresa.</p>
            <button className="button" type="button" disabled={busy} onClick={() => void consult("reveal")}>
              {busy ? "Abriendo…" : "Descubrir mi amigo secreto"}
            </button>
            <button className="text-button" type="button" disabled={busy} onClick={changeName}>
              No soy yo, cambiar nombre
            </button>
          </>
        ) : (
          <>
            <h1>¿Quién eres?</h1>
            {options.length > 1 && (
              <>
                <p>Elige tu nombre si aparece aquí.</p>
                {options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className="button button-secondary"
                    disabled={busy}
                    onClick={() => {
                      setName("");
                      setError("");
                      setSelected(option);
                    }}
                  >
                    {option}
                  </button>
                ))}
              </>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void consult("find");
              }}
            >
              <label htmlFor="family-name">
                {options.length ? "O busca tu nombre" : "Escribe tu nombre o apodo"}
              </label>
              <input
                id="family-name"
                autoComplete="name"
                placeholder="Por ejemplo, María"
                required
                maxLength={80}
                disabled={busy}
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError("");
                }}
              />
              <button type="submit" className="button" disabled={busy || !name.trim()}>
                {busy ? "Buscando…" : "Buscar mi nombre"}
              </button>
            </form>
            <p className="field-help">
              No importa si olvidas las tildes. Busca solo tu nombre para mantener la sorpresa.
            </p>
          </>
        )}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        {storageWarning && <Notice tone="warning">{storageWarning}</Notice>}
      </section>
    </div>
  );
}
