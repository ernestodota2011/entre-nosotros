import type { Database } from "bun:sqlite";
import {
  AppError,
  actionSchema,
  canonical,
  createSchema,
  decryptState,
  draw,
  encryptState,
  familySchema,
  familyToken,
  findName,
  hash,
  idSchema,
  MAX_PARTICIPANTS,
  normalizeBudget,
  resolvePartners,
  sameHash,
  tokenSchema,
  validate,
  type EventState,
  type EventSummary,
} from "@entre-nosotros/core";
import { deleteEventRow, getEventRow, insertEventRow, updateEventState, type EventRow } from "./store.ts";

function summary(id: string, state: EventState): EventSummary {
  return { id, name: state.name, date: state.date, budget: normalizeBudget(state.budget), status: state.status };
}

function rowFor(db: Database, id: string): EventRow {
  if (!idSchema.safeParse(id).success) {
    throw new AppError(404, "Este enlace no es válido o el evento ya no existe.");
  }
  const row = getEventRow(db, id);
  if (!row) throw new AppError(404, "Este enlace no es válido o el evento ya no existe.");
  return row;
}

function requireHash(actual: string, expected: string): void {
  if (!sameHash(actual, expected)) {
    throw new AppError(404, "Este enlace no es válido o el evento ya no existe.");
  }
}

async function accessHash(token: string): Promise<string> {
  if (!tokenSchema.safeParse(token).success) {
    throw new AppError(404, "Este enlace no es válido o el evento ya no existe.");
  }
  return hash(token);
}

export async function createEvent(db: Database, body: unknown, encryptionKey: string | undefined) {
  const input = validate(createSchema, body);
  if (!sameHash(input.inviteToken, await hash("invite:" + input.adminToken))) {
    throw new AppError(400, "No pudimos validar los enlaces. Vuelve a intentar la creación.");
  }
  const [adminHash, inviteHash] = await Promise.all([hash(input.adminToken), hash(input.inviteToken)]);
  const state: EventState = {
    name: input.name,
    date: input.date,
    budget: normalizeBudget(input.budget),
    status: "open",
    participants: [],
    exclusions: [],
    assignments: {},
  };
  const encrypted = await encryptState(state, input.id, 0, encryptionKey);
  insertEventRow(db, { id: input.id, adminHash, inviteHash, stateJson: encrypted });
  const row = rowFor(db, input.id);
  requireHash(adminHash, row.admin_hash);
  const saved = await decryptState(row.state_json, row.id, row.revision, encryptionKey);
  if (
    saved.name !== state.name ||
    saved.date !== state.date ||
    normalizeBudget(saved.budget) !== state.budget
  ) {
    throw new AppError(409, "Esta creación ya se confirmó con otros datos. Abre el enlace de administración guardado.");
  }
  return { event: summary(row.id, saved) };
}

async function familyState(db: Database, id: string, token: string, key: string | undefined) {
  const row = rowFor(db, id);
  requireHash(token, await familyToken(id, row.admin_hash, key));
  return decryptState(row.state_json, id, row.revision, key);
}

export async function queryFamily(
  db: Database,
  id: string,
  token: string,
  body: unknown,
  key: string | undefined,
) {
  const input = validate(familySchema, body);
  const state = await familyState(db, id, token, key);
  if (state.status !== "drawn") throw new AppError(409, "Todavía no se ha hecho el sorteo.");
  if (input.action === "find") return { name: findName(state.participants, input.name) };
  const person = state.participants.find((p) => p.name === input.name);
  if (!person) throw new AppError(404, "No encontramos ese nombre. Vuelve a buscar tu inscripción.");
  const recipient = state.participants.find((p) => p.id === state.assignments[person.id]);
  if (!recipient) throw new AppError(503, "No pudimos consultar el resultado. Inténtalo de nuevo.");
  return { recipientName: recipient.name };
}

export async function readEvent(
  db: Database,
  id: string,
  token: string,
  view: string | null,
  encryptionKey: string | undefined,
) {
  if (view === "family") return { event: summary(id, await familyState(db, id, token, encryptionKey)) };
  const secretHash = await accessHash(token);
  const row = rowFor(db, id);
  if (view === "admin") requireHash(secretHash, row.admin_hash);
  else if (view === "join") requireHash(secretHash, row.invite_hash);
  else if (view !== "me") throw new AppError(400, "La vista solicitada no es válida.");
  const state = await decryptState(row.state_json, id, row.revision, encryptionKey);
  const event = summary(id, state);
  if (view === "admin") {
    return {
      event,
      familyToken: await familyToken(id, row.admin_hash, encryptionKey),
      participants: state.participants.map(({ id: participantId, name, partnerName, household }) => ({
        id: participantId,
        name,
        partnerName,
        household,
      })),
      exclusions: state.exclusions,
      unresolvedPartners: resolvePartners(state.participants).unresolved,
    };
  }
  if (view === "join") {
    return { event, count: state.participants.length };
  }
  if (view === "me") {
    const person = state.participants.find((p) => sameHash(p.secretHash, secretHash));
    if (!person) throw new AppError(404, "Este enlace no es válido o el evento ya no existe.");
    const recipient = state.participants.find((p) => p.id === state.assignments[person.id]);
    if (state.status === "drawn" && !recipient) {
      throw new AppError(503, "No pudimos consultar el resultado. Inténtalo de nuevo.");
    }
    return { event, participantName: person.name, recipientName: recipient?.name ?? null };
  }
  throw new AppError(400, "La vista solicitada no es válida.");
}

