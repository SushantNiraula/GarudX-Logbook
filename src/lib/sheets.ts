"use client";

// Spreadsheet preview in the browser. .xlsx/.xlsm via ExcelJS; .csv/.tsv parsed here.
// Old binary .xls and .ods are offered as downloads (no maintained parser on npm we can use here).

export type SheetKind = "xlsx" | "csv" | "tsv" | "other-sheet";
export interface Sheet {
  name: string;
  rows: string[][];
  truncated: boolean;
}

const MAX_ROWS = 2000;
const MAX_COLS = 80;

export function sheetKind(name: string, mime = ""): SheetKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xlsx" || ext === "xlsm" || mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") return "xlsx";
  if (ext === "csv" || mime === "text/csv") return "csv";
  if (ext === "tsv" || mime === "text/tab-separated-values") return "tsv";
  if (["xls", "ods", "numbers"].includes(ext) || mime === "application/vnd.ms-excel" || mime === "application/vnd.oasis.opendocument.spreadsheet")
    return "other-sheet";
  return null;
}

/** RFC 4180-style parser: quotes, escaped quotes, newlines inside quotes. */
export function parseDelimited(text: string, sep: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
      if (rows.length > MAX_ROWS) break;
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export async function parseSheet(buf: ArrayBuffer, kind: SheetKind): Promise<Sheet[]> {
  if (kind === "csv" || kind === "tsv") {
    const text = new TextDecoder("utf-8").decode(buf).replace(/^﻿/, "");
    const rows = parseDelimited(text, kind === "tsv" ? "\t" : ",");
    return [{ name: kind.toUpperCase(), rows: rows.slice(0, MAX_ROWS).map((r) => r.slice(0, MAX_COLS)), truncated: rows.length > MAX_ROWS }];
  }
  if (kind !== "xlsx") throw new Error("This format can't be previewed here. Download it instead.");
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const out: Sheet[] = [];
  wb.eachSheet((ws) => {
    const cols = Math.min(ws.actualColumnCount || ws.columnCount, MAX_COLS);
    const rows: string[][] = [];
    const last = Math.min(ws.actualRowCount ? ws.rowCount : 0, MAX_ROWS);
    for (let r = 1; r <= last; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= cols; c++) {
        let t = "";
        const cell = row.getCell(c);
        const v = cell.value as unknown;
        const d = v instanceof Date ? v : v && typeof v === "object" && "result" in v && (v as { result: unknown }).result instanceof Date ? (v as { result: Date }).result : null;
        if (d) {
          // Excel stores dates as UTC wall-clock; show them as written.
          const iso = d.toISOString();
          t = iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
        } else {
          try {
            t = cell.text ?? "";
          } catch {
            t = String(v ?? "");
          }
        }
        cells.push(t);
      }
      rows.push(cells);
    }
    // drop trailing empty rows
    while (rows.length && rows[rows.length - 1].every((x) => x === "")) rows.pop();
    out.push({ name: ws.name, rows, truncated: ws.rowCount > MAX_ROWS });
  });
  return out;
}

/** Excel-style column letters: 1 → A, 27 → AA. */
export function colName(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
