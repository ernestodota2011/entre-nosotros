import { AppError } from "@entre-nosotros/core";
import type { Database } from "bun:sqlite";
import { openDatabase } from "../src/db.ts";
import { hash } from "@entre-nosotros/core";

export function database(filename = ":memory:"): Database {
  return openDatabase(filename);
}

export function token(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, "0")).join(
    "",
  );
}

export interface EventInput {
  id: string;
  name: string;
  date: string;
  budget: string;
  adminToken: string;
  inviteToken: string;
}

export async function eventInput(): Promise<EventInput> {
  const adminToken = token();
  return {
    id: crypto.randomUUID(),
    name: "Intercambio familiar reservado",
    date: "2026-12-24",
    budget: "$25",
    adminToken,
    inviteToken: await hash("invite:" + adminToken),
  };
}

export function joinInput(name: string, partnerName = "") {
  return { action: "join", name, partnerName, participantToken: token() };
}

export async function rejectsWithStatus(promise: Promise<unknown>, status: number): Promise<void> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError && error.status === status) return;
    throw error;
  }
  throw new Error(`Expected the operation to fail with status ${status}, but it succeeded.`);
}
