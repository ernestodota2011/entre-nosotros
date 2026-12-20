import { describe, expect, test } from "bun:test";
import { createApp } from "../src/app.ts";
import { loadEnv } from "../src/env.ts";
import { database, eventInput, token } from "./fixtures.ts";

function jsonRequest(url: string, options: RequestInit & { origin?: string } = {}) {
  const { origin, ...rest } = options;
  return new Request(url, {
    ...rest,
    headers: {
      Origin: origin ?? "https://family.example",
      ...(rest.body ? { "Content-Type": "application/json" } : {}),
      ...(rest.headers ?? {}),
    },
  });
}

describe("aplicación HTTP", () => {
  test("config pública, salud y preflight CORS", async () => {
    const db = database();
    try {
      const env = loadEnv({ EVENT_ENCRYPTION_KEY: token(), DB_PATH: ":memory:" });
      const app = createApp({ db, env });
      const health = await app(jsonRequest("https://family.example/api/health"));
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ ok: true });

      const config = await app(jsonRequest("https://family.example/api/config"));
      expect(config.status).toBe(200);
      expect(await config.json()).toEqual({ ownerKeyRequired: false });

      const preflight = await app(
        jsonRequest("https://family.example/api/events", {
          method: "OPTIONS",
          origin: "http://tauri.localhost",
          headers: { "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization" },
        }),
      );
      expect(preflight.status).toBe(204);
      expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("http://tauri.localhost");
      expect(preflight.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
    } finally {
      db.close();
    }
  });

  test("la clave de organización protege la creación cuando está configurada", async () => {
    const db = database();
    try {
      const env = loadEnv({ EVENT_ENCRYPTION_KEY: token(), DB_PATH: ":memory:", OWNER_KEY: "clave-familiar-secreta" });
      const app = createApp({ db, env });

      const config = await app(jsonRequest("https://family.example/api/config"));
      expect(await config.json()).toEqual({ ownerKeyRequired: true });

      const input = await eventInput();
      const denied = await app(
        jsonRequest("https://family.example/api/events", {
          method: "POST",
          body: JSON.stringify(input),
        }),
      );
      expect(denied.status).toBe(401);
      expect(await denied.json()).toEqual({ error: "La clave de organización no es correcta." });

      const wrong = await app(
        jsonRequest("https://family.example/api/events", {
          method: "POST",
          body: JSON.stringify(input),
          headers: { "X-Owner-Key": "otra" },
        }),
      );
      expect(wrong.status).toBe(401);

      const created = await app(
        jsonRequest("https://family.example/api/events", {
          method: "POST",
          body: JSON.stringify(input),
          headers: { "X-Owner-Key": "clave-familiar-secreta" },
        }),
      );
      expect(created.status).toBe(200);
      const body = await created.json();
      expect(body.event.name).toBe(input.name);
      expect(created.headers.get("Cache-Control")).toContain("no-store");

      const read = await app(
        jsonRequest(
          `https://family.example/api/events/${input.id}?view=admin`,
          { headers: { Authorization: `Bearer ${input.adminToken}` } },
        ),
      );
      expect(read.status).toBe(200);
      const admin = await read.json();
      expect(admin.familyToken).toMatch(/^[a-f0-9]{64}$/);
      expect(admin.participants).toEqual([]);
    } finally {
      db.close();
    }
  });

  test("rechaza orígenes ajenos en POST y no filtra datos en errores", async () => {
    const db = database();
    try {
      const env = loadEnv({ EVENT_ENCRYPTION_KEY: token(), DB_PATH: ":memory:" });
      const app = createApp({ db, env });
      const input = await eventInput();
      const response = await app(
        jsonRequest("https://family.example/api/events", {
          method: "POST",
          origin: "https://evil.example",
          body: JSON.stringify(input),
        }),
      );
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "Abre el formulario desde esta página para continuar." });
      expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
      expect(db.query<{ total: number }, []>("SELECT COUNT(*) AS total FROM events").get()?.total).toBe(0);

      const unknown = await app(jsonRequest("https://family.example/api/no-existe"));
      expect(unknown.status).toBe(404);
    } finally {
      db.close();
    }
  });

  test("sirve el frontend y bloquea traversal de archivos", async () => {
    const db = database();
    try {
      const env = loadEnv({
        EVENT_ENCRYPTION_KEY: token(),
        DB_PATH: ":memory:",
        WEB_DIST: new URL("../../web/dist", import.meta.url).pathname,
      });
      const app = createApp({ db, env });
      const traversal = await app(jsonRequest("https://family.example/..%2F..%2Fpackage.json"));
      expect(traversal.status).toBe(404);
    } finally {
      db.close();
    }
  });
});
