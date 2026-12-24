import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import 'dotenv/config';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || join(__dirname, '..', '..', 'data');

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });

export const DB_PATH = process.env.DB_PATH || join(DATA_DIR, 'dawra.db');
export const SCHEMA_PATH = join(__dirname, 'schema.sql');

let instance = null;

/** Open (or reuse) the SQLite connection and apply the schema. */
export function getDb() {
  if (instance) return instance;
  instance = new DatabaseSync(DB_PATH);
  instance.exec('PRAGMA foreign_keys = ON;');
  instance.exec('PRAGMA journal_mode = WAL;');
  const schema = readFileSync(SCHEMA_PATH, 'utf8');
  instance.exec(schema);
  return instance;
}

/** Close and forget the connection (used by tests / reset). */
export function closeDb() {
  if (instance) {
    try { instance.close(); } catch { /* already closed */ }
    instance = null;
  }
}

/** Run a single statement with parameters. */
export function run(sql, params = []) {
  return getDb().prepare(sql).run(...params);
}

/** Return all rows. */
export function all(sql, params = []) {
  return getDb().prepare(sql).all(...params).map((r) => ({ ...r }));
}

/** Return the first row or undefined. */
export function get(sql, params = []) {
  const row = getDb().prepare(sql).get(...params);
  return row ? { ...row } : undefined;
}

/** Wrap a set of statements in a transaction. */
export function tx(fn) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const result = fn(db);
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

/** ISO-ish SQLite datetime helper. */
export function now() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export default { getDb, closeDb, run, all, get, tx, now, DB_PATH };
