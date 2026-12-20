import { getServerUrl } from "./config.ts";

export type EventSummary = {
  id: string;
  name: string;
  date: string;
  budget: string;
  status: "open" | "drawn";
};
export type Participant = {
  id: string;
  name: string;
  household: string;
  partnerName: string;
};
export type AdminView = {
  familyToken: string;
  event: EventSummary;
  participants: Participant[];
  exclusions: [string, string][];
  unresolvedPartners: {
    participantId: string;
    participantName: string;
    partnerName: string;
  }[];
};
export type JoinView = { event: EventSummary; count: number };
export type MeView = {
  event: EventSummary;
  participantName: string;
  recipientName: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, token = "", init?: RequestInit): Promise<T> {
  const server = getServerUrl();
  if (!server) throw new Error("Configura la dirección del servidor antes de continuar.");
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12_000);
  let response: Response;
  let body: T & { error?: string };
  try {
    response = await fetch(`${server}${path}`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...init?.headers,
      },
    });
    try {
      const parsed: unknown = await response.json();
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("El servidor respondió con un formato inesperado. Reintenta la acción.");
      }
      body = parsed as T & { error?: string };
    } catch (caught) {
      if (controller.signal.aborted) throw caught;
      throw new Error("El servidor respondió con un formato inesperado. Reintenta la acción.");
    }
  } catch (caught) {
    if (controller.signal.aborted) {
      throw new Error("La solicitud tardó demasiado. Revisa tu conexión y reintenta.");
    }
    if (caught instanceof TypeError) throw new Error("No fue posible conectar con el evento.");
    throw caught;
  } finally {
    window.clearTimeout(timeout);
  }
  if (!response.ok) {
    throw new ApiError(
      typeof body.error === "string" && body.error ? body.error : "No fue posible completar esta acción.",
      response.status,
    );
  }
  return body;
}

export const viewUrl = (id: string, view: "admin" | "join" | "me" | "family") =>
  `/api/events/${encodeURIComponent(id)}?view=${view}`;
export const actionUrl = (id: string) => `/api/events/${encodeURIComponent(id)}`;
