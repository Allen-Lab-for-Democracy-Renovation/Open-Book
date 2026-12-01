import type { ColumnMappingInput, NormalizedRow } from "@/types";
import { parseAmount, readAmount } from "./format";

export function normalizeRows(
  rawRows: Record<string, string>[],
  mappings: ColumnMappingInput[]
): NormalizedRow[] {
  const fieldMap = new Map<string, string>();
  const fyColumns: { sourceColumn: string; fiscalYear: string; amountType: string }[] = [];
  let fiscalYearColumn: string | null = null;

  for (const m of mappings) {
    if (m.targetField === "skip") continue;
    if (m.targetField === "fyAmount" && m.fiscalYear) {
      fyColumns.push({
        sourceColumn: m.sourceColumn,
        fiscalYear: m.fiscalYear,
        amountType: m.amountType || "budget",
      });
    } else if (m.targetField === "fiscalYear") {
      fiscalYearColumn = m.sourceColumn;
    } else {
      fieldMap.set(m.targetField, m.sourceColumn);
    }
  }

  const get = (row: Record<string, string>, field: string): string | null => {
    const col = fieldMap.get(field);
    if (!col) return null;
    return cellText(row[col]) || null;
  };

  const results: NormalizedRow[] = [];

  for (const row of rawRows) {
    const baseRow = {
      fundCode: get(row, "fundCode"),
      fundName: get(row, "fundName"),
      department: get(row, "department"),
      departmentCode: get(row, "departmentCode"),
      functionArea: get(row, "functionArea"),
      lineItem: get(row, "lineItem"),
      objectCode: get(row, "objectCode"),
      category1: get(row, "category1"),
      category2: get(row, "category2"),
      purpose: get(row, "purpose"),
      fundingSource: get(row, "fundingSource"),
    };

    if (fyColumns.length > 0) {
      // Wide format: multiple FY columns → one row per FY
      for (const fyCol of fyColumns) {
        const amount = parseAmount(row[fyCol.sourceColumn]);
        if (amount === 0 && !row[fyCol.sourceColumn]) continue;
        results.push({
          ...baseRow,
          fiscalYear: fyCol.fiscalYear,
          amount,
          amountType: fyCol.amountType,
        });
      }
    } else if (fiscalYearColumn) {
      // Long format: one row per fiscal year, with the year, the amount and
      // (optionally) its type each in their own column
      const amountCol = fieldMap.get("amount") || findAmountColumn(row, fieldMap);
      const fiscalYear = normalizeFiscalYear(row[fiscalYearColumn]);
      const rawAmount = amountCol ? row[amountCol] : "";
      // A row without a year can't be placed on any chart, and without an
      // amount it carries no data
      // No Type column: the amount column's own name decides ("Balance").
      const amountType = normalizeAmountTypeLabel(get(row, "amountType") ?? typeFromHeader(amountCol));
      // Rows of a type OpenBook doesn't import (e.g. "Request") are left out.
      if (!fiscalYear || !cellText(rawAmount) || !amountType) continue;
      results.push({ ...baseRow, fiscalYear, amount: parseAmount(rawAmount), amountType });
    }
  }

  return results;
}

/**
 * Warn about amount cells that aren't numbers (e.g. "N/A", "TBD"). Those rows
 * are left out when saving, so the admin should know before confirming.
 */
export function unreadableAmountWarning(
  rawRows: Record<string, string>[],
  mappings: ColumnMappingInput[]
): string | null {
  const amountColumns = mappings
    .filter((m) => (m.targetField === "fyAmount" && m.fiscalYear) || m.targetField === "amount")
    .map((m) => m.sourceColumn);

  const examples = new Set<string>();
  let count = 0;
  for (const row of rawRows) {
    for (const column of amountColumns) {
      if (readAmount(row[column]) === null) {
        count++;
        examples.add(`"${cellText(row[column])}" in ${column}`);
      }
    }
  }
  if (count === 0) return null;

  const shown = [...examples].slice(0, 5).join(", ");
  return (
    `${count} amount${count === 1 ? "" : "s"} couldn't be read as numbers and will be left out: ${shown}` +
    `${examples.size > 5 ? ", and others" : ""}. Fix them in your file and upload again if they should be included.`
  );
}

