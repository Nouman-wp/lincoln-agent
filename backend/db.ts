import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

export type Row = Record<string, string | number | null>;

let db: DatabaseSync | undefined;

function open() {
  if (!db) {
    // Hosts start the server from either the repository root or the frontend folder.
    const file = ["data", "../data"].map((d) => path.join(process.cwd(), d, "lincoln.db")).find((f) => existsSync(f));
    if (!file) throw new Error("data/lincoln.db is missing.");
    db = new DatabaseSync(file, { readOnly: true });
    db.exec("PRAGMA query_only = 1; PRAGMA mmap_size = 67108864; PRAGMA cache_size = -32000;");
  }
  return db;
}

/** Trusted queries written in this codebase. */
export function all(sql: string, ...params: SQLInputValue[]): Row[] {
  return open().prepare(sql).all(...params) as Row[];
}

const BLOCKED =
  /\b(pragma|attach|detach|vacuum|insert|update|delete|drop|alter|create|reindex|recursive|load_extension|randomblob|zeroblob|sqlite_\w+)\b/i;

export const MAX_ROWS = 50;

/** Runs one read-only SELECT written by the model. */
export function runSelect(input: string) {
  const sql = input.trim().replace(/;\s*$/, "");
  const bare = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/"[^"]*"/g, '""');
  if (!/^(select|with)\b/i.test(sql)) throw new Error("Only SELECT queries are allowed.");
  if (bare.includes(";")) throw new Error("Send one statement at a time.");
  if (/--|\/\*/.test(bare)) throw new Error("Comments are not allowed.");
  const hit = bare.match(BLOCKED);
  if (hit) throw new Error(`"${hit[0]}" is not allowed.`);

  const rows: Row[] = [];
  let truncated = false;
  for (const row of open().prepare(sql).iterate()) {
    if (rows.length === MAX_ROWS) {
      truncated = true;
      break;
    }
    rows.push(row as Row);
  }
  const total = truncated
    ? Number((open().prepare(`SELECT COUNT(*) AS n FROM (${sql})`).get() as Row).n)
    : rows.length;
  return { rows, total };
}
