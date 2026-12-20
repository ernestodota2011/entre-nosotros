export const DEVICE_ACCESS_KEY = "entre-nosotros:device-access:v1:";

export type DeviceAccess = {
  eventId: string;
  token: string;
  eventName: string;
  name: string;
  confirmed: boolean;
  inviteToken?: string;
  partnerName?: string;
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
const keyFor = (eventId: string, token: string) => `${DEVICE_ACCESS_KEY}${eventId}:${token}`;

function valid(value: unknown): value is DeviceAccess {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const a = value as Record<string, unknown>;
  return (
    typeof a.eventId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(a.eventId) &&
    typeof a.token === "string" &&
    /^[a-f0-9]{64}$/i.test(a.token) &&
    typeof a.eventName === "string" &&
    a.eventName.length <= 80 &&
    typeof a.name === "string" &&
    a.name.length > 0 &&
    a.name.length <= 60 &&
    typeof a.confirmed === "boolean" &&
    (a.confirmed ||
      (typeof a.inviteToken === "string" &&
        /^[a-f0-9]{64}$/i.test(a.inviteToken) &&
        typeof a.partnerName === "string" &&
        a.partnerName.length <= 60))
  );
}

export function readAccesses(storage: StorageLike): { entries: DeviceAccess[]; damaged: boolean } | null {
  try {
    const entries: DeviceAccess[] = [];
    let damaged = false;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(DEVICE_ACCESS_KEY)) continue;
      let value: unknown;
      const raw = storage.getItem(key);
      try {
        value = JSON.parse(raw ?? "null");
      } catch {
        damaged = true;
        continue;
      }
      if (valid(value) && key === keyFor(value.eventId, value.token)) entries.push(value);
      else damaged = true;
    }
    return { entries, damaged };
  } catch {
    return null;
  }
}

export function saveAccess(storage: StorageLike, access: DeviceAccess): boolean {
  if (!valid(access)) return false;
  const clean: DeviceAccess = {
    eventId: access.eventId,
    token: access.token,
    eventName: access.eventName,
    name: access.name,
    confirmed: access.confirmed,
  };
  if (!access.confirmed) {
    clean.inviteToken = access.inviteToken;
    clean.partnerName = access.partnerName;
  }
  try {
    storage.setItem(keyFor(access.eventId, access.token), JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function forgetAccess(storage: StorageLike, eventId: string, token: string): boolean {
  try {
    storage.removeItem(keyFor(eventId, token));
    return true;
  } catch {
    return false;
  }
}
