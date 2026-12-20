import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_EVENT_BUDGET,
  DEFAULT_EVENT_DATE,
  MAX_BUDGET_LENGTH,
  MAX_EVENT_NAME,
  isValidEventDate,
} from "@entre-nosotros/core";
import { ApiError, api } from "../api.ts";
import {
  DeviceAccesses,
  clearSession,
  inviteTokenFrom,
  makeToken,
  pendingCreateKey,
  readSession,
  storeSession,
  type PendingCreate,
} from "../ui.tsx";

function isPendingCreate(value: unknown): value is PendingCreate {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PendingCreate>;
  return (
    item.kind === "create" &&
    typeof item.id === "string" &&
    typeof item.name === "string" &&
    typeof item.date === "string" &&
    isValidEventDate(item.date) &&
    typeof item.budget === "string" &&
    item.budget.trim().length > 0 &&
    item.budget.length <= MAX_BUDGET_LENGTH &&
    typeof item.adminToken === "string" &&
    /^[a-f0-9]{64}$/i.test(item.adminToken) &&
    typeof item.inviteToken === "string" &&
    /^[a-f0-9]{64}$/i.test(item.inviteToken)
  );
}

export function Home() {
  const [name, setName] = useState("");
  const [date, setDate] = useState(DEFAULT_EVENT_DATE);
  const [budget, setBudget] = useState(DEFAULT_EVENT_BUDGET);
  const [ownerKey, setOwnerKey] = useState("");
  const [ownerKeyRequired, setOwnerKeyRequired] = useState(false);
  const [configError, setConfigError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingCreate | null>(null);
  const [storageIssue, setStorageIssue] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const creating = useRef(false);

  useEffect(() => {
    const saved = readSession<PendingCreate>(pendingCreateKey);
    const valid = saved.value && isPendingCreate(saved.value);
    setPending(valid ? saved.value : null);
    setStorageIssue(saved.unreadable || Boolean(saved.value && !valid));
    setStorageReady(true);

    let current = true;
    void api<{ ownerKeyRequired: boolean }>("/api/config")
      .then((config) => {
        if (current) setOwnerKeyRequired(Boolean(config.ownerKeyRequired));
      })
      .catch((caught) => {
        if (current) {
          setConfigError(
            caught instanceof Error && caught.message
              ? caught.message
              : "No pudimos consultar la configuración del servidor. Puedes intentar crear el intercambio.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, []);

  async function create(saved?: PendingCreate) {
    if (creating.current || !storageReady) return;
    if (storageIssue) {
      setError(
        "No pudimos leer una solicitud pendiente en este navegador. Habilita el almacenamiento de sesión y vuelve a abrir esta página para no sobrescribirla.",
      );
      return;
    }
    if (!saved && pending) {
      setError("Tienes una creación pendiente. Reinténtala o descártala antes de crear otra.");
      return;
    }
    if (ownerKeyRequired && !ownerKey.trim()) {
      setError("Escribe la clave de organización para crear el intercambio.");
      return;
    }
    const fresh = () => {
      const cleanName = name.trim();
      const cleanBudget = budget.trim();
      if (!cleanName) {
        setError("Escribe un nombre para el intercambio.");
        return null;
      }
      if (cleanName.length > MAX_EVENT_NAME) {
        setError(`El nombre puede tener hasta ${MAX_EVENT_NAME} caracteres.`);
        return null;
      }
      if (!isValidEventDate(date)) {
        setError("Elige una fecha válida para el intercambio.");
        return null;
      }
      if (!cleanBudget) {
        setError("Escribe el presupuesto del intercambio.");
        return null;
      }
      if (cleanBudget.length > MAX_BUDGET_LENGTH) {
        setError(`El presupuesto puede tener hasta ${MAX_BUDGET_LENGTH} caracteres.`);
        return null;
      }
      return {
        kind: "create" as const,
        id: crypto.randomUUID(),
        name: cleanName,
        date,
        budget: cleanBudget,
        adminToken: makeToken(),
        inviteToken: "",
      };
    };
    let basic: PendingCreate | null;
    try {
      if (
        !saved &&
        (!window.isSecureContext ||
          !globalThis.crypto?.getRandomValues ||
          !globalThis.crypto?.randomUUID ||
          !globalThis.crypto?.subtle)
      ) {
        throw new Error("crypto unavailable");
      }
      basic = saved ?? fresh();
    } catch {
      setError(
        "No es posible crear enlaces seguros en este navegador. Abre la página mediante HTTPS o usa otro navegador actualizado.",
      );
      return;
    }
    if (!basic) return;
    creating.current = true;
    setBusy(true);
    setError("");
    try {
      const payload = {
        ...basic,
        inviteToken: basic.inviteToken || (await inviteTokenFrom(basic.adminToken)),
      };
      if (!storeSession(pendingCreateKey, payload)) {
        setError("Tu navegador bloqueó el guardado local. Permite el almacenamiento de sesión para crear el evento.");
        return;
      }
      setPending(payload);
      await api<{ event: { id: string } }>("/api/events", "", {
        method: "POST",
        headers: ownerKeyRequired ? { "X-Owner-Key": ownerKey.trim() } : undefined,
        body: JSON.stringify({
          id: payload.id,
          name: payload.name,
          date: payload.date,
          budget: payload.budget,
          adminToken: payload.adminToken,
          inviteToken: payload.inviteToken,
        }),
      });
      if (!clearSession(pendingCreateKey)) {
        window.alert(
          "El intercambio se creó. Tu enlace privado sigue activo, pero no pudimos limpiar la solicitud pendiente de este navegador.",
        );
      }
      window.location.hash = `admin=${payload.id}.${payload.adminToken}`;
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setOwnerKeyRequired(true);
        setError("La clave de organización no es correcta.");
      } else if (caught instanceof ApiError && caught.status === 403) {
        setError("El servidor no acepta solicitudes desde esta aplicación. Revisa la dirección del servidor.");
      } else {
        if (!saved && caught instanceof ApiError && (caught.status === 400 || caught.status === 409)) {
          clearSession(pendingCreateKey);
          setPending(null);
        }
        setError(
          caught instanceof Error
            ? caught.message
            : "No se pudo crear el evento. Puedes reintentarlo sin perder tu enlace.",
        );
      }
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <DeviceAccesses />
      <div className="home-layout">
        <section className="home-intro">
          <p className="eyebrow">Sorteo en familia</p>
          <h1>Un amigo secreto, sin papelitos perdidos.</h1>
          <p>
            Organiza el grupo y comparte una invitación. Cada persona guarda su propio enlace privado para descubrir a
            quién le toca regalar.
          </p>
          <picture className="gift-illustration" aria-hidden="true">
            <source media="(max-width: 720px)" srcSet="/christmas-gifts-mobile.webp" />
            <img src="/christmas-gifts.webp" width="1200" height="800" alt="" />
          </picture>
          <ol className="steps">
            <li>
              <span>1</span> Crea el intercambio.
            </li>
            <li>
              <span>2</span> Comparte el enlace de registro.
            </li>
            <li>
              <span>3</span> Haz el sorteo cuando todos estén listos.
            </li>
          </ol>
        </section>
        <section className="card create-card" aria-labelledby="create-title">
          <p className="eyebrow">Organiza</p>
          <h2 id="create-title">Crea un intercambio</h2>
          <p className="card-intro">
            Define el nombre, la fecha y el presupuesto del grupo. Tus enlaces privados se crean al confirmar.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
            noValidate
          >
            <label htmlFor="event-name">Nombre del intercambio</label>
            <input
              id="event-name"
              autoComplete="off"
              maxLength={MAX_EVENT_NAME}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Navidad en familia"
            />
            <div className="form-grid">
              <label htmlFor="event-date">
                Fecha del intercambio
                <input
                  id="event-date"
                  type="date"
                  required
                  min="2000-01-01"
                  max="2100-12-31"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                />
              </label>
              <label htmlFor="event-budget">
                Presupuesto
                <input
                  id="event-budget"
                  autoComplete="off"
                  maxLength={MAX_BUDGET_LENGTH}
                  required
                  value={budget}
                  onChange={(event) => setBudget(event.target.value)}
                  placeholder="$25 por persona"
                />
              </label>
            </div>
            {ownerKeyRequired && (
              <>
                <label htmlFor="owner-key">Clave de organización</label>
                <input
                  id="owner-key"
                  type="password"
                  autoComplete="off"
                  required
                  value={ownerKey}
                  onChange={(event) => setOwnerKey(event.target.value)}
                  placeholder="Clave definida en el servidor"
                />
                <p className="field-help">El servidor pide esta clave para crear eventos nuevos.</p>
              </>
            )}
            {configError && (
              <p className="field-help" role="status">
                {configError}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="button" type="submit" disabled={busy}>
              {busy ? "Creando…" : "Crear intercambio"}
            </button>
          </form>
          {pending && !busy && (
            <div className="retry-box">
              <strong>¿Se interrumpió la creación?</strong>
              <span>Conservamos una solicitud pendiente en este navegador.</span>
              <button className="text-button" type="button" onClick={() => void create(pending)}>
                Reintentar creación
              </button>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
