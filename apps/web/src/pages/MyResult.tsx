import { useEffect, useState } from "react";
import { ApiError, api, viewUrl, type MeView } from "../api.ts";
import { publicLink } from "../config.ts";
import {
  CopyField,
  DeviceAccesses,
  ErrorCard,
  Loading,
  clearSession,
  deviceForget,
  deviceRead,
  deviceSave,
  eventDetails,
  pendingJoinKey,
  readSession,
  type PendingJoin,
  type Route,
} from "../ui.tsx";

export function MyResult({ route }: { route: Extract<Route, { kind: "me" }> }) {
  const [data, setData] = useState<MeView | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [stored, setStored] = useState(false);
  const link = publicLink(`me=${route.eventId}.${route.token}`);

  useEffect(() => {
    let current = true;
    setError("");
    void api<MeView>(viewUrl(route.eventId, "me"), route.token)
      .then((next) => {
        if (current) {
          setData(next);
          setStored(
            deviceSave({
              eventId: route.eventId,
              token: route.token,
              eventName: next.event.name,
              name: next.participantName,
              confirmed: true,
            }),
          );
          const pending = readSession<PendingJoin>(pendingJoinKey(route.eventId));
          if (
            pending.unreadable ||
            (pending.value?.participantToken === route.token && !clearSession(pendingJoinKey(route.eventId)))
          ) {
            setError("Tu registro está confirmado, pero no pudimos limpiar la solicitud pendiente de esta pestaña.");
          }
        }
      })
      .catch((caught) => {
        if (current) {
          const entry = deviceRead()?.entries.find(
            (item) => item.eventId === route.eventId && item.token === route.token,
          );
          if (
            caught instanceof ApiError &&
            caught.status === 404 &&
            entry?.confirmed &&
            !deviceForget(route.eventId, route.token)
          ) {
            setError("El enlace ya no está disponible y no pudimos quitarlo de este dispositivo.");
            return;
          }
          setError(caught instanceof Error ? caught.message : "No fue posible abrir tu resultado.");
        }
      });
    return () => {
      current = false;
    };
  }, [route.eventId, route.token, loadAttempt]);

  if (error && !data) {
    return (
      <>
        <ErrorCard error={error} home retry={() => setLoadAttempt((value) => value + 1)} />
        <DeviceAccesses eventId={route.eventId} />
      </>
    );
  }
  if (!data) return <Loading />;

  async function refresh() {
    setRefreshing(true);
    setError("");
    try {
      const next = await api<MeView>(viewUrl(route.eventId, "me"), route.token);
      setData(next);
      setStored(
        deviceSave({
          eventId: route.eventId,
          token: route.token,
          eventName: next.event.name,
          name: next.participantName,
          confirmed: true,
        }),
      );
    } catch (caught) {
      if (caught instanceof ApiError && [401, 403, 404].includes(caught.status)) setData(null);
      if (
        caught instanceof ApiError &&
        caught.status === 404 &&
        deviceRead()?.entries.find((item) => item.eventId === route.eventId && item.token === route.token)
          ?.confirmed &&
        !deviceForget(route.eventId, route.token)
      ) {
        setError("El enlace ya no está disponible y no pudimos quitarlo de este dispositivo.");
        return;
      }
      setError(caught instanceof Error ? caught.message : "No fue posible actualizar tu resultado.");
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="narrow-layout">
      <section className="card result-card">
        <p className="eyebrow">Tu enlace privado</p>
        <h1>Hola, {data.participantName}</h1>
        <p className="card-intro">
          Estás participando en <strong>{data.event.name}</strong>.
        </p>
        {eventDetails(data.event) && <p className="event-details">{eventDetails(data.event)}</p>}
        <button className="text-button" type="button" onClick={() => void refresh()} disabled={refreshing}>
          {refreshing ? "Actualizando…" : "Actualizar resultado"}
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {data.recipientName ? (
          <div className="reveal">
            <span>Te toca regalar a</span>
            <strong>{data.recipientName}</strong>
            <p>Guarda el secreto hasta el momento de celebrar.</p>
          </div>
        ) : (
          <div className="pending-result">
            <strong>Aún no hay resultado</strong>
            <p>
              La persona que organiza hará el sorteo cuando todos estén registrados. Vuelve a este mismo enlace
              después.
            </p>
          </div>
        )}
        <CopyField label="Guarda tu enlace" value={link} help="No lo compartas: da acceso a tu resultado." />
        <p className="field-help">
          {stored
            ? "Acceso guardado en este navegador y dispositivo. Puede desaparecer si borras sus datos o usas navegación privada."
            : "No pudimos guardar el acceso en este navegador. Copia el enlace para conservarlo."}{" "}
          Después del sorteo también puedes usar el enlace del grupo familiar y buscar tu nombre.
        </p>
        <p className="field-help">
          Quien reciba tu enlace podrá consultar tu resultado. WhatsApp te permitirá elegir el chat antes de enviarlo.
        </p>
        <button
          type="button"
          className="button button-secondary"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(link)}`, "_blank", "noopener,noreferrer")}
        >
          Enviar a mi WhatsApp
        </button>
      </section>
    </div>
  );
}
