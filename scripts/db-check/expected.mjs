// In danh mục đối tượng MONG ĐỢI: nạp supabase/schema.sql vào Postgres tạm (PGlite) rồi chạy catalog.sql.
//   node scripts/db-check/expected.mjs > expected.txt
import fs from 'node:fs';
import path from 'node:path';
import { freshDb } from '../../tests/db/pg.js';

const db = await freshDb();
const sql = fs.readFileSync(path.join(import.meta.dirname, 'catalog.sql'), 'utf8');
const { rows } = await db.query(sql);
process.stdout.write(rows.map((r) => r.line).join('\n') + '\n');
