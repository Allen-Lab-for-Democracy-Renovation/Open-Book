import Papa from "papaparse";
import * as XLSX from "xlsx";
import type { ParsedFile } from "@/types";

export function parseCSV(content: string): ParsedFile {
  if (!content.trim()) {
    throw new Error("File is empty.");
  }

  // Locate the header row first so title rows above it can be skipped.
  const preview = Papa.parse<string[]>(content, { header: false, preview: 50 });
  const headerIndex = findHeaderRow(preview.data);
  checkDuplicateHeaders((preview.data[headerIndex] ?? []).map((h) => String(h).trim()));

  const result = Papa.parse<Record<string, string>>(content, {
    header: true,
    skipEmptyLines: true,
    skipFirstNLines: headerIndex,
    transformHeader: (h) => h.trim(),
  });

  // One-column files have no delimiter to detect; validateParsedFile reports
  // them with a clearer message.
  const errors = result.errors.filter((e) => e.code !== "UndetectableDelimiter");
  if (errors.length > 0) {
    throw new Error(`CSV parse error on row ${errors[0].row ?? "?"}: ${errors[0].message}`);
  }

  const headers = result.meta.fields || [];
  if (headers.length === 0) {
    throw new Error("No column headers found in CSV file.");
  }

  return { headers, rows: result.data };
}

export function parseExcel(buffer: ArrayBuffer): ParsedFile {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "array", cellDates: true });
  } catch {
    throw new Error("Could not read Excel file. It may be corrupted or in an unsupported format.");
  }

  if (workbook.SheetNames.length === 0) {
    throw new Error("Excel file has no sheets.");
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  // Read numbers by value, not displayed text, so number formats can't alter
  // them (dropped cents, "(5,000)" negatives, a year shown as "2,026.00").
  for (const [address, cell] of Object.entries(sheet)) {
    if (!address.startsWith("!") && cell.t === "n") cell.w = String(cell.v);
  }

  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: true,
  });
  if (!grid.some((row) => row.some((cell) => cellText(cell)))) {
    throw new Error("File is empty.");
  }

  // Headers come from the grid, not row-object keys, which would reorder
  // number-like headers such as "2025" to the front.
  const headerIndex = findHeaderRow(grid);
  const names = grid[headerIndex].map((h) => String(h ?? "").trim());
  checkDuplicateHeaders(names);
  const headers = uniqueHeaders(names);

  const range = XLSX.utils.decode_range(sheet["!ref"] ?? "A1");
  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(sheet, {
    header: headers,
    range: range.s.r + headerIndex + 1,
    defval: "",
    raw: false,
  });

  // Only the first sheet is imported; warn if others contain data.
  const otherSheets = workbook.SheetNames.slice(1).filter((name) =>
    Object.entries(workbook.Sheets[name] ?? {}).some(
      ([address, cell]) => !address.startsWith("!") && cell.v != null && cell.v !== ""
    )
  );
  const warnings = otherSheets.length
    ? [
        `This workbook has ${otherSheets.length + 1} sheets with data, but only the first sheet, "${sheetName}", is read. ` +
          `The other sheets (${otherSheets.map((n) => `"${n}"`).join(", ")}) are not imported. ` +
          `Upload each sheet as its own file, or combine them into one sheet.`,
      ]
    : undefined;

  return { headers, rows, warnings };
}

/**
 * The header is the first row more than half as full as the widest row, so
 * title lines and blank rows above the table are skipped.
 */
function findHeaderRow(rows: unknown[][]): number {
  const counts = rows.map((row) => row.filter((cell) => cellText(cell)).length);
  const widest = Math.max(0, ...counts);
  return Math.max(counts.findIndex((n) => n > widest / 2), 0);
}

/** Repeated names would otherwise be renamed ("X_1") and imported twice. */
function checkDuplicateHeaders(names: string[]): void {
  const filled = names.filter(Boolean);
  const dupes = [...new Set(filled.filter((h, i) => filled.indexOf(h) !== i))];
  if (dupes.length > 0) {
    throw new Error(
      `Duplicate column names found: ${dupes.join(", ")}. Each column must have a unique name.`
    );
  }
}

