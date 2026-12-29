import { tool } from "ai";
import { z } from "zod";
import { forget, remember, searchChats, type Account } from "@/backend/account";
import { all, runSelect, type Row } from "@/backend/db";

export const tools = {
  run_sql: tool({
    description:
      "Run one read-only SQLite SELECT over the workbook. Use for totals, counts, filters, rankings, comparisons and lookups. SQLite does all arithmetic.",
    inputSchema: z.object({ sql: z.string().describe("A single SELECT statement") }),
  }),
  search_items: tool({
    description:
      "Full-text search over BOM items, sizes, specs, trades, drawings and notes, and the notes on the Estimate and Sources tabs. Use when you are unsure how the sheet words something. Try synonyms.",
    inputSchema: z.object({ query: z.string().describe("A few keywords, e.g. 'grab bar stainless'") }),
  }),
  read_rows: tool({
    description:
      "Read raw rows from any tab by Excel row number. Tabs are 'BOM', 'Estimate', 'Sources' or a trade tab name.",
    inputSchema: z.object({
      tab: z.string(),
      from_row: z.number().int(),
      to_row: z.number().int(),
    }),
  }),
};

/** Only offered to people who are signed in. */
export const memoryTools = {
  remember: tool({
    description:
      "Save one short note about the user for future conversations. Use when they ask you to remember something, or state a lasting preference, role or focus. Not for workbook figures or passing questions.",
    inputSchema: z.object({ fact: z.string().describe("One sentence without their name, e.g. 'Prefers short answers'") }),
  }),
  forget: tool({
    description: "Delete one saved note by its id, when the user asks or it is no longer true.",
    inputSchema: z.object({ id: z.number().int() }),
  }),
  search_past_chats: tool({
    description: "Search the user's earlier conversations with you. Use when they refer to something discussed before that is not in this chat.",
    inputSchema: z.object({ query: z.string().describe("A few keywords") }),
  }),
};
export type ToolOutput = { rows: Row[]; total: number; note?: string };

/** Rows of the Estimate and Sources tabs that contain every word. */
function searchNotes(words: string[]) {
  const text = "group_concat(value, ': ')";
  return all(
    `SELECT tab, excel_row, ${text} AS text FROM (SELECT * FROM sheet_text WHERE tab IN ('Estimate', 'Sources') ORDER BY rowid)
     GROUP BY tab, excel_row HAVING ${words.map(() => `${text} LIKE ?`).join(" AND ")} ORDER BY tab DESC, excel_row LIMIT 5`,
    ...words.map((w) => `%${w}%`),
  );
}

function search(query: string): ToolOutput {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
  if (!words.length) return { rows: [], total: 0 };
  const sql = `SELECT b.trade, b.item, b.size, b.spec, b.unit, COUNT(*) AS lines, SUM(b.qty) AS qty,
      ROUND(SUM(b.amount), 2) AS amount, MIN(b.line) AS first_line
    FROM bom_fts f JOIN bom b ON b.line = f.rowid WHERE bom_fts MATCH ?
    GROUP BY b.trade, b.item, b.size, b.spec, b.unit ORDER BY MIN(f.rank) LIMIT 20`;
  const notes = searchNotes(words);
  const count = "SELECT COUNT(*) AS n FROM bom_fts WHERE bom_fts MATCH ?";
  for (const [joiner, note] of [[" AND ", undefined], [" OR ", "No line has every word; these match some."]] as const) {
    const match = words.map((w) => `"${w}"*`).join(joiner);
    const rows = all(sql, match);
    if (rows.length) return { rows: [...notes, ...rows], total: Number(all(count, match)[0].n) + notes.length, note };
  }
  if (notes.length) return { rows: notes, total: notes.length };
  return { rows: [], total: 0, note: "Nothing found. Try another word for it." };
}

function readRows(tab: string, from: number, to: number): ToolOutput {
  const end = Math.min(to, from + 29);
  const text = all(
    "SELECT excel_row, col, value FROM sheet_text WHERE tab = ? COLLATE NOCASE AND excel_row BETWEEN ? AND ? ORDER BY rowid",
    tab, from, end,
  );
  const lines =
    tab.toLowerCase() === "bom"
      ? all("SELECT * FROM bom WHERE excel_row BETWEEN ? AND ?", from, end)
      : all("SELECT * FROM trade_lines WHERE tab = ? COLLATE NOCASE AND excel_row BETWEEN ? AND ?", tab, from, end);
  const rows = [...text, ...lines];
  return { rows, total: rows.length };
}

const said = (note: string): ToolOutput => ({ rows: [], total: 0, note });

export async function runTool(name: string, input: unknown, account?: Account): Promise<ToolOutput> {
  if (name in memoryTools) {
    if (!account) throw new Error("The user is not signed in.");
    if (name === "remember") {
      await remember(account, (input as { fact: string }).fact);
      return said("Saved.");
    }
    if (name === "forget") {
      await forget(account, (input as { id: number }).id);
      return said("Forgotten.");
    }
    const rows = await searchChats(account, (input as { query: string }).query);
    return { rows, total: rows.length, note: rows.length ? "Excerpts from earlier chats. Check any figure against the workbook again." : "No earlier chat mentions that." };
  }
  switch (name) {
    case "run_sql":
      return runSelect((input as { sql: string }).sql);
    case "search_items":
      return search((input as { query: string }).query);
    case "read_rows": {
      const r = input as { tab: string; from_row: number; to_row: number };
      return readRows(r.tab, r.from_row, r.to_row);
    }
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

/** The figure, when a result is a single number. */
export function onlyNumber({ rows, total }: ToolOutput) {
  const values = total === 1 && rows.length === 1 ? Object.values(rows[0]) : [];
  return values.length === 1 && typeof values[0] === "number" ? values[0] : undefined;
}

/** Compact form for the model: header once, long text trimmed. */
export function forModel({ rows, total, note }: ToolOutput) {
  if (!rows.length) return note ?? "0 rows";
  const cut = (v: Row[string]) => {
    if (typeof v === "number") return Number(v.toFixed(4));
    return typeof v === "string" && v.length > 400 ? `${v.slice(0, 400)}...` : v;
  };
  // A row count above a single result reads like the answer, so it is left out.
  if (total === 1 && rows.length === 1)
    return [note, ...Object.entries(rows[0]).map(([k, v]) => `${k}: ${v === null ? "blank" : cut(v)}`)].filter(Boolean).join("\n").slice(0, 12000);
  const same = rows.every((r) => Object.keys(r).join() === Object.keys(rows[0]).join());
  const body = same
    ? [Object.keys(rows[0]), ...rows.map((r) => Object.values(r).map(cut))].map((r) => JSON.stringify(r)).join("\n")
    : rows.map((r) => JSON.stringify(r)).join("\n");
  const head = total > rows.length ? `${total} rows in total, first ${rows.length} shown` : `${total} rows`;
  return [note, head, body].filter(Boolean).join("\n").slice(0, 12000);
}
