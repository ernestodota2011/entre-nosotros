import { useEffect, useRef, useState } from "react";
import { ApiError, actionUrl, api, viewUrl, type JoinView } from "../api.ts";
import {
  DeviceAccesses,
  ErrorCard,
  EventMeta,
  Loading,
  clearSession,
  deviceForget,
  deviceSave,
  makeToken,
  pendingJoinKey,
  readSession,
  storeSession,
  type PendingJoin,
  type Route,
} from "../ui.tsx";

function isPendingJoin(value: unknown, eventId: string, inviteToken: string): value is PendingJoin {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<PendingJoin>;
  return (
    item.kind === "join" &&
    item.eventId === eventId &&
    item.inviteToken === inviteToken &&
    /^[a-f0-9]{64}$/i.test(item.participantToken ?? "") &&
    typeof item.name === "string" &&
    typeof item.partnerName === "string"
  );
}

export function Join({ route }: { route: Extract<Route, { kind: "join" }> }) {
  const [data, setData] = useState<JoinView | null>(null);
  const [name, setName] = useState("");
  const [hasPartner, setHasPartner] = useState(false);
  const [partnerName, setPartnerName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingJoin | null>(null);
  const [storageIssue, setStorageIssue] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const joining = useRef(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  function handleForgot(eventId: string, token: string) {
    if (eventId === route.eventId && !joining.current) {
      setPending((current) => (current?.participantToken === token ? null : current));
    }
  }

  useEffect(() => {
    let current = true;
    setError("");
    void api<JoinView>(viewUrl(route.eventId, "join"), route.token)
      .then((next) => {
        if (current) setData(next);
      })
      .catch(
        (caught) =>
          current &&
          setError(caught instanceof Error ? caught.message : "No fue posible abrir el registro."),
      );
    const saved = readSession<PendingJoin>(pendingJoinKey(route.eventId));
    const valid = saved.value && isPendingJoin(saved.value, route.eventId, route.token);
    setStorageIssue(saved.unreadable || Boolean(saved.value && !valid));
    setPending(valid ? saved.value : null);
    setStorageReady(true);
    return () => {
      current = false;
    };
  }, [route.eventId, route.token, loadAttempt]);

  async function join(saved?: PendingJoin) {
    if (joining.current || !storageReady) return;
    if (storageIssue) {
      setError(
        "No pudimos leer una solicitud pendiente en este navegador. Habilita el almacenamiento de sesión y vuelve a abrir esta página para no sobrescribirla.",
      );
      return;
    }
    if (!saved && pending) {
      setError("Tienes un registro pendiente. Reinténtalo o descártalo antes de crear otro enlace.");
      return;
    }
    const fresh = () => {
      if (!name.trim() || name.trim().length > 60) {
        setError("Escribe tu nombre, con un máximo de 60 caracteres. Usa apellido o apodo si se repite.");
        return null;
      }
      if (hasPartner && (!partnerName.trim() || partnerName.trim().length > 60)) {
        setError("Escribe el nombre de tu pareja tal como se registrará en el intercambio.");
        return null;
      }
      return {
        kind: "join" as const,
        eventId: route.eventId,
        inviteToken: route.token,
        name: name.trim(),
        partnerName: hasPartner ? partnerName.trim() : "",
        participantToken: makeToken(),
      };
    };
    let payload: PendingJoin | null;
    try {
      if (!saved && (!window.isSecureContext || !globalThis.crypto?.getRandomValues)) {
        throw new Error("crypto unavailable");
      }
      payload = saved ?? fresh();
    } catch {
      setError(
        "No es posible crear tu enlace seguro en este navegador. Abre la página mediante HTTPS o usa otro navegador actualizado.",
      );
      return;
    }
    if (!payload) return;
    joining.current = true;
    setBusy(true);
    setError("");
    if (!storeSession(pendingJoinKey(route.eventId), payload)) {
      joining.current = false;
      setBusy(false);
      setError("Tu navegador bloqueó el guardado local. Permite el almacenamiento de sesión para registrarte.");
      return;
    }
    setPending(payload);
    const localSaved = deviceSave({
      eventId: route.eventId,
      token: payload.participantToken,
      eventName: data?.event.name ?? "",
      name: payload.name,
      confirmed: false,
      inviteToken: route.token,
      partnerName: payload.partnerName,
    });
    if (!localSaved) {
      setError(
        "Este navegador no guardó el acceso para futuras visitas. Guarda o comparte tu enlace privado al terminar.",
      );
    }
    try {
      await api<{ ok: true }>(actionUrl(route.eventId), route.token, {
        method: "POST",
        body: JSON.stringify({
          action: "join",
          name: payload.name,
          partnerName: payload.partnerName,
          participantToken: payload.participantToken,
        }),
      });
      deviceSave({
        eventId: route.eventId,
        token: payload.participantToken,
        eventName: data?.event.name ?? "",
        name: payload.name,
        confirmed: true,
      });
      if (!clearSession(pendingJoinKey(route.eventId))) {
        window.alert(
          "Tu registro quedó confirmado. Tu enlace privado sigue activo, pero no pudimos limpiar la solicitud pendiente de este navegador.",
        );
      }
      window.location.hash = `me=${route.eventId}.${payload.participantToken}`;
    } catch (caught) {
      if (!saved && caught instanceof ApiError && (caught.status === 400 || caught.status === 409)) {
        const cleanedSession = clearSession(pendingJoinKey(route.eventId));
        const cleanedDevice = deviceForget(route.eventId, payload.participantToken);
        setPending(null);
        if (!cleanedSession || !cleanedDevice) {
          setError("El registro no se completó y no pudimos limpiar todos los datos pendientes de este navegador.");
          return;
        }
      }
      setError(
        caught instanceof Error ? caught.message : "No fue posible completar tu registro. Puedes reintentarlo.",
      );
    } finally {
      joining.current = false;
      setBusy(false);
    }
  }

  if (error && !data) {
    return <ErrorCard error={error} home retry={() => setLoadAttempt((value) => value + 1)} />;
  }
  if (!data) return <Loading />;
  if (data.event.status === "drawn") {
    return (
      <div className="narrow-layout">
        <DeviceAccesses eventId={route.eventId} onForgot={handleForgot} busy={busy} />
        <section className="card completed-card">
          <p className="eyebrow">Registro cerrado</p>
          <h1>El sorteo ya fue realizado.</h1>
          <p>Abre tu enlace personal o pide el enlace del grupo familiar para buscarte por nombre.</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {pending && (
            <div className="retry-box">
              <strong>¿Tu registro se interrumpió antes del sorteo?</strong>
              <span>Prueba recuperar esta misma solicitud sin generar otro enlace.</span>
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => void join(pending)}
              >
                Reintentar registro
              </button>
            </div>
          )}
        </section>
      </div>
    );
  }
  return (
    <div className="narrow-layout">
      <DeviceAccesses eventId={route.eventId} onForgot={handleForgot} busy={busy} />
      <section className="card event-card">
        <EventMeta event={data.event} />
        <p className="participant-count">
          {data.count} {data.count === 1 ? "persona registrada" : "personas registradas"}
        </p>
      </section>
      <section className="card" aria-labelledby="join-title">
        <p className="eyebrow">Registro</p>
        <h1 id="join-title">Únete al intercambio</h1>
        <p className="card-intro">
          Usa un nombre único. Si alguien comparte tu nombre, agrega un apellido o apodo.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void join();
          }}
          noValidate
        >
          <label htmlFor="participant-name">Tu nombre</label>
          <input
            id="participant-name"
            autoComplete="name"
            maxLength={60}
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Tu nombre completo"
          />
          <label className="checkbox-field" htmlFor="has-partner">
            <input
              id="has-partner"
              type="checkbox"
              checked={hasPartner}
              onChange={(event) => setHasPartner(event.target.checked)}
            />
            <span>Mi pareja también participa</span>
          </label>
          {hasPartner && (
            <>
              <label htmlFor="partner-name">Nombre de tu pareja</label>
              <input
                id="partner-name"
                autoComplete="off"
                maxLength={60}
                required
                value={partnerName}
                onChange={(event) => setPartnerName(event.target.value)}
                placeholder="Tal como se registrará"
                aria-describedby="partner-help"
              />
              <p id="partner-help" className="field-help">
                Escribe exactamente el mismo nombre que usará tu pareja al registrarse.
              </p>
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="button" type="submit" disabled={busy}>
            {busy ? "Registrando…" : "Unirme al intercambio"}
          </button>
        </form>
        {pending && !busy && (
          <div className="retry-box">
            <strong>¿Se interrumpió el registro?</strong>
            <span>Tu solicitud sigue guardada en este navegador.</span>
            <button className="text-button" type="button" onClick={() => void join(pending)}>
              Reintentar registro
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
