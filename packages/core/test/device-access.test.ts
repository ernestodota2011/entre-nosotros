import { describe, expect, test } from "bun:test";
import { DEVICE_ACCESS_KEY, forgetAccess, readAccesses, saveAccess, type DeviceAccess } from "../src/device-access.ts";

function memory(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

const entry = (token: string): DeviceAccess => ({
  eventId: "cb3f1f2b-62b5-4bca-98a8-f23cba663265",
  token: token.repeat(64),
  name: "Ana",
  eventName: "Navidad",
  confirmed: false,
  inviteToken: "c".repeat(64),
  partnerName: "",
});

describe("accesos guardados en el dispositivo", () => {
  test("cada acceso persiste por separado y confirmar elimina datos de invitación", () => {
    const storage = memory();
    const a = entry("a");
    const b = entry("b");
    expect(saveAccess(storage, a)).toBe(true);
    expect(saveAccess(storage, b)).toBe(true);
    expect(readAccesses(storage)?.entries.length).toBe(2);
    expect(saveAccess(storage, { ...a, confirmed: true })).toBe(true);
    const confirmed = readAccesses(storage)?.entries.find((item) => item.token === a.token);
    expect(confirmed?.confirmed).toBe(true);
    expect(confirmed?.inviteToken).toBeUndefined();
    expect(confirmed?.partnerName).toBeUndefined();
    expect(forgetAccess(storage, a.eventId, a.token)).toBe(true);
    expect(readAccesses(storage)).toEqual({ entries: [b], damaged: false });
  });

  test("ignora registros corruptos sin perder otros y detecta almacenamiento bloqueado", () => {
    const storage = memory();
    const a = entry("a");
    storage.setItem(DEVICE_ACCESS_KEY + "roto", "{");
    expect(saveAccess(storage, a)).toBe(true);
    expect(readAccesses(storage)).toEqual({ entries: [a], damaged: true });
    storage.removeItem(DEVICE_ACCESS_KEY + a.eventId + ":" + a.token);
    expect(readAccesses(storage)).toEqual({ entries: [], damaged: true });
    expect(
      readAccesses({
        ...storage,
        getItem: () => {
          throw new Error("bloqueado");
        },
      }),
    ).toBeNull();
    expect(saveAccess(storage, { ...a, token: "inválido" })).toBe(false);
    const blocked = {
      ...storage,
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(saveAccess(blocked, a)).toBe(false);
    expect(forgetAccess(blocked, a.eventId, a.token)).toBe(false);
  });
});
