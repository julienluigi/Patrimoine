// Base D1 de test : vraie base SQLite en mémoire (node:sqlite), avec l'interface de D1 utilisée par le worker
// (prepare → bind → first / all / run, batch en transaction). Le schéma est celui livré : worker/notifications-schema.sql.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch (e) { /* Node sans SQLite : tests ignorés */ }
export const sqliteAvailable = !!DatabaseSync;

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(fileURLToPath(new URL('../../worker/notifications-schema.sql', import.meta.url)), 'utf8'));
  const norm = v => (v === undefined ? null : v);
  const statement = (sql, values = []) => ({
    sql, values,
    bind: (...v) => statement(sql, v.map(norm)),
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) }),
    run: async () => db.prepare(sql).run(...values),
  });
  return {
    raw: db,
    prepare: sql => statement(sql),
    batch: async list => {
      db.exec('BEGIN');
      try { const out = list.map(s => db.prepare(s.sql).run(...s.values)); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
