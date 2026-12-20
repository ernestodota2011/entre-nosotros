import { describe, expect, test } from "bun:test";
import { AppError } from "@entre-nosotros/core";
import { loadEnv } from "../src/env.ts";
import { bearer, jsonBody, respond } from "../src/http.ts";
import { rejectsWithStatus } from "./fixtures.ts";

const env = loadEnv({ EVENT_ENCRYPTION_KEY: "a".repeat(64) });

function request(body: BodyInit, headers: Record<string, string> = {}) {
  return new Request("https://family.example/api/events", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/json", Origin: "https://family.example", ...headers },
  });
}

describe("frontera HTTP", () => {
  test("exige origen permitido, JSON y datos legibles", async () => {
    expect(await jsonBody(request('{"name":"Familia"}'), env)).toEqual({ name: "Familia" });
    expect(await jsonBody(request("{}", { "Content-Type": "Application/JSON; charset=utf-8" }), env)).toEqual({});
    for (const mediaType of ["application/jsonp", "application/json-evil", "text/plain"]) {
      await rejectsWithStatus(jsonBody(request("{}", { "Content-Type": mediaType }), env), 400);
    }
    for (const headers of [{ Origin: "https://other.example" }, { Origin: "null" }, { Origin: "" }]) {
      await rejectsWithStatus(jsonBody(request("{}", headers), env), 403);
    }
    await rejectsWithStatus(jsonBody(request("{}", { "Content-Type": "text/plain" }), env), 400);
    await rejectsWithStatus(jsonBody(request("{"), env), 400);
    await rejectsWithStatus(jsonBody(request(new Uint8Array([0xff, 0xfe])), env), 400);
  });

  test("acepta orígenes Tauri y de desarrollo configurados", async () => {
    expect(await jsonBody(request("{}", { Origin: "http://tauri.localhost" }), env)).toEqual({});
    expect(await jsonBody(request("{}", { Origin: "http://localhost:5173" }), env)).toEqual({});
  });

  test("límite de 16KB se mide por bytes recibidos y cancela el stream excesivo", async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(9000));
        controller.enqueue(new Uint8Array(9000));
      },
      cancel() {
        cancelled = true;
      },
    });
    await rejectsWithStatus(jsonBody(request(stream, { "Content-Length": "2" }), env), 413);
    expect(cancelled).toBe(true);
  });

  test("errores esperados mantienen estado y no-store; bearer exige prefijo exacto", async () => {
    const response = await respond(
      async () => {
        throw new AppError(409, "Evento cerrado.");
      },
      request("{}"),
      env,
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Evento cerrado." });
    expect(response.headers.get("Cache-Control") ?? "").toMatch(/no-store/);
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(bearer(new Request("https://family.example", { headers: { Authorization: "Bearer privado" } }))).toBe(
      "privado",
    );
    expect(bearer(new Request("https://family.example", { headers: { Authorization: "Basic privado" } }))).toBe("");
  });

  test("error inesperado nunca revela detalles internos ni devuelve éxito", async () => {
    const logged: unknown[][] = [];
    const original = console.error;
    console.error = (...values: unknown[]) => {
      logged.push(values);
    };
    try {
      const response = await respond(
        async () => {
          throw new Error("valor-privado-de-control");
        },
        request("{}"),
        env,
      );
      expect(response.status).toBe(503);
      expect(await response.text()).not.toContain("valor-privado-de-control");
      expect(logged.length).toBe(1);
      expect(JSON.stringify(logged)).not.toContain("valor-privado-de-control");
    } finally {
      console.error = original;
    }
  });
});
