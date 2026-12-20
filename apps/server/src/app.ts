import type { Database } from "bun:sqlite";
import { statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { AppError } from "@entre-nosotros/core";
import type { ServerEnv } from "./env.ts";
import { bearer, corsHeaders, jsonBody, respond } from "./http.ts";
import { createEvent, mutateEvent, queryFamily, readEvent } from "./service.ts";
import { hash, sameHash } from "@entre-nosotros/core";

export interface AppOptions {
  db: Database;
  env: ServerEnv;
}

async function ownerAllowed(request: Request, env: ServerEnv): Promise<boolean> {
  if (!env.ownerKey) return true;
  const provided = request.headers.get("X-Owner-Key") ?? "";
  return sameHash(await hash(provided), await hash(env.ownerKey));
}

async function serveStatic(request: Request, env: ServerEnv, pathname: string): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "Método no permitido." }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, HEAD" },
    });
  }
  const root = resolve(env.webDist);
  let relative: string;
  try {
    relative = decodeURIComponent(pathname);
  } catch {
    relative = pathname;
  }
  if (relative.includes("\0")) return new Response("Not found", { status: 404 });
  let target = resolve(root, relative.replace(/^[/\\]+/, ""));
  if (target !== root && !target.startsWith(root + sep)) return new Response("Not found", { status: 404 });
  let isDirectory = false;
  try {
    isDirectory = statSync(target).isDirectory();
  } catch {
    isDirectory = false;
  }
  const indexFile = resolve(root, "index.html");
  if (target === root || isDirectory) target = indexFile;
  let file = Bun.file(target);
  if (!(await file.exists())) {
    target = indexFile;
    file = Bun.file(target);
    if (!(await file.exists())) return new Response("Not found", { status: 404 });
  }
  const headers = new Headers({
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy":
      "default-src 'self'; connect-src 'self' https: http: ws: wss:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  });
  if (target === indexFile) {
    headers.set("Cache-Control", "no-cache");
  } else if (pathname.startsWith("/assets/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else {
    headers.set("Cache-Control", "public, max-age=3600");
  }
  if (file.type) headers.set("Content-Type", file.type);
  if (request.method === "HEAD") return new Response(null, { status: 200, headers });
  return new Response(file, { status: 200, headers });
}

export function createApp({ db, env }: AppOptions): (request: Request) => Promise<Response> {
  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }
    try {
      if (pathname === "/api/health" && request.method === "GET") {
        return await respond(async () => ({ ok: true }), request, env);
      }
      if (pathname === "/api/config" && request.method === "GET") {
        return await respond(async () => ({ ownerKeyRequired: Boolean(env.ownerKey) }), request, env);
      }
      if (pathname === "/api/events") {
        if (request.method !== "POST") {
          return await respond(async () => {
            throw new AppError(405, "Método no permitido.");
          }, request, env);
        }
        return await respond(async () => {
          if (!(await ownerAllowed(request, env))) {
            throw new AppError(401, "La clave de organización no es correcta.");
          }
          const body = await jsonBody(request, env);
          return createEvent(db, body, env.encryptionKey);
        }, request, env);
      }
      const eventMatch = /^\/api\/events\/([^/]+)$/.exec(pathname);
      if (eventMatch) {
        let id: string;
        try {
          id = decodeURIComponent(eventMatch[1]!);
        } catch {
          id = eventMatch[1]!;
        }
        if (request.method === "GET") {
          const view = url.searchParams.get("view");
          return await respond(
            async () => readEvent(db, id, bearer(request), view, env.encryptionKey),
            request,
            env,
          );
        }
        if (request.method === "POST") {
          const view = url.searchParams.get("view");
          const token = bearer(request);
          return await respond(async () => {
            const body = await jsonBody(request, env);
            return view === "family"
              ? queryFamily(db, id, token, body, env.encryptionKey)
              : mutateEvent(db, id, token, body, env.encryptionKey);
          }, request, env);
        }
        return await respond(async () => {
          throw new AppError(405, "Método no permitido.");
        }, request, env);
      }
      if (pathname.startsWith("/api/")) {
        return await respond(async () => {
          throw new AppError(404, "No encontramos este recurso.");
        }, request, env);
      }
      if (env.webDist) return await serveStatic(request, env, pathname);
      return new Response("Not found", { status: 404 });
    } catch (error) {
      const reference = crypto.randomUUID();
      console.error("event_request_failed", {
        type: error instanceof Error ? error.name : "UnknownError",
        reference,
      });
      return Response.json(
        {
          error: "No pudimos completar la operación. Inténtalo de nuevo; conserva tu enlace privado.",
          reference,
        },
        { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } },
      );
    }
  };
}
