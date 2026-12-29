"""Convert the priced BOM workbook into data/lincoln.db.

The workbook stores formulas without saved results, so every calculated column
is worked out here with the same rounding the sheet uses.

Usage: python scripts/build_db.py "<workbook.xlsx>"
"""
import os
import sqlite3
import sys
from decimal import ROUND_HALF_UP, Decimal

import openpyxl

OUT = os.path.join(os.path.dirname(__file__), "..", "data", "lincoln.db")


def num(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else 0


def r2(v):
    """Excel ROUND(v, 2): half away from zero, on 15 significant digits."""
    return float(Decimal(f"{v:.15g}").quantize(Decimal("0.01"), ROUND_HALF_UP))


def text(v):
    return None if v is None else str(v).strip()


def price(qty, material_rate, hours, rate):
    if qty is None:
        return (None,) * 5
    q, m, h, r = num(qty), num(material_rate), num(hours), num(rate)
    unit = r2(m + h * r)
    return r2(q * m), q * h, r2(q * h * r), unit, r2(q * unit)


def main(path):
    wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
    if os.path.exists(OUT):
        os.remove(OUT)
    db = sqlite3.connect(OUT)
    db.executescript(
        """
        CREATE TABLE bom (
          line INTEGER PRIMARY KEY, excel_row INTEGER, trade TEXT, category TEXT, item TEXT,
          size TEXT, spec TEXT, qty REAL, unit TEXT, material_rate REAL, hours_per_unit REAL,
          labour_rate REAL, unit_rate REAL, amount REAL, material_cost REAL, labour_hours REAL,
          labour_cost REAL, drawing TEXT, status TEXT, note TEXT, price_basis TEXT,
          price_note TEXT, takeoff_line TEXT);
        CREATE TABLE trade_lines (
          id INTEGER PRIMARY KEY, tab TEXT, excel_row INTEGER, item TEXT, size TEXT, spec TEXT,
          qty REAL, unit TEXT, material_rate REAL, hours_per_unit REAL, labour_rate REAL,
          unit_rate REAL, amount REAL, material_cost REAL, labour_hours REAL, labour_cost REAL,
          drawing TEXT, price_basis TEXT, price_note TEXT, takeoff_lines TEXT);
        CREATE TABLE trade_summary (
          trade TEXT PRIMARY KEY, estimate_row INTEGER, lines INTEGER, material_cost REAL,
          labour_hours REAL, labour_cost REAL, direct_cost REAL, share_of_direct_cost REAL);
        CREATE TABLE sheet_text (tab TEXT, excel_row INTEGER, col TEXT, value TEXT);
        """
    )

    bom, lines, other = [], [], []
    for ws in wb:
        is_bom = ws.title == "BOM"
        is_text = ws.title in ("Estimate", "Sources")
        for i, row in enumerate(ws.iter_rows(values_only=True), 1):
            if all(c is None for c in row):
                continue
            row = list(row) + [None] * (19 - len(row))
            if not is_text and i >= 7:
                if is_bom:
                    (n, trade, cat, item, size, spec, qty, unit, mr, hu, lr, _, _,
                     drawing, status, note, basis, pnote, takeoff) = row[:19]
                    mat, hrs, lab, ur, amt = price(qty, mr, hu, lr)
                    bom.append((n, i, text(trade), text(cat), text(item), text(size), text(spec),
                                qty, text(unit), mr, hu, lr, ur, amt, mat, hrs, lab, text(drawing),
                                text(status), text(note), text(basis), text(pnote), text(takeoff)))
                else:
                    item, size, spec, qty, unit, mr, hu, lr = row[1:9]
                    if item is None:
                        continue
                    mat, hrs, lab, ur, amt = price(qty, mr, hu, lr)
                    lines.append((None, ws.title, i, text(item), text(size), text(spec), qty,
                                  text(unit), mr, hu, lr, ur, amt, mat, hrs, lab, text(row[15]),
                                  text(row[16]), text(row[17]), text(row[18])))
            else:
                for c, v in enumerate(row):
                    if v is not None and (is_text or is_bom):
                        other.append((ws.title, i, openpyxl.utils.get_column_letter(c + 1), text(v)))

    db.executemany(f"INSERT INTO bom VALUES ({','.join('?' * 23)})", bom)
    db.executemany(f"INSERT INTO trade_lines VALUES ({','.join('?' * 20)})", lines)
    db.executemany("INSERT INTO sheet_text VALUES (?,?,?,?)", other)

    tabs = [ws.title for ws in wb if ws.title not in ("Estimate", "BOM", "Sources")]
    order = {t: i for i, t in enumerate(["Other"] + [t for t in tabs if t != "Other"], 20)}
    for t in tabs:
        db.execute(
            """INSERT INTO trade_summary SELECT ?, ?, COUNT(*), COALESCE(SUM(material_cost),0),
               COALESCE(SUM(labour_hours),0), COALESCE(SUM(labour_cost),0),
               COALESCE(SUM(amount),0), 0 FROM trade_lines WHERE tab = ?""", (t, order[t], t))
    db.execute("""UPDATE trade_summary SET share_of_direct_cost =
                  direct_cost / (SELECT SUM(direct_cost) FROM trade_summary)""")
    db.executescript(
        """
        CREATE INDEX bom_trade ON bom(trade);
        CREATE INDEX bom_amount ON bom(amount);
        CREATE INDEX bom_status ON bom(status);
        CREATE INDEX lines_tab ON trade_lines(tab, excel_row);
        CREATE VIRTUAL TABLE bom_fts USING fts5(
          item, trade, size, spec, drawing, note, takeoff_line,
          content='bom', content_rowid='line', tokenize='porter unicode61');
        INSERT INTO bom_fts(bom_fts) VALUES('rebuild');
        ANALYZE;
        """
    )
    db.commit()
    db.execute("VACUUM")
    for label, q in {
        "bom": "SELECT COUNT(*), SUM(amount), SUM(material_cost), SUM(labour_cost), SUM(labour_hours) FROM bom",
        "trade_lines": "SELECT COUNT(*), SUM(amount), SUM(material_cost), SUM(labour_cost), SUM(labour_hours) FROM trade_lines",
        "tabs": "SELECT COUNT(*), SUM(direct_cost) FROM trade_summary",
    }.items():
        print(label, db.execute(q).fetchone())
    db.close()
    print("size MB", round(os.path.getsize(OUT) / 1e6, 1))


if __name__ == "__main__":
    main(sys.argv[1])
