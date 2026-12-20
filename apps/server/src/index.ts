import { openDatabase } from "./db.ts";
import { loadEnv } from "./env.ts";
import { createApp } from "./app.ts";

const env = loadEnv();

if (!env.encryptionKey || !/^[a-f0-9]{64}$/.test(env.encryptionKey)) {
  console.error("EVENT_ENCRYPTION_KEY no está configurada o no es válida (64 caracteres hexadecimales).");
  process.exit(1);
}

const db = openDatabase(env.dbPath);
const app = createApp({ db, env });

const server = Bun.serve({
  port: env.port,
  hostname: env.hostname,
  fetch: app,
  error(error) {
    const reference = crypto.randomUUID();
    console.error("server_request_failed", {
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
  },
});

console.log(`Entre Nosotros escuchando en http://${server.hostname}:${server.port}`);

function shutdown() {
  server.stop(true);
  db.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
