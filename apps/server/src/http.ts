import { AppError } from "@entre-nosotros/core";
import { isOriginAllowed, type ServerEnv } from "./env.ts";

const baseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

export function bearer(request: Request): string {
  const authorization = request.headers.get("Authorization") ?? "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
}

export function corsHeaders(request: Request, env: ServerEnv): Record<string, string> {
  const origin = request.headers.get("Origin");
  if (!origin || !isOriginAllowed(origin, request.url, env)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Owner-Key",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function errorResponse(error: unknown, request: Request, env: ServerEnv): Response {
  const headers = new Headers({ ...baseHeaders, ...corsHeaders(request, env) });
  if (error instanceof AppError) {
    return Response.json({ error: error.message }, { status: error.status, headers });
  }
  const reference = crypto.randomUUID();
  console.error("event_request_failed", { type: error instanceof Error ? error.name : "UnknownError", reference });
  return Response.json(
    {
      error: "No pudimos completar la operación. Inténtalo de nuevo; conserva tu enlace privado.",
      reference,
    },
    { status: 503, headers },
  );
}

export async function respond(
  work: () => Promise<unknown>,
  request: Request,
  env: ServerEnv,
): Promise<Response> {
  try {
    const headers = new Headers({ ...baseHeaders, ...corsHeaders(request, env) });
    return Response.json(await work(), { headers });
  } catch (error) {
    return errorResponse(error, request, env);
  }
}

export async function jsonBody(request: Request, env: ServerEnv): Promise<unknown> {
  if (!isOriginAllowed(request.headers.get("Origin"), request.url, env)) {
    throw new AppError(403, "Abre el formulario desde esta página para continuar.");
  }
  const mediaType = request.headers.get("Content-Type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    throw new AppError(400, "El formato de la solicitud no es válido.");
  }
  if (!request.body) throw new AppError(400, "Faltan los datos del formulario.");
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) {
      await reader.cancel();
      throw new AppError(413, "El formulario supera el tamaño permitido.");
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new AppError(400, "No pudimos leer el formulario. Revisa los datos y vuelve a intentarlo.");
  }
}
