import { AppError, type EventState } from "./domain.ts";

const encoder = new TextEncoder();
const unavailable = () =>
  new AppError(503, "No pudimos acceder a los datos protegidos. Inténtalo de nuevo más tarde.");

async function importKey(secret: string | undefined) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) throw unavailable();
  const bytes = Uint8Array.from(secret.match(/.{2}/g)!, (value) => parseInt(value, 16));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

function aad(id: string, revision: number) {
  if (!Number.isSafeInteger(revision) || revision < 0) throw unavailable();
  return encoder.encode(`entre-nosotros:1:${id}:${revision}`);
}

function encode(bytes: Uint8Array) {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}

function decode(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

export async function encryptState(
  state: EventState,
  id: string,
  revision: number,
  secret: string | undefined,
): Promise<string> {
  const key = await importKey(secret);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad(id, revision), tagLength: 128 },
    key,
    encoder.encode(JSON.stringify(state)),
  );
  return JSON.stringify({
    v: 1,
    kid: "v1",
    nonce: encode(nonce),
    ciphertext: encode(new Uint8Array(ciphertext)),
  });
}

export async function decryptState(
  value: string,
  id: string,
  revision: number,
  secret: string | undefined,
): Promise<EventState> {
  const key = await importKey(secret);
  try {
    const envelope = JSON.parse(value);
    if (
      envelope.v !== 1 ||
      envelope.kid !== "v1" ||
      typeof envelope.nonce !== "string" ||
      typeof envelope.ciphertext !== "string"
    ) {
      throw unavailable();
    }
    const nonce = decode(envelope.nonce);
    if (nonce.length !== 12) throw unavailable();
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: aad(id, revision), tagLength: 128 },
      key,
      decode(envelope.ciphertext),
    );
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext)) as EventState;
  } catch {
    throw unavailable();
  }
}
