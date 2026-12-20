import { describe, expect, test } from "bun:test";
import { createDecipheriv, randomUUID } from "node:crypto";
import { AppError, type EventState, decryptState, encryptState } from "../src/index.ts";

function token(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

const sample: EventState = {
  name: "Intercambio de María 🎁",
  date: "2026-12-24",
  budget: "Entre 20 y 30 USD",
  status: "drawn",
  participants: [{ id: "a", name: "Zoé", partnerName: "Nicolás", household: "Casa Piñón", secretHash: token() }],
  exclusions: [["a", "b"]],
  assignments: { a: "c" },
};

async function rejectsWithStatus(promise: Promise<unknown>, status: number): Promise<void> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError && error.status === status) return;
    throw error;
  }
  throw new Error(`Expected the operation to fail with status ${status}, but it succeeded.`);
}

describe("cifrado de estado", () => {
  test("el sobre usa AES-256-GCM con un nonce nuevo en cada escritura", async () => {
    const id = randomUUID();
    const key = token();
    const revision = 4;
    const first = await encryptState(sample, id, revision, key);
    const second = await encryptState(sample, id, revision, key);
    const envelope = JSON.parse(first);
    expect(envelope.v).toBe(1);
    expect(envelope.kid).toBe("v1");
    const nonce = Buffer.from(envelope.nonce, "base64");
    expect(nonce.length).toBe(12);
    expect(envelope.nonce).not.toBe(JSON.parse(second).nonce);
    expect(envelope.ciphertext).not.toBe(JSON.parse(second).ciphertext);

    const data = Buffer.from(envelope.ciphertext, "base64");
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "hex"), nonce);
    decipher.setAAD(Buffer.from(`entre-nosotros:1:${id}:${revision}`));
    decipher.setAuthTag(data.subarray(-16));
    const decoded = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]);
    expect(JSON.parse(decoded.toString("utf8"))).toEqual(sample);
    expect(await decryptState(first, id, revision, key)).toEqual(sample);
    expect(await decryptState(second, id, revision, key)).toEqual(sample);
  });

  test("el cifrado rechaza alteración, texto plano, trasplantes de evento y revisión y claves distintas", async () => {
    const id = randomUUID();
    const key = token();
    const revision = 4;
    const sealed = await encryptState(sample, id, revision, key);
    const envelope = JSON.parse(sealed);
    const modifiedCiphertext = Buffer.from(envelope.ciphertext, "base64");
    modifiedCiphertext[0] = modifiedCiphertext[0]! ^ 0x80;
    const modifiedNonce = Buffer.from(envelope.nonce, "base64");
    modifiedNonce[0] = modifiedNonce[0]! ^ 0x80;
    for (const invalid of [
      JSON.stringify({ ...envelope, ciphertext: modifiedCiphertext.toString("base64") }),
      JSON.stringify({ ...envelope, nonce: modifiedNonce.toString("base64") }),
      JSON.stringify({ ...envelope, v: 2 }),
      JSON.stringify(sample),
    ]) {
      await rejectsWithStatus(decryptState(invalid, id, revision, key), 503);
    }
    await rejectsWithStatus(decryptState(sealed, randomUUID(), revision, key), 503);
    await rejectsWithStatus(decryptState(sealed, id, revision + 1, key), 503);
    await rejectsWithStatus(decryptState(sealed, id, revision, token()), 503);
    await rejectsWithStatus(decryptState(sealed, id, revision, undefined), 503);
  });
});
