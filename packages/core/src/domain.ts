import { z } from "zod";
import {
  DEFAULT_EVENT_BUDGET,
  MAX_BUDGET_LENGTH,
  MAX_EVENT_NAME,
  MAX_HOUSEHOLD_LENGTH,
  MAX_PARTICIPANT_NAME,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
} from "./event-config.ts";

export * from "./event-config.ts";

export function normalizeBudget(value: string): string {
  return value === "25" ? DEFAULT_EVENT_BUDGET : value;
}

export function isValidEventDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export class AppError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export interface Participant {
  id: string;
  name: string;
  partnerName: string;
  household: string;
  secretHash: string;
}

export interface EventState {
  name: string;
  date: string;
  budget: string;
  status: "open" | "drawn";
  participants: Participant[];
  exclusions: [string, string][];
  assignments: Record<string, string>;
}

export interface EventSummary {
  id: string;
  name: string;
  date: string;
  budget: string;
  status: "open" | "drawn";
}

export function clean(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ");
}

export function canonical(value: string): string {
  return clean(value).toLocaleLowerCase("es");
}

const text = (max: number, min = 0) =>
  z
    .string()
    .max(max * 2)
    .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value), "No uses caracteres invisibles.")
    .transform(clean)
    .pipe(z.string().min(min).max(max));

export const tokenSchema = z.string().length(64).regex(/^[a-f0-9]{64}$/);
export const idSchema = z.string().length(36).uuid();
export const dateSchema = z.string().refine(isValidEventDate, "La fecha del evento no es válida.");
export const familySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("find"), name: text(MAX_EVENT_NAME, 1) }).strict(),
  z.object({ action: z.literal("reveal"), name: text(MAX_PARTICIPANT_NAME, 1) }).strict(),
]);
export const createSchema = z
  .object({
    id: idSchema,
    name: text(MAX_EVENT_NAME, 1),
    date: dateSchema,
    budget: text(MAX_BUDGET_LENGTH, 1),
    adminToken: tokenSchema,
    inviteToken: tokenSchema,
  })
  .strict();
export const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("join"),
      name: text(MAX_PARTICIPANT_NAME, 1),
      partnerName: text(MAX_PARTICIPANT_NAME),
      participantToken: tokenSchema,
    })
    .strict(),
  z.object({ action: z.literal("partner"), participantId: idSchema, partnerName: text(MAX_PARTICIPANT_NAME) }).strict(),
  z
    .object({
      action: z.literal("participant"),
      participantId: idSchema,
      partnerName: text(MAX_PARTICIPANT_NAME),
      household: text(MAX_HOUSEHOLD_LENGTH),
    })
    .strict(),
  z.object({ action: z.literal("household"), participantId: idSchema, household: text(MAX_HOUSEHOLD_LENGTH) }).strict(),
  z.object({ action: z.literal("exclusion"), a: idSchema, b: idSchema, enabled: z.boolean() }).strict(),
  z.object({ action: z.literal("remove"), participantId: idSchema }).strict(),
  z.object({ action: z.literal("draw") }).strict(),
  z.object({ action: z.literal("delete") }).strict(),
]);

export function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new AppError(400, "Revisa los datos: completa los campos y respeta los formatos y límites indicados.");
  }
  return parsed.data;
}

export async function hash(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function sameHash(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

function randomBelow(max: number): number {
  const limit = 2 ** 32 - ((2 ** 32) % max);
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0]!;
  } while (value >= limit);
  return value % max;
}

function shuffle<T>(values: T[]): T[] {
  const output = [...values];
  for (let i = output.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [output[i], output[j]] = [output[j]!, output[i]!];
  }
  return output;
}

export function resolvePartners(participants: Participant[]) {
  const pairs: [string, string][] = [];
  const unresolved: { participantId: string; participantName: string; partnerName: string }[] = [];
  for (const person of participants) {
    if (!person.partnerName) continue;
    const partner = participants.find((other) => canonical(other.name) === canonical(person.partnerName));
    if (partner?.id === person.id) {
      throw new AppError(409, "Una persona no puede indicarse a sí misma como pareja.");
    }
    if (partner) pairs.push([person.id, partner.id]);
    else {
      unresolved.push({
        participantId: person.id,
        participantName: person.name,
        partnerName: person.partnerName,
      });
    }
  }
  return { pairs, unresolved };
}

export function draw(participants: Participant[], exclusions: [string, string][]): Record<string, string> {
  if (participants.length < MIN_PARTICIPANTS || participants.length > MAX_PARTICIPANTS) {
    throw new AppError(409, `Necesitas entre ${MIN_PARTICIPANTS} y ${MAX_PARTICIPANTS} participantes para sortear.`);
  }
  const partners = resolvePartners(participants);
  if (partners.unresolved.length) {
    throw new AppError(
      409,
      "Hay parejas pendientes de registrarse. Revisa sus nombres o corrige las declaraciones antes de sortear.",
    );
  }
  const blocked = new Set(
    [...exclusions, ...partners.pairs].flatMap(([a, b]) => [a + ":" + b, b + ":" + a]),
  );
  const candidates = new Map(
    participants.map((person) => [
      person.id,
      shuffle(
        participants
          .filter(
            (other) =>
              other.id !== person.id &&
              !(
                canonical(person.household) &&
                canonical(person.household) === canonical(other.household)
              ) &&
              !blocked.has(person.id + ":" + other.id),
          )
          .map((other) => other.id),
      ),
    ]),
  );
  const recipientToGiver = new Map<string, string>();
  function match(giver: string, visited: Set<string>): boolean {
    for (const recipient of candidates.get(giver) ?? []) {
      if (visited.has(recipient)) continue;
      visited.add(recipient);
      const previous = recipientToGiver.get(recipient);
      if (previous === undefined || match(previous, visited)) {
        recipientToGiver.set(recipient, giver);
        return true;
      }
    }
    return false;
  }
  for (const person of shuffle(participants)) {
    if (!match(person.id, new Set())) {
      throw new AppError(
        409,
        "Con estas exclusiones no existe un sorteo válido. Revisa los hogares y las parejas excluidas, o añade participantes.",
      );
    }
  }
  return Object.fromEntries([...recipientToGiver].map(([recipient, giver]) => [giver, recipient]));
}
