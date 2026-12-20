const SERVER_KEY = "entre-nosotros:server-url";
const DEFAULT_DESKTOP_SERVER = "http://127.0.0.1:8787";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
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

export function getServerUrl(): string {
  if (typeof window === "undefined") return "";
  if (!isTauri()) return window.location.origin;
  try {
    const saved = localStorage.getItem(SERVER_KEY);
    const normalized = saved ? normalizeServerUrl(saved) : null;
    if (normalized) return normalized;
  } catch {
    return DEFAULT_DESKTOP_SERVER;
  }
  return DEFAULT_DESKTOP_SERVER;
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
  try {
    return new URL(getServerUrl()).host;
  } catch {
    return getServerUrl();
  }
}
