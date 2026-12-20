import type { Database } from "bun:sqlite";

export interface EventRow {
  id: string;
  admin_hash: string;
  invite_hash: string;
  revision: number;
  state_json: string;
}

export function getEventRow(db: Database, id: string): EventRow | null {
  return (
    db
      .query<EventRow, [string]>(
        "SELECT id, admin_hash, invite_hash, revision, state_json FROM events WHERE id = ?",
      )
      .get(id) ?? null
  );
}

export function insertEventRow(
  db: Database,
  row: { id: string; adminHash: string; inviteHash: string; stateJson: string },
): boolean {
  const result = db
    .query("INSERT OR IGNORE INTO events (id, admin_hash, invite_hash, revision, state_json) VALUES (?, ?, ?, 0, ?)")
    .run(row.id, row.adminHash, row.inviteHash, row.stateJson);
  return Number(result.changes) === 1;
}

export function updateEventState(
  db: Database,
  id: string,
  expectedRevision: number,
  stateJson: string,
): boolean {
  const result = db
    .query("UPDATE events SET state_json = ?, revision = revision + 1 WHERE id = ? AND revision = ?")
    .run(stateJson, id, expectedRevision);
  return Number(result.changes) === 1;
}

export function deleteEventRow(
  db: Database,
  id: string,
  revision: number,
  adminHash: string,
): boolean {
  const result = db
    .query("DELETE FROM events WHERE id = ? AND revision = ? AND admin_hash = ?")
    .run(id, revision, adminHash);
  return Number(result.changes) === 1;
}
