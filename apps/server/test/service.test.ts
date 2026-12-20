import { describe, expect, test } from "bun:test";
import type { Database } from "bun:sqlite";
import { AppError, decryptState, encryptState, hash } from "@entre-nosotros/core";
import { createEvent, mutateEvent, readEvent } from "../src/service.ts";
import { database, eventInput, joinInput, rejectsWithStatus, token } from "./fixtures.ts";

function setup() {
  const db = database();
  const key = token();
  return {
    db,
    key,
    create: (body: unknown) => createEvent(db, body, key),
    read: (id: string, secret: string, view: string) => readEvent(db, id, secret, view, key),
    mutate: (id: string, secret: string, body: unknown) => mutateEvent(db, id, secret, body, key),
    async state(dbToRead: Database, id: string) {
      const row = dbToRead.query<{ state_json: string; revision: number }, [string]>(
        "SELECT state_json, revision FROM events WHERE id = ?",
      ).get(id);
      expect(row).not.toBeNull();
      return decryptState(row!.state_json, id, Number(row!.revision), key);
    },
  };
}

async function openEvent() {
  const fixture = setup();
  const input = await eventInput();
  await fixture.create(input);
  const join = (body: ReturnType<typeof joinInput>) => fixture.mutate(input.id, input.inviteToken, body);
  const admin = (body: unknown) => fixture.mutate(input.id, input.adminToken, body);
  const info = async () => {
    const response = await fixture.read(input.id, input.adminToken, "admin");
    expect("unresolvedPartners" in response && response.unresolvedPartners).toBeTruthy();
    return response as Awaited<ReturnType<typeof readEvent>> & {
      unresolvedPartners: { participantId: string; participantName: string; partnerName: string }[];
      participants: { id: string; name: string; partnerName: string; household: string }[];
      familyToken: string;
      exclusions: [string, string][];
    };
  };
  return { ...fixture, input, join, admin, info };
}

