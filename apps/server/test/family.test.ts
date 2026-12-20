import { describe, expect, test } from "bun:test";
import { createEvent, mutateEvent, queryFamily, readEvent } from "../src/service.ts";
import { database, eventInput, joinInput, rejectsWithStatus, token } from "./fixtures.ts";

describe("consulta familiar", () => {
  test("consulta familiar de 21 personas conserva resultados, permisos y estado cifrado", async () => {
    const db = database();
    try {
      const key = token();
      const input = await eventInput();
      const { id, adminToken, inviteToken } = input;
      const other = await eventInput();
      for (const event of [input, other]) await createEvent(db, event, key);
      const view = (secret: string, kind: string) => readEvent(db, id, secret, kind, key);
      const admin = await view(adminToken, "admin");
      if (!("familyToken" in admin) || typeof admin.familyToken !== "string") throw new Error("falta familyToken");
      const family = admin.familyToken;
      expect(family).toMatch(/^[a-f0-9]{64}$/);
      await rejectsWithStatus(
        mutateEvent(db, id, inviteToken, { ...joinInput("Otro"), participantToken: family }, key),
        400,
      );
      const query = (name: string, action = "find", secret = family) =>
        queryFamily(db, id, secret, { action, name }, key);
      const names = [
        "María López",
        "María Pérez",
        "Eduardo Núñez",
        "Ana",
        "Luis",
        "Luisa",
        "Ana Rosa",
        "José",
        "Jose",
        "Alberto",
        "Alberta",
        ...Array.from({ length: 10 }, (_, i) => "Invitado " + i),
      ];
      const people = names.map((name) => joinInput(name));
      for (const person of people) await mutateEvent(db, id, inviteToken, person, key);
      expect((await view(family, "family")).event.status).toBe("open");
      for (const action of ["find", "reveal"]) {
        await rejectsWithStatus(query("Ana", action), 409);
      }
      await mutateEvent(db, id, adminToken, { action: "draw" }, key);
      const snapshot = () => db.query("SELECT * FROM events WHERE id = ?").get(id);
      const before = snapshot();
      expect(JSON.stringify(before)).not.toContain(family);
      const adminAfter = await view(adminToken, "admin");
      expect("familyToken" in adminAfter && adminAfter.familyToken).toBe(family);
      expect(Object.keys(await view(family, "family"))).toEqual(["event"]);
      for (const role of ["admin", "join", "me"]) {
        await rejectsWithStatus(view(family, role), 404);
      }
      for (const body of [joinInput("Otro"), { action: "delete" }, { action: "draw" }]) {
        await rejectsWithStatus(mutateEvent(db, id, family, body, key), 404);
      }
      for (const wrong of [adminToken, inviteToken, people[0]!.participantToken, token(), ""]) {
        await rejectsWithStatus(view(wrong, "family"), 404);
        for (const action of ["find", "reveal"]) {
          await rejectsWithStatus(query("Ana", action, wrong), 404);
        }
      }
      await rejectsWithStatus(readEvent(db, other.id, family, "family", key), 404);
      await rejectsWithStatus(queryFamily(db, other.id, family, { action: "find", name: "Ana" }, key), 404);
      await rejectsWithStatus(readEvent(db, id, family, "family", undefined), 503);
      await rejectsWithStatus(readEvent(db, id, family, "family", token()), 404);
      for (const name of ["  MARIA   lopez ", "López", "mariaLopez"]) {
        expect(await query(name)).toEqual({ name: "María López" });
      }
      for (const name of ["Eduadro", "Eduardoo", "Eduado", "Eduarda", "Nunez"]) {
        expect(await query(name)).toEqual({ name: "Eduardo Núñez" });
      }
      for (const name of ["Maria", "Albertx", "Josè"]) {
        await rejectsWithStatus(query(name), 409);
      }
      for (const name of ["An", "Anb", "Edu", "No existe", "Lopez Lopez"]) {
        await rejectsWithStatus(query(name), 404);
      }
      await rejectsWithStatus(query("María", "reveal"), 404);
      await rejectsWithStatus(query(" ", "find"), 400);
      const recipients = await Promise.all(
        people.map(async (person) => {
          expect(await query(person.name)).toEqual({ name: person.name });
          const answer = await query(person.name, "reveal");
          const personal = await view(person.participantToken, "me");
          if (typeof answer.recipientName !== "string" || typeof personal.recipientName !== "string") {
            throw new Error("falta resultado");
          }
          expect(answer.recipientName).toBe(personal.recipientName);
          expect(answer.recipientName).not.toBe(person.name);
          return answer.recipientName!;
        }),
      );
      expect(recipients.sort()).toEqual(names.sort());
      expect(snapshot()).toEqual(before);
    } finally {
      db.close();
    }
  });
});
