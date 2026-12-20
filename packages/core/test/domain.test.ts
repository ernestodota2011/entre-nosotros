import { describe, expect, test } from "bun:test";
import {
  actionSchema,
  canonical,
  createSchema,
  draw,
  tokenSchema,
  type Participant,
} from "../src/domain.ts";

function people(homes: string[]): Participant[] {
  return homes.map((household, i) => ({
    id: String(i),
    name: `Persona ${i}`,
    partnerName: "",
    household,
    secretHash: String(i),
  }));
}

describe("dominio del intercambio", () => {
  test("la inscripción solo admite nombre, pareja opcional y token personal", () => {
    const input = {
      action: "join" as const,
      name: "  Lucía  Pérez ",
      partnerName: "  ",
      participantToken: "a".repeat(64),
    };
    expect(actionSchema.parse(input)).toEqual({ ...input, name: "Lucía Pérez", partnerName: "" });
    expect(actionSchema.safeParse({ ...input, household: "Casa A" }).success).toBe(false);
    expect(actionSchema.safeParse({ ...input, partnerName: "a".repeat(61) }).success).toBe(false);
  });

  test("tokens exactos, fechas reales y presupuesto configurable; no acepta saltos invisibles", () => {
    expect(tokenSchema.safeParse("a".repeat(64)).success).toBe(true);
    for (const value of ["a".repeat(63), "a".repeat(64) + "\n", "g".repeat(64)]) {
      expect(tokenSchema.safeParse(value).success).toBe(false);
    }
    const base = {
      id: crypto.randomUUID(),
      name: "Familia",
      date: "2026-12-24",
      budget: "$25",
      adminToken: "a".repeat(64),
      inviteToken: "b".repeat(64),
    };
    expect(createSchema.safeParse(base).success).toBe(true);
    for (const date of ["2026-02-30", "2026-02-29", "2027-13-01", "", "24-12-2026", "1999-12-31", "2101-01-01"]) {
      expect(createSchema.safeParse({ ...base, date }).success).toBe(false);
    }
    for (const date of ["2026-12-25", "2027-01-06", "2028-02-29", "2030-07-04"]) {
      expect(createSchema.safeParse({ ...base, date }).success).toBe(true);
    }
    for (const budget of ["", "   ", "x".repeat(61)]) {
      expect(createSchema.safeParse({ ...base, budget }).success).toBe(false);
    }
    for (const budget of ["$30", "Entre $20 y $30 por persona", "  $25  "]) {
      expect(createSchema.safeParse({ ...base, budget }).success).toBe(true);
    }
    expect(createSchema.safeParse({ ...base, budget: "  $25  " }).data?.budget).toBe("$25");
    expect(
      createSchema.safeParse({ ...base, name: "Fa" + String.fromCodePoint(0x202e) + "milia" }).success,
    ).toBe(false);
    expect(
      createSchema.safeParse({ ...base, budget: "25" + String.fromCodePoint(0x202e) }).success,
    ).toBe(false);
  });

  test("hogares canónicos respetan espacios, mayúsculas y Unicode equivalente", () => {
    expect(canonical(" Casa  PÉREZ ")).toBe(canonical("casa pe" + String.fromCodePoint(0x301) + "rez"));
    expect(canonical("Pérez")).not.toBe(canonical("Perez"));
    expect(canonical("   ")).toBe("");
  });

  test("todos dan y reciben una vez, sin sí mismos, hogares ni pareja", () => {
    const participants = people(["A", "a ", "B", "b", "C", "c"]);
    participants[0]!.partnerName = "  PERSONA   2  ";
    for (let attempt = 0; attempt < 100; attempt++) {
      const result = draw(participants, [["0", "4"]]);
      expect(Object.keys(result).length).toBe(6);
      expect(new Set(Object.values(result)).size).toBe(6);
      for (const person of participants) {
        const target = participants.find((p) => p.id === result[person.id]);
        expect(target).toBeDefined();
        expect(target!.id).not.toBe(person.id);
        expect(canonical(target!.household)).not.toBe(canonical(person.household));
      }
      expect(result["0"]).not.toBe("2");
      expect(result["2"]).not.toBe("0");
      expect(result["0"]).not.toBe("4");
      expect(result["4"]).not.toBe("0");
    }
  });

  test("una declaración unilateral bloquea ambos sentidos del intercambio", () => {
    const participants = people(["", "", ""]);
    expect(Object.keys(draw(participants, [])).length).toBe(3);
    participants[0]!.partnerName = participants[1]!.name;
    expect(() => draw(participants, [])).toThrow(/exclusiones/);
  });

  test("detecta imposibilidad global aunque cada persona tenga candidatos", () => {
    expect(() => draw(people(["A", "A", "A", "B", "C"]), [])).toThrow(/exclusiones/);
  });

  test("hogares vacíos no se excluyen y grupos fuera del límite se rechazan", () => {
    expect(Object.keys(draw(people(["", "", ""]), [])).length).toBe(3);
    expect(() => draw(people(["", ""]), [])).toThrow();
    expect(() => draw(people(Array(51).fill("")), [])).toThrow();
  });

  test("matching coincide con oráculo exhaustivo de permutaciones en todas las exclusiones de 4 personas", () => {
    const participants = people(["", "", "", ""]);
    const pairs: [string, string][] = [
      ["0", "1"],
      ["0", "2"],
      ["0", "3"],
      ["1", "2"],
      ["1", "3"],
      ["2", "3"],
    ];
    function possible(exclusions: [string, string][], assigned: string[] = []): boolean {
      if (assigned.length === 4) return true;
      const donor = String(assigned.length);
      return participants.some(
        (p) =>
          p.id !== donor &&
          !assigned.includes(p.id) &&
          !exclusions.some(([a, b]) => (a === donor && b === p.id) || (b === donor && a === p.id)) &&
          possible(exclusions, [...assigned, p.id]),
      );
    }
    for (let mask = 0; mask < 64; mask++) {
      const exclusions = pairs.filter((_, index) => mask & (1 << index));
      if (possible(exclusions)) expect(Object.keys(draw(participants, exclusions)).length).toBe(4);
      else expect(() => draw(participants, exclusions)).toThrow();
    }
  });
});
