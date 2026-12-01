// Shared helpers for the ingestion tests: build CSV and Excel files in memory
// and run them through the same steps as the upload and save routes.
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseUploadedFile, validateParsedFile } from "./parser";
import { detectColumns } from "./column-detector";
import { normalizeRows, stripZeroAmountRows } from "./normalizer";
import type { DataCategory } from "@/types";

export type Cell = string | number | null;

export function csvFile(text: string, name = "test.csv"): File {
  return new File([text], name);
}

export function xlsxFile(
  sheets: Record<string, Cell[][]>,
  edit?: (wb: XLSX.WorkBook) => void,
  name = "test.xlsx"
): File {
  const wb = XLSX.utils.book_new();
  for (const [sheetName, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheetName);
  }
  edit?.(wb);
  return new File([XLSX.write(wb, { type: "buffer", bookType: "xlsx" })], name);
}

export function toCsv(rows: Cell[][], eol = "\n"): string {
  const quote = (c: Cell) => {
    const s = c == null ? "" : String(c);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(quote).join(",")).join(eol) + eol;
}

/** Run a file through the upload + save pipeline with the detected mappings. */
export async function ingest(file: File, category?: DataCategory) {
  let parsed;
  try {
    parsed = await parseUploadedFile(file);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const problems = validateParsedFile(parsed);
  if (problems.length > 0) return { error: problems.map((p) => p.message).join(" ") };
  // Mappings travel to the server as JSON, as they do from the browser.
  const detected = detectColumns(parsed.headers, parsed.rows, { category, fileName: file.name });
  const mappings = JSON.parse(JSON.stringify(detected));
  const rows = stripZeroAmountRows(normalizeRows(parsed.rows, mappings));
  const totals: Record<string, number> = {};
  for (const r of rows) {
    const key = `${r.fiscalYear} ${r.amountType}`;
    totals[key] = Math.round(((totals[key] ?? 0) + r.amount) * 100) / 100;
  }
  return { parsed, mappings, rows, totals, warnings: parsed.warnings ?? [] };
}

/** Both formats must give the same result for the same table. */
export async function ingestBoth(rows: Cell[][], category?: DataCategory) {
  const csv = await ingest(csvFile(toCsv(rows)), category);
  const xlsx = await ingest(xlsxFile({ Sheet1: rows }), category);
  assert.deepEqual(xlsx.error, csv.error, "CSV and Excel errors differ");
  assert.deepEqual(xlsx.rows, csv.rows, "CSV and Excel rows differ");
  assert.deepEqual(xlsx.mappings, csv.mappings, "CSV and Excel mappings differ");
  return csv;
}
