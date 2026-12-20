import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://tauri.localhost",
  "tauri://localhost",
  "https://tauri.localhost",
];

export interface ServerEnv {
  hostname: string;
  port: number;
  dbPath: string;
  webDist: string;
  encryptionKey: string | undefined;
  ownerKey: string | undefined;
  allowedOrigins: Set<string>;
}

function normalizeOrigin(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function loadEnv(source: Record<string, string | undefined> = process.env): ServerEnv {
  const port = Number(source.PORT ?? "8787");
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("PORT debe ser un número entero entre 0 y 65535.");
  }
  const allowedOrigins = new Set(DEFAULT_ALLOWED_ORIGINS);
  for (const raw of (source.ALLOWED_ORIGINS ?? "").split(",")) {
    const origin = normalizeOrigin(raw);
    if (origin) allowedOrigins.add(origin);
  }
  const dataDir = resolve(process.cwd(), "data");
  const dbPath = source.DB_PATH?.trim()
    ? resolve(process.cwd(), source.DB_PATH.trim())
    : resolve(dataDir, "entre-nosotros.sqlite");
  const webDist = source.WEB_DIST?.trim()
    ? resolve(process.cwd(), source.WEB_DIST.trim())
    : resolve(fileURLToPath(new URL("../../web/dist", import.meta.url)));
  const ownerKey = source.OWNER_KEY?.trim() ? source.OWNER_KEY : undefined;
  return {
    hostname: source.HOST?.trim() || "127.0.0.1",
    port,
    dbPath,
    webDist,
    encryptionKey: source.EVENT_ENCRYPTION_KEY?.trim() || undefined,
    ownerKey,
    allowedOrigins,
  };
}

export function isOriginAllowed(origin: string | null, requestUrl: string, env: ServerEnv): boolean {
  if (!origin) return false;
  if (origin === "null") return false;
  if (env.allowedOrigins.has(origin)) return true;
  try {
    return new URL(requestUrl).origin === origin;
  } catch {
    return false;
  }
}
