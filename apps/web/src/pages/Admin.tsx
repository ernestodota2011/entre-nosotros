import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, actionUrl, api, viewUrl, type AdminView, type EventSummary } from "../api.ts";
import { publicLink } from "../config.ts";
import {
  CopyField,
  ErrorCard,
  EventMeta,
  Loading,
  Notice,
  inviteTokenFrom,
  type Route,
} from "../ui.tsx";

export function Admin({ route }: { route: Extract<Route, { kind: "admin" }> }) {
  const [data, setData] = useState<AdminView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [pair, setPair] = useState({ a: "", b: "" });
  const [inviteLink, setInviteLink] = useState("");
  const [inviteError, setInviteError] = useState("");
  const drawDialog = useRef<HTMLDialogElement>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const loadId = useRef(0);
  const actionLock = useRef(false);
  const adminLink = useMemo(() => publicLink(`admin=${route.eventId}.${route.token}`), [route]);

  async function load() {
    const requestId = ++loadId.current;
    try {
      setError("");
      const next = await api<AdminView>(viewUrl(route.eventId, "admin"), route.token);
      if (requestId === loadId.current) setData(next);
    } catch (caught) {
      if (requestId === loadId.current) {
        if (caught instanceof ApiError && [401, 403, 404].includes(caught.status)) setData(null);
        setError(caught instanceof Error ? caught.message : "No fue posible cargar el evento.");
      }
    }
  }

  useEffect(() => {
    let current = true;
    void load();
    void inviteTokenFrom(route.token)
      .then((token) => {
        if (current) setInviteLink(publicLink(`join=${route.eventId}.${token}`));
      })
      .catch(() => {
        if (current) {
          setInviteError(
            "No pudimos generar el enlace de registro. Abre la página mediante HTTPS o usa otro navegador actualizado.",
          );
        }
      });
    return () => {
      current = false;
    };
  }, [route.eventId, route.token]);

  async function action(body: Record<string, unknown> | Record<string, unknown>[], key: string) {
    if (actionLock.current) return false;
    const operations = Array.isArray(body) ? body : [body];
    if (
      operations[0]?.action === "remove" &&
      !window.confirm("¿Quitar esta persona del intercambio? Perderá su enlace privado.")
    ) {
      return false;
    }
    actionLock.current = true;
    setBusy(key);
    setMessage("");
    try {
      for (const operation of operations) {
        await api<{ ok: true }>(actionUrl(route.eventId), route.token, {
          method: "POST",
          body: JSON.stringify(operation),
        });
      }
      if (operations[0]?.action !== "delete") {
        setMessage("Cambios guardados.");
        await load();
      }
      return true;
    } catch (caught) {
      setMessage(
        `${operations.length > 1 ? "Revisa ambos campos: alguno pudo guardarse. " : ""}${caught instanceof Error ? caught.message : "No fue posible guardar los cambios."}`,
      );
      if (operations.length > 1) await load();
      return false;
    } finally {
      actionLock.current = false;
      setBusy("");
    }
  }

  if (error && !data) return <ErrorCard error={error} home retry={() => void load()} />;
  if (!data) return <Loading />;
  const byId = new Map(data.participants.map((participant) => [participant.id, participant]));
  const canDraw =
    data.participants.length >= 3 && data.event.status === "open" && data.unresolvedPartners.length === 0;
  const familyLink = publicLink(`familia=${route.eventId}.${data.familyToken}`);
  const familyMessage =
    "🎁 ¡Ya puedes descubrir tu amigo secreto! Abre el enlace, elige o busca tu nombre y confirma que eres tú. Guarda el secreto y no compartas el enlace fuera del grupo.\n" +
    familyLink;
  return (
    <div className="app-layout">
      <section className="card event-card">
        <EventMeta event={data.event as EventSummary} />
        {data.event.status === "drawn" && (
          <div className="links-stack">
            <CopyField
              label="Enlace para el grupo familiar"
              value={familyLink}
              help="Para quienes perdieron su enlace personal."
            />
            <Notice tone="warning">
              Compártelo solo con la familia. Cualquiera con este enlace puede consultar el resultado de otra persona
              si escribe su nombre.
            </Notice>
            <button
              className="button"
              type="button"
              onClick={() =>
                window.open("https://wa.me/?text=" + encodeURIComponent(familyMessage), "_blank", "noopener,noreferrer")
              }
            >
              Compartir por WhatsApp
            </button>
          </div>
        )}
        <Notice tone="warning">
          El enlace de organización da acceso al evento. Guárdalo y no lo compartas.
        </Notice>
        {inviteError && <Notice tone="warning">{inviteError}</Notice>}
        <div className="links-stack">
          <CopyField label="Tu enlace de organización" value={adminLink} help="Solo para ti." />
          {inviteLink && data.event.status === "open" && (
            <CopyField
              label="Enlace de registro"
              value={inviteLink}
              help="Compártelo con quienes participarán."
            />
          )}
        </div>
      </section>
      <section className="card" aria-labelledby="participants-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Lista familiar</p>
            <h2 id="participants-title">
              Participantes <span>{data.participants.length}/50</span>
            </h2>
          </div>
          <div className="heading-actions">
            {data.event.status === "open" && <span className="status-chip">Registro abierto</span>}
            <button className="text-button" type="button" onClick={() => void load()} disabled={Boolean(busy)}>
              Actualizar
            </button>
          </div>
        </div>
        <p className="card-intro">
          Revisa los hogares y las parejas antes de sortear. Los datos se guardan protegidos y no se muestran a otros
          participantes.
        </p>
        {data.participants.length === 0 ? (
          <div className="empty-state">Aún no hay registros. Comparte el enlace de registro cuando quieras.</div>
        ) : (
          <ul className="participant-list">
            {data.participants.map((participant) => (
              <li key={participant.id} className="participant-row">
                <div className="participant-info">
                  <strong>{participant.name}</strong>
                  <span>
                    {participant.partnerName ? `Pareja: ${participant.partnerName}` : "Sin pareja declarada"}
                  </span>
                </div>
                {data.event.status === "open" ? (
                  <form
                    className="participant-actions"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      await action(
                        {
                          action: "participant",
                          participantId: participant.id,
                          household: String(form.get("household") ?? ""),
                          partnerName: String(form.get("partner") ?? ""),
                        },
                        `participant-${participant.id}`,
                      );
                    }}
                  >
                    <label htmlFor={`home-${participant.id}`}>
                      Hogar
                      <input
                        id={`home-${participant.id}`}
                        name="household"
                        maxLength={40}
                        defaultValue={participant.household}
                        placeholder="Ej. Casa Pérez"
                      />
                    </label>
                    <label htmlFor={`partner-${participant.id}`}>
                      Pareja
                      <input
                        id={`partner-${participant.id}`}
                        name="partner"
                        maxLength={60}
                        defaultValue={participant.partnerName}
                        placeholder="Nombre de pareja"
                      />
                    </label>
                    <button className="button button-small button-quiet" type="submit" disabled={Boolean(busy)}>
                      Guardar
                    </button>
                    <button
                      className="text-button danger-text"
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void action({ action: "remove", participantId: participant.id }, `remove-${participant.id}`)
                      }
                    >
                      Quitar
                    </button>
                  </form>
                ) : (
                  <span className="muted-text">{participant.household || "Sin hogar indicado"}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {(message || error) && (
          <p className="action-message" role="status">
            {error || message}
          </p>
        )}
      </section>
      {data.unresolvedPartners.length > 0 && (
        <section className="card unresolved-card" aria-labelledby="partners-pending-title">
          <p className="eyebrow">Revisión necesaria</p>
          <h2 id="partners-pending-title">Parejas pendientes</h2>
          <p className="card-intro">
            Estas declaraciones no coinciden aún con un registro. Corrige el nombre o espera a que esa persona se
            registre. No podrás sortear mientras haya pendientes.
          </p>
          <ul className="exclusion-list">
            {data.unresolvedPartners.map((item) => (
              <li key={item.participantId}>
                <span>
                  {item.participantName} indicó a {item.partnerName}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.event.status === "open" && (
        <>
          <section className="card" aria-labelledby="exclusions-title">
            <p className="eyebrow">Evitar intercambios</p>
            <h2 id="exclusions-title">Parejas y excepciones</h2>
            <p className="card-intro">
              Los integrantes de un mismo hogar se excluyen automáticamente. Si escribes un hogar, usa siempre la misma
              grafía: “Casa Pérez” y “Casa Perez” son distintos.
            </p>
            <form
              className="pair-form"
              onSubmit={async (event) => {
                event.preventDefault();
                if (!pair.a || !pair.b || pair.a === pair.b) {
                  setMessage("Elige dos personas diferentes.");
                  return;
                }
                if (await action({ action: "exclusion", a: pair.a, b: pair.b, enabled: true }, "pair")) {
                  setPair({ a: "", b: "" });
                }
              }}
            >
              <label>
                <span>Primera persona</span>
                <select
                  value={pair.a}
                  onChange={(event) => setPair((current) => ({ ...current, a: event.target.value }))}
                >
                  <option value="">Elige una persona</option>
                  {data.participants.map((participant) => (
                    <option key={participant.id} value={participant.id}>
                      {participant.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Segunda persona</span>
                <select
                  value={pair.b}
                  onChange={(event) => setPair((current) => ({ ...current, b: event.target.value }))}
                >
                  <option value="">Elige una persona</option>
                  {data.participants.map((participant) => (
                    <option key={participant.id} value={participant.id}>
                      {participant.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button button-secondary" type="submit" disabled={Boolean(busy)}>
                Añadir restricción
              </button>
            </form>
            {data.exclusions.length > 0 && (
              <ul className="exclusion-list">
                {data.exclusions.map(([a, b]) => (
                  <li key={`${a}-${b}`}>
                    <span>
                      {byId.get(a)?.name ?? "Persona eliminada"} y {byId.get(b)?.name ?? "Persona eliminada"}
                    </span>
                    <button
                      className="text-button"
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void action({ action: "exclusion", a, b, enabled: false }, `remove-pair-${a}-${b}`)
                      }
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="card draw-card">
            <p className="eyebrow">Paso final</p>
            <h2>Haz el sorteo</h2>
            <p>
              {canDraw
                ? "Cada persona dará y recibirá un regalo. Después podrás compartir el enlace de consulta por nombre con la familia."
                : data.unresolvedPartners.length > 0
                  ? "Resuelve las parejas pendientes antes de hacer el sorteo."
                  : "Necesitas al menos tres participantes para hacer el sorteo."}
            </p>
            <button
              className="button"
              type="button"
              disabled={!canDraw || Boolean(busy)}
              onClick={() => drawDialog.current?.showModal()}
            >
              Sortear ahora
            </button>
          </section>
        </>
      )}
      {data.event.status === "drawn" && (
        <section className="card completed-card">
          <p className="eyebrow">Todo listo</p>
          <h2>El sorteo quedó cerrado.</h2>
          <p>
            Cada persona puede usar su enlace personal o buscar su nombre en el enlace del grupo familiar.
          </p>
        </section>
      )}
      <section className="delete-section">
        <button
          className="text-button danger-text"
          type="button"
          disabled={Boolean(busy)}
          onClick={() => deleteDialog.current?.showModal()}
        >
          Borrar este evento
        </button>
      </section>
      <dialog ref={drawDialog} aria-labelledby="draw-dialog-title">
        <form
          method="dialog"
          className="dialog-content"
          onSubmit={(event) => {
            event.preventDefault();
            drawDialog.current?.close();
            void action({ action: "draw" }, "draw");
          }}
        >
          <p className="eyebrow">Confirmación</p>
          <h1 id="draw-dialog-title">¿Hacer el sorteo ahora?</h1>
          <p>
            Después no podrás cambiar participantes ni restricciones. Las asignaciones quedarán guardadas.
          </p>
          <div className="dialog-actions">
            <button
              className="button button-secondary"
              type="button"
              autoFocus
              onClick={() => drawDialog.current?.close()}
            >
              Cancelar
            </button>
            <button className="button" type="submit">
              Confirmar sorteo
            </button>
          </div>
        </form>
      </dialog>
      <dialog ref={deleteDialog} aria-labelledby="delete-dialog-title">
        <form
          method="dialog"
          className="dialog-content"
          onSubmit={(event) => {
            event.preventDefault();
            deleteDialog.current?.close();
            void action({ action: "delete" }, "delete").then((deleted) => {
              if (deleted) window.location.hash = "";
            });
          }}
        >
          <p className="eyebrow">Acción irreversible</p>
          <h1 id="delete-dialog-title">¿Borrar este evento?</h1>
          <p>
            Se eliminarán los registros, las parejas declaradas y las asignaciones. Nadie podrá recuperar los enlaces.
          </p>
          <div className="dialog-actions">
            <button
              className="button button-secondary"
              type="button"
              autoFocus
              onClick={() => deleteDialog.current?.close()}
            >
              Cancelar
            </button>
            <button className="button button-danger" type="submit">
              Borrar evento
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
