const SERVER_KEY = "entre-nosotros:server-url";
const DEFAULT_DESKTOP_SERVER = "http://127.0.0.1:8787";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isAndroid(): boolean {
  return typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
}

export function normalizeServerUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function savedServerUrl(): string | null {
  try {
    const saved = localStorage.getItem(SERVER_KEY);
    return saved ? normalizeServerUrl(saved) : null;
  } catch {
    return null;
  }
}

export function hasSavedServerUrl(): boolean {
  if (typeof window === "undefined") return false;
  return savedServerUrl() !== null;
}

export function getServerUrl(): string {
  if (typeof window === "undefined") return "";
  if (!isTauri()) return window.location.origin;
  return savedServerUrl() ?? (isAndroid() ? "" : DEFAULT_DESKTOP_SERVER);
}

export function saveServerUrl(value: string): boolean {
  const normalized = normalizeServerUrl(value);
  if (!normalized) return false;
  try {
    localStorage.setItem(SERVER_KEY, normalized);
    return true;
  } catch {
    return false;
  }
}

export function publicLink(fragment: string): string {
  return `${getServerUrl()}/#${fragment}`;
}

export function serverLabel(): string {
  const server = getServerUrl();
  if (!server) return "Configurar servidor";
  try {
    return new URL(server).host;
  } catch {
    return server;
  }
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri()) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