/** Blank headers become "__EMPTY", "__EMPTY_1", ... as the xlsx library names them. */
function uniqueHeaders(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const base = name || "__EMPTY";
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}_${count}`;
  });
}

export function parseFile(content: string | ArrayBuffer, fileType: "csv" | "xlsx"): ParsedFile {
  return fileType === "csv"
    ? parseCSV(content as string)
    : parseExcel(content as ArrayBuffer);
}

/** Problems that make a parsed file unusable, for the upload screen. */
export function validateParsedFile(parsed: ParsedFile): { field: string; message: string }[] {
  const errors: { field: string; message: string }[] = [];
  const columns = parsed.headers.length;
  if (columns < 2) {
    errors.push({
      field: "headers",
      message: `File has only ${columns} column${columns === 1 ? "" : "s"}. Budget files need at least 2 columns.`,
    });
  }
  if (parsed.rows.length === 0) {
    errors.push({ field: "data", message: "File has headers but no data rows." });
  }
  return errors;
}

export function getFileType(fileName: string): "csv" | "xlsx" {
  return fileName.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv";
}

/**
 * Parse and clean an uploaded file. The upload preview and the save both use
 * this, so the saved rows are exactly the rows the admin previewed.
 */
export async function parseUploadedFile(file: File): Promise<ParsedFile> {
  const parsed =
    getFileType(file.name) === "xlsx"
      ? parseExcel(await file.arrayBuffer())
      : parseCSV(await file.text());
  return cleanRows(parsed);
}

// ---------------------------------------------------------------------------
// Removing clutter: blank rows, title rows, and subtotal/total rows
// ---------------------------------------------------------------------------

const TITLE_PATTERNS = [
  /\btown\s+of\b/i,
  /\bcity\s+of\b/i,
  /\bfy\s*20\d{2}\b/i,
  /\bbudget\b/i,
  /\bschedule\s+[a-z]/i,
];

const TOTAL_KEYWORDS = new Set(["total", "totals", "subtotal", "sub-total", "grand total"]);

/** "Total Fire", "Fire Total", "Subtotal - Fire": captures the "Fire" part. */
const TOTAL_OF_PATTERNS = [
  /^(?:grand\s+|sub-?)?totals?\b\W*(.+)$/i,
  /^(.+?)\W*\b(?:sub-?)?totals?$/i,
];

/** Parsers can return non-strings (e.g. Papa's `__parsed_extra` array). */
function cellText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Lowercased label without decoration such as "** TOTAL **" or "--- Subtotal:". */
function label(cell: string): string {
  return cell.replace(/^[\s*_\-:]+|[\s*_\-:]+$/g, "").toLowerCase();
}

function isTitleRow(cells: string[], columnCount: number): boolean {
  const filled = cells.filter(Boolean);
  return columnCount >= 2 && filled.length === 1 && TITLE_PATTERNS.some((p) => p.test(filled[0]));
}

/**
 * A row is a total when any cell is a bare total keyword ("Total",
 * "** SUBTOTAL **"), or reads "Total X" / "X Total" where X appears elsewhere
 * in the file ("Total Fire" when Fire is a department). Lines such as
 * "Total Compensation Study" are kept because no "Compensation Study" exists.
 */
function isTotalRow(cells: string[], knownValues: Set<string>): boolean {
  return cells.some((cell) => {
    const text = label(cell);
    if (TOTAL_KEYWORDS.has(text)) return true;
    return TOTAL_OF_PATTERNS.some((pattern) => {
      const subject = text.match(pattern)?.[1];
      return subject !== undefined && knownValues.has(label(subject));
    });
  });
}

/** Remove blank, title, and total rows. Run after parsing, before column detection. */
export function cleanRows(parsed: ParsedFile): ParsedFile {
  const columnCount = parsed.headers.length;
  const table = parsed.rows.map((row) => ({
    row,
    cells: parsed.headers.map((h) => cellText(row[h])),
  }));

  const knownValues = new Set<string>();
  for (const { cells } of table) {
    for (const cell of cells) if (cell) knownValues.add(label(cell));
  }

  const rows = table
    .filter(({ cells }) => cells.some(Boolean))
    .filter(({ cells }) => !isTitleRow(cells, columnCount))
    .filter(({ cells }) => !isTotalRow(cells, knownValues))
    .map(({ row }) => row);

  return { ...parsed, rows };
}