/**
 * Warn about long-format rows whose Type isn't Budget, Actual or Balance
 * (e.g. "Request"); those rows are left out when saving.
 */
export function unsupportedTypeWarning(
  rawRows: Record<string, string>[],
  mappings: ColumnMappingInput[]
): string | null {
  const typeColumn = mappings.find((m) => m.targetField === "amountType")?.sourceColumn;
  if (!typeColumn) return null;
  const skipped = rawRows.map((row) => cellText(row[typeColumn])).filter((t) => t && !normalizeAmountTypeLabel(t));
  if (skipped.length === 0) return null;
  const values = [...new Set(skipped)].slice(0, 5).map((v) => `"${v}"`).join(", ");
  return (
    `${skipped.length} row${skipped.length === 1 ? "" : "s"} with a type of ${values} will be left out. ` +
    `OpenBook imports Budget, Actual and Balance amounts only.`
  );
}

/**
 * Remove noise rows where every amount field is 0 or null.
 * Call after normalization to strip rows that carry no financial data.
 */
export function stripZeroAmountRows(rows: NormalizedRow[]): NormalizedRow[] {
  return rows.filter((row) => row.amount !== 0 && row.amount != null);
}

/**
 * "2026", "FY2026", "FY 2026" and "FY26" all become "2026", matching the
 * years wide-format headers produce. Anything else is kept as typed.
 */
export function normalizeFiscalYear(value: string | undefined): string | null {
  const text = cellText(value);
  if (!text) return null;
  const match = text.match(/^(?:fy\s*)?(\d{4}|\d{2})$/i);
  if (!match) return text;
  return match[1].length === 2 ? `20${match[1]}` : match[1];
}

/** Proposed figures OpenBook doesn't import yet; these rows are left out. */
export const UNSUPPORTED_TYPE_PATTERN = /request|recommend|estimate|propos/i;

/**
 * Map a long-format Type cell ("Budget", "Adopted", "Actual", "Ending
 * Balance", ...) to budget, actual or balance. A blank cell is budget;
 * anything else (e.g. "Request") is null and the row is left out.
 */
export function normalizeAmountTypeLabel(value: string | null): string | null {
  const text = value?.trim().toLowerCase();
  if (!text) return "budget";
  if (UNSUPPORTED_TYPE_PATTERN.test(text)) return null;
  if (text.includes("balance")) return "balance";
  if (text.includes("actual")) return "actual";
  if (/budget|approp|adopted/.test(text)) return "budget";
  return null;
}

/**
 * True when every non-empty value looks like an amount type, which is how a
 * long-format "Type" column is told apart from a category column also named
 * "Type".
 */
export function looksLikeAmountTypes(values: string[]): boolean {
  const filled = values.map(cellText).filter(Boolean);
  return (
    filled.length > 0 &&
    filled.every((v) => /budget|actual|balance|approp|adopted/i.test(v) || UNSUPPORTED_TYPE_PATTERN.test(v))
  );
}

/**
 * Trimmed text of a cell, or "" for anything that isn't a string, so a stray
 * non-text value can't crash a save with "trim is not a function".
 */
function cellText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** "Balance" or "Actual" in an amount column's name; anything else is budget. */
function typeFromHeader(header: string | null): string | null {
  return header && /balance|actual/i.test(header) ? header : null;
}

function findAmountColumn(
  row: Record<string, string>,
  fieldMap: Map<string, string>
): string | null {
  const mapped = new Set(fieldMap.values());
  for (const key of Object.keys(row)) {
    if (mapped.has(key)) continue;
    if (/amount|budget|actual|balance/i.test(key)) {
      return key;
    }
  }
  return null;
}