export async function mutateEvent(
  db: Database,
  id: string,
  token: string,
  body: unknown,
  encryptionKey: string | undefined,
) {
  const input = validate(actionSchema, body);
  const secretHash = await accessHash(token);
  const participantHash = input.action === "join" ? await hash(input.participantToken) : "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const row = rowFor(db, id);
    requireHash(secretHash, input.action === "join" ? row.invite_hash : row.admin_hash);
    const state = await decryptState(row.state_json, id, row.revision, encryptionKey);
    if (input.action === "delete") {
      if (deleteEventRow(db, id, row.revision, secretHash)) return { ok: true as const };
      continue;
    }
    if (input.action === "join") {
      if (
        sameHash(participantHash, row.admin_hash) ||
        sameHash(participantHash, row.invite_hash) ||
        sameHash(input.participantToken, await familyToken(id, row.admin_hash, encryptionKey))
      ) {
        throw new AppError(400, "El enlace personal debe ser distinto de los enlaces del grupo.");
      }
      const existing = state.participants.find((p) => sameHash(p.secretHash, participantHash));
      if (existing) {
        if (canonical(existing.name) !== canonical(input.name)) {
          throw new AppError(409, "Este enlace ya pertenece a otra inscripción. Abre tu enlace privado guardado.");
        }
        return { ok: true as const, participantId: existing.id };
      }
    }
    if (input.action === "draw" && state.status === "drawn") return { ok: true as const };
    if (state.status !== "open") {
      throw new AppError(409, "El sorteo ya se realizó. No se pueden cambiar las inscripciones ni las exclusiones.");
    }
    let participantId: string | undefined;
    switch (input.action) {
      case "join": {
        if (state.participants.length >= MAX_PARTICIPANTS) {
          throw new AppError(409, `Este intercambio ya tiene ${MAX_PARTICIPANTS} participantes.`);
        }
        if (input.partnerName && canonical(input.partnerName) === canonical(input.name)) {
          throw new AppError(400, "Escribe el nombre de tu pareja, distinto del tuyo.");
        }
        if (state.participants.some((p) => canonical(p.name) === canonical(input.name))) {
          throw new AppError(409, "Ya hay alguien con ese nombre. Añade un apellido para distinguirte.");
        }
        participantId = crypto.randomUUID();
        state.participants.push({
          id: participantId,
          name: input.name,
          partnerName: input.partnerName,
          household: "",
          secretHash: participantHash,
        });
        break;
      }
      case "participant":
      case "partner": {
        const person = state.participants.find((p) => p.id === input.participantId);
        if (!person) {
          throw new AppError(409, "Este participante ya no está inscrito. Actualiza la lista.");
        }
        if (input.partnerName && canonical(input.partnerName) === canonical(person.name)) {
          throw new AppError(400, "Una persona no puede indicarse a sí misma como pareja.");
        }
        person.partnerName = input.partnerName;
        if (input.action === "participant") person.household = input.household;
        break;
      }
      case "household": {
        const person = state.participants.find((p) => p.id === input.participantId);
        if (!person) {
          throw new AppError(409, "Este participante ya no está inscrito. Actualiza la lista.");
        }
        person.household = input.household;
        break;
      }
      case "exclusion": {
        if (
          input.a === input.b ||
          ![input.a, input.b].every((pid) => state.participants.some((p) => p.id === pid))
        ) {
          throw new AppError(400, "Elige dos participantes distintos del intercambio.");
        }
        state.exclusions = state.exclusions.filter(
          ([a, b]) => !((a === input.a && b === input.b) || (a === input.b && b === input.a)),
        );
        if (input.enabled) state.exclusions.push([input.a, input.b]);
        break;
      }
      case "remove": {
        state.participants = state.participants.filter((p) => p.id !== input.participantId);
        state.exclusions = state.exclusions.filter((pair) => !pair.includes(input.participantId!));
        break;
      }
      case "draw": {
        state.assignments = draw(state.participants, state.exclusions);
        state.status = "drawn";
        break;
      }
    }
    const encrypted = await encryptState(state, id, row.revision + 1, encryptionKey);
    if (updateEventState(db, id, row.revision, encrypted)) {
      return participantId ? { ok: true as const, participantId } : { ok: true as const };
    }
  }
  throw new AppError(503, "Hay varios cambios al mismo tiempo. Espera un momento y vuelve a intentar.");
}
