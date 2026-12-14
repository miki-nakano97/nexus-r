// Historial de modificaciones. Cualquier cambio que alguien pueda querer revisar después
// (vincular, desvincular y, más adelante, corregir resultados) deja una fila aquí.

import type { Db } from '../db/database.ts';

export type AuditEntry = {
  guildId?: string | null;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
  at: Date;
};

export type AuditRecord = Omit<AuditEntry, 'at'> & { id: number; createdAt: string };

const json = (value: unknown) => (value === undefined || value === null ? null : JSON.stringify(value));
const parse = (value: unknown) => (typeof value === 'string' ? (JSON.parse(value) as unknown) : null);

export function recordAudit(db: Db, entry: AuditEntry): void {
  db.prepare(
    `INSERT INTO audit_log (guild_id, actor_id, action, entity_type, entity_id, before, after, reason, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(entry.guildId ?? null, entry.actorId, entry.action, entry.entityType, entry.entityId, json(entry.before), json(entry.after), entry.reason ?? null, entry.at.toISOString());
}

export function auditFor(db: Db, entityType: string, entityId: string): AuditRecord[] {
  return db
    .prepare('SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY id')
    .all(entityType, entityId)
    .map((row) => ({
      id: Number(row.id),
      guildId: row.guild_id === null ? null : String(row.guild_id),
      actorId: String(row.actor_id),
      action: String(row.action),
      entityType: String(row.entity_type),
      entityId: String(row.entity_id),
      before: parse(row.before),
      after: parse(row.after),
      reason: row.reason === null ? null : String(row.reason),
      createdAt: String(row.created_at),
    }));
}
