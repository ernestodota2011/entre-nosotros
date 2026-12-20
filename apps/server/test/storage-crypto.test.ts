import { describe, expect, test } from "bun:test";
import { createDecipheriv, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decryptState, encryptState, hash, type EventState } from "@entre-nosotros/core";
import { createEvent, mutateEvent, readEvent } from "../src/service.ts";
import { database, eventInput, joinInput, rejectsWithStatus, token } from "./fixtures.ts";

const sample: EventState = {
  name: "Intercambio de María 🎁",
  date: "2026-12-24",
  budget: "Entre 20 y 30 USD",
  status: "drawn",
  participants: [{ id: "a", name: "Zoé", partnerName: "Nicolás", household: "Casa Piñón", secretHash: token() }],
  exclusions: [["a", "b"]],
  assignments: { a: "c" },
};

describe("persistencia cifrada", () => {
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

  test("el archivo SQLite conserva el intercambio completo cifrado y permite consultar el resultado", async () => {
    const directory = mkdtempSync(join(tmpdir(), "entre-nosotros-prueba-"));
    const filename = join(directory, "events.sqlite");
    const db = database(filename);
    try {
      const key = token();
      const input = await eventInput();
      const people = [
        joinInput("Regina Zárate", "Damián Méndez"),
        joinInput("Damián Méndez"),
        joinInput("Julia Quintana"),
        joinInput("Ángel Heredia"),
        joinInput("Elena Ibáñez"),
      ];
      await createEvent(db, input, key);
      for (const person of people) await mutateEvent(db, input.id, input.inviteToken, person, key);
      const admin = await readEvent(db, input.id, input.adminToken, "admin", key);
      const participantId = "participants" in admin ? admin.participants?.[0]?.id : undefined;
      const household = "Residencia Girasoles Privada";
      expect(participantId).toBeTruthy();
      await mutateEvent(db, input.id, input.adminToken, { action: "household", participantId, household }, key);
      await mutateEvent(db, input.id, input.adminToken, { action: "draw" }, key);

      const row = db.query<Record<string, unknown>, [string]>("SELECT * FROM events WHERE id = ?").get(input.id);
      expect(row).not.toBeNull();
      expect(row!.revision).toBe(people.length + 2);
      expect(row!.admin_hash).toBe(await hash(input.adminToken));
      expect(row!.invite_hash).toBe(await hash(input.inviteToken));

      const file = readFileSync(filename);
      const privateValues = [
        input.name,
        input.date,
        input.budget,
        input.adminToken,
        input.inviteToken,
        household,
        participantId!,
        '"participants"',
        '"assignments"',
        '"recipientName"',
      ];
      for (const person of people) {
        privateValues.push(person.name, person.participantToken, await hash(person.participantToken));
      }
      for (const value of privateValues) {
        expect(file.includes(Buffer.from(value))).toBe(false);
        expect(JSON.stringify(row).includes(value)).toBe(false);
      }
      const decrypted = await decryptState(String(row!.state_json), input.id, Number(row!.revision), key);
      expect(decrypted.participants[0]?.household).toBe(household);
      expect(decrypted.participants[0]?.partnerName).toBe("Damián Méndez");
      expect(Object.keys(decrypted.assignments).length).toBe(people.length);
      const results = await Promise.all(
        people.map(async (person) => {
          const result = await readEvent(db, input.id, person.participantToken, "me", key);
          return "recipientName" in result ? result.recipientName : null;
        }),
      );
      expect(results.sort()).toEqual(people.map((person) => person.name).sort());
    } finally {
      db.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  test("sin clave válida no crea eventos", async () => {
    const db = database();
    try {
      const input = await eventInput();
      for (const key of [undefined, "", "g".repeat(64)]) {
        await rejectsWithStatus(createEvent(db, input, key), 503);
        expect(db.query<{ total: number }, []>("SELECT COUNT(*) AS total FROM events").get()?.total).toBe(0);
      }
      const result = await createEvent(db, input, token());
      expect(result.event.name).toBe(input.name);
    } finally {
      db.close();
    }
  });

  test("una clave incorrecta no modifica, elimina ni reemplaza un intercambio", async () => {
    const db = database();
    try {
      const input = await eventInput();
      const key = token();
      const wrongKey = token();
      await createEvent(db, input, key);
      const person = joinInput("Jaime Martínez");
      const joined = await mutateEvent(db, input.id, input.inviteToken, person, key);
      expect("participantId" in joined && joined.participantId).toBeTruthy();
      const participantId = "participantId" in joined ? joined.participantId : undefined;
      const snapshot = () => db.query("SELECT * FROM events WHERE id = ?").get(input.id);
      const before = snapshot();
      await rejectsWithStatus(createEvent(db, input, wrongKey), 503);
      await rejectsWithStatus(readEvent(db, input.id, person.participantToken, "me", wrongKey), 503);
      await rejectsWithStatus(mutateEvent(db, input.id, input.inviteToken, joinInput("Visita"), wrongKey), 503);
      for (const body of [
        { action: "household", participantId, household: "Casa diferente" },
        { action: "draw" },
        { action: "delete" },
      ]) {
        await rejectsWithStatus(mutateEvent(db, input.id, input.adminToken, body, wrongKey), 503);
      }
      expect(snapshot()).toEqual(before);
      const me = await readEvent(db, input.id, person.participantToken, "me", key);
      expect("participantName" in me && me.participantName).toBe(person.name);
      expect("recipientName" in me && me.recipientName).toBeNull();
    } finally {
      db.close();
    }
  });
});
