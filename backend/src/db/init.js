/**
 * DAWRA TN - database initialisation.
 * Usage:
 *   node src/db/init.js            # create / migrate schema (idempotent)
 *   node src/db/init.js --reset    # drop the database file first (destructive)
 */
import { existsSync, rmSync } from 'node:fs';
import { closeDb, DB_PATH, SCHEMA_PATH, getDb } from './index.js';
import { readFileSync } from 'node:fs';

const reset = process.argv.includes('--reset');

if (reset && existsSync(DB_PATH)) {
  rmSync(DB_PATH, { force: true });
  rmSync(`${DB_PATH}-wal`, { force: true });
  rmSync(`${DB_PATH}-shm`, { force: true });
  console.log(`[init] removed ${DB_PATH}`);
}

const schema = readFileSync(SCHEMA_PATH, 'utf8');
const db = getDb();
db.exec(schema);

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all();

console.log(`[init] database ready at ${DB_PATH}`);
console.log(`[init] ${tables.length} tables: ${tables.map((t) => t.name).join(', ')}`);
closeDb();