describe("servicio de eventos", () => {
  test("fecha y presupuesto se validan y el evento heredado de 25 permite reintento sin modificar datos", async () => {
    const { db, create, read, key, state } = setup();
    try {
      const input = await eventInput();
      for (const budget of ["", "   ", "x".repeat(61)]) {
        await rejectsWithStatus(create({ ...input, budget }), 400);
      }
      for (const date of ["", "2026-02-30", "2026-12-25T00:00:00", "1999-12-31"]) {
        await rejectsWithStatus(create({ ...input, date }), 400);
      }
      const custom = await create({ ...input, date: "2027-01-06", budget: "Entre $20 y $30 por persona" });
      expect(custom.event.date).toBe("2027-01-06");
      expect(custom.event.budget).toBe("Entre $20 y $30 por persona");
      await rejectsWithStatus(create({ ...input, id: custom.event.id, date: "2027-01-07" }), 409);
      await rejectsWithStatus(create({ ...input, id: custom.event.id, name: "Otro nombre" }), 409);

      const legacyInput = await eventInput();
      const created = await create({ ...legacyInput, budget: "25" });
      expect(created.event.budget).toBe("$25");
      const saved = await state(db, legacyInput.id);
      expect(saved.budget).toBe("$25");
      saved.budget = "25";
      saved.assignments = { giver: "recipient" };
      const encrypted = await encryptState(saved, legacyInput.id, 0, key);
      db.query("UPDATE events SET state_json = ? WHERE id = ?").run(encrypted, legacyInput.id);
      expect((await read(legacyInput.id, legacyInput.inviteToken, "join")).event.budget).toBe("$25");
      expect((await create(legacyInput)).event.budget).toBe("$25");
      expect(await state(db, legacyInput.id)).toEqual(saved);
      expect(
        db.query<{ state_json: string }, [string]>("SELECT state_json FROM events WHERE id = ?").get(legacyInput.id)!
          .state_json,
      ).toBe(encrypted);
    } finally {
      db.close();
    }
  });

  test("la creación es idempotente y no permite apropiarse de un identificador existente", async () => {
    const { db, create, mutate } = setup();
    try {
      const input = await eventInput();
      const first = await create(input);
      expect((await create(input)).event).toEqual(first.event);
      const intruder = await eventInput();
      await rejectsWithStatus(create({ ...intruder, id: input.id }), 404);
      const otherAdminToken = token();
      await rejectsWithStatus(
        create({
          ...input,
          adminToken: otherAdminToken,
          inviteToken: await hash("invite:" + otherAdminToken),
        }),
        404,
      );
      const mismatchedAdminToken = token();
      await rejectsWithStatus(
        create({ ...input, adminToken: mismatchedAdminToken, inviteToken: await hash("invite:" + token()) }),
        400,
      );
      await rejectsWithStatus(create({ ...input, name: "Otro nombre", date: "2027-01-06" }), 409);
      await mutate(input.id, input.adminToken, { action: "delete" });
      expect(await create(input)).toBeDefined();
    } finally {
      db.close();
    }
  });

  test("enlaces aislados, datos mínimos y reintento después de perder respuesta", async () => {
    const { db, create, read, mutate, input, join, admin, info } = await openEvent();
    try {
      const other = await eventInput();
      await create(other);
      const a = joinInput("Rocío Peña");
      const b = joinInput("Samuel Flores");
      const c = joinInput("Isabel Reyes");
      const first = await join(a);
      expect(await join(a)).toEqual(first);
      await rejectsWithStatus(
        join({ ...a, name: "  ROCÍO   PEÑA ".normalize("NFC"), participantToken: token() }),
        409,
      );
      await rejectsWithStatus(join({ ...b, participantToken: input.inviteToken }), 400);
      await rejectsWithStatus(join({ ...b, participantToken: input.adminToken }), 400);
      await join(b);
      await join(c);

      for (const [secret, view] of [
        [input.inviteToken, "admin"],
        [input.inviteToken, "me"],
        [other.adminToken, "admin"],
        [other.inviteToken, "join"],
        [input.adminToken, "me"],
      ] as const) {
        await rejectsWithStatus(read(input.id, secret, view), 404);
      }
      await rejectsWithStatus(read(other.id, a.participantToken, "me"), 404);
      await rejectsWithStatus(mutate(input.id, a.participantToken, { action: "draw" }), 404);
      const publicData = (await read(input.id, input.inviteToken, "join")) as Record<string, unknown>;
      expect(Object.keys(publicData).sort()).toEqual(["count", "event"]);
      expect(publicData.count).toBe(3);
      const before = await read(input.id, a.participantToken, "me");
      expect("recipientName" in before ? before.recipientName : undefined).toBeNull();

      await admin({ action: "draw" });
      const after = await read(input.id, a.participantToken, "me");
      expect(Object.keys(after).sort()).toEqual(["event", "participantName", "recipientName"]);
      if (!("recipientName" in after)) throw new Error("falta recipientName");
      expect(after.participantName).toBe(a.name);
      expect(after.recipientName === b.name || after.recipientName === c.name).toBe(true);
      await admin({ action: "draw" });
      expect(await read(input.id, a.participantToken, "me")).toEqual(after);
      expect(await join(a)).toEqual(first);
      const adminData = await info();
      expect(Object.keys(adminData).sort()).toEqual([
        "event",
        "exclusions",
        "familyToken",
        "participants",
        "unresolvedPartners",
      ]);
      expect(adminData.participants[0]).toEqual({
        id: first.participantId!,
        name: a.name,
        partnerName: "",
        household: "",
      });
      await rejectsWithStatus(join(joinInput("Nuevo registro")), 409);
      for (const action of [
        { action: "household", participantId: first.participantId, household: "A" },
        { action: "partner", participantId: first.participantId, partnerName: b.name },
        { action: "remove", participantId: first.participantId },
      ]) {
        await rejectsWithStatus(admin(action), 409);
      }
      await admin({ action: "delete" });
      for (const [secret, view] of [
        [input.inviteToken, "join"],
        [input.adminToken, "admin"],
        [a.participantToken, "me"],
      ] as const) {
        await rejectsWithStatus(read(input.id, secret, view), 404);
      }
    } finally {
      db.close();
    }
  });

  test("exclusiones imposibles no escriben estado parcial y eliminar limpia las exclusiones manuales", async () => {
    const { db, input, join, admin, info } = await openEvent();
    try {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) {
        const joined = await join(joinInput("Persona " + i));
        expect("participantId" in joined && joined.participantId).toBeTruthy();
        ids.push(joined.participantId!);
        if (i < 3) await admin({ action: "household", participantId: joined.participantId, household: "Casa A" });
      }
      const snapshot = () => db.query("SELECT * FROM events WHERE id = ?").get(input.id);
      const before = snapshot();
      await rejectsWithStatus(admin({ action: "draw" }), 409);
      expect(snapshot()).toEqual(before);
      await admin({ action: "exclusion", a: ids[0], b: ids[3], enabled: true });
      await admin({ action: "remove", participantId: ids[0] });
      expect((await info()).exclusions).toEqual([]);
    } finally {
      db.close();
    }
  });

  test("parejas registradas antes y después bloquean el sorteo mientras hay un nombre pendiente", async () => {
    const { db, input, join, admin, info, state } = await openEvent();
    try {
      const ana = joinInput("Ana Solís", "  JOSÉ  REYES ");
      const jose = joinInput("José Reyes", ana.name);
      const paula = joinInput("Paula Mora", jose.name);
      const first = await join(ana);
      await join(joinInput("Omar Pérez"));
      await join(joinInput("Iván Flores"));
      const pending = [{ participantId: first.participantId!, participantName: ana.name, partnerName: "JOSÉ REYES" }];
      expect((await info()).unresolvedPartners).toEqual(pending);
      const snapshot = () => db.query("SELECT * FROM events WHERE id = ?").get(input.id);
      const before = snapshot();
      await rejectsWithStatus(admin({ action: "draw" }), 409);
      expect(snapshot()).toEqual(before);

      const second = await join(jose);
      const later = await join(paula);
      expect((await info()).unresolvedPartners).toEqual([]);
      await admin({ action: "remove", participantId: second.participantId });
      expect((await info()).unresolvedPartners).toEqual([
        ...pending,
        { participantId: later.participantId!, participantName: paula.name, partnerName: jose.name },
      ]);
      expect((await state(db, input.id)).status).toBe("open");
      await rejectsWithStatus(admin({ action: "draw" }), 409);

      await admin({ action: "partner", participantId: later.participantId, partnerName: "Omar Pérez" });
      expect((await info()).unresolvedPartners).toEqual(pending);
      await admin({ action: "partner", participantId: first.participantId, partnerName: "" });
      expect((await info()).unresolvedPartners).toEqual([]);
      await admin({ action: "draw" });
      const drawn = await state(db, input.id);
      expect(drawn.status).toBe("drawn");
      const omar = drawn.participants.find((person) => person.name === "Omar Pérez");
      expect(omar).toBeDefined();
      expect(later.participantId).toBeDefined();
      expect(drawn.assignments[later.participantId!]).not.toBe(omar!.id);
      expect(drawn.assignments[omar!.id]).not.toBe(later.participantId);
    } finally {
      db.close();
    }
  });

  test("inscripción y corrección rechazan una pareja propia sin guardar cambios", async () => {
    const { db, join, admin, info, input } = await openEvent();
    try {
      const person = joinInput("Ángel Ruiz", " ÁNGEL    RUIZ ");
      const snapshot = () => db.query("SELECT * FROM events WHERE id = ?").get(input.id);
      const empty = snapshot();
      await rejectsWithStatus(join(person), 400);
      expect(snapshot()).toEqual(empty);
      const registered = await join({ ...person, partnerName: "" });
      const before = snapshot();
      await rejectsWithStatus(
        admin({ action: "partner", participantId: registered.participantId, partnerName: person.partnerName }),
        400,
      );
      expect(snapshot()).toEqual(before);
      expect((await info()).unresolvedPartners).toEqual([]);
    } finally {
      db.close();
    }
  });

  test("inscripciones simultáneas conservan a todas las personas y exclusiones", async () => {
    const { db, input, join, admin, info, state } = await openEvent();
    try {
      const jobs = [
        joinInput("Alicia Díaz", "benjamín soto"),
        joinInput("Benjamín Soto", "ALICIA DÍAZ"),
        joinInput("Celia Arias", "Benjamín Soto"),
        joinInput("David Ortiz"),
        joinInput("Emilia Cruz"),
      ];
      const results = await Promise.all(jobs.map(join));
      expect(results.every((result) => result.participantId)).toBe(true);
      expect(new Set(results.map((result) => result.participantId)).size).toBe(5);
      expect((await info()).unresolvedPartners).toEqual([]);
      const registered = await state(db, input.id);
      expect(registered.participants.map((person) => person.name).sort()).toEqual(jobs.map((job) => job.name).sort());

      await admin({ action: "draw" });
      const drawn = await state(db, input.id);
      const [alicia, benjamin, celia] = results.map((result) => result.participantId!);
      expect(drawn.assignments[alicia!]).not.toBe(benjamin);
      expect(drawn.assignments[benjamin!]).not.toBe(alicia);
      expect(drawn.assignments[benjamin!]).not.toBe(celia);
      expect(drawn.assignments[celia!]).not.toBe(benjamin);
      const allIds = results.map((result) => result.participantId!).sort();
      expect(Object.keys(drawn.assignments).sort()).toEqual(allIds);
      expect(Object.values(drawn.assignments).sort()).toEqual(allIds);
    } finally {
      db.close();
    }
  });

  test("inscripción frente al sorteo incluye el alta confirmada o la rechaza sin alterar resultados", async () => {
    const { db, input, join, admin, state } = await openEvent();
    try {
      for (let i = 0; i < 3; i++) await join(joinInput("Persona " + i));
      const newcomer = joinInput("Persona nueva");
      const [registration, firstDraw, secondDraw] = await Promise.allSettled([
        join(newcomer),
        admin({ action: "draw" }),
        admin({ action: "draw" }),
      ]);
      const saved = await state(db, input.id);
      expect(saved.status).toBe("drawn");
      expect(Object.keys(saved.assignments).length).toBe(saved.participants.length);
      expect(new Set(Object.values(saved.assignments)).size).toBe(saved.participants.length);
      expect(saved.participants.some((person) => person.name === newcomer.name)).toBe(registration.status === "fulfilled");
      if (registration.status === "rejected") {
        expect(registration.reason instanceof AppError && registration.reason.status === 409).toBe(true);
      }
      expect(firstDraw.status).toBe("fulfilled");
      expect(secondDraw.status).toBe("fulfilled");
    } finally {
      db.close();
    }
  });
});
