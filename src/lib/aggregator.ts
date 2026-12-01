import type { BudgetRow } from "@/generated/prisma/client";
import type { ChartData, SummaryTile } from "@/types";
import { formatCurrency, abbreviateCurrency, formatPercent, calculateChange } from "./format";
import {
  amountTypeLabel,
  normalizeAmountType,
  preferredColumnForYear,
  type FinancialRow,
} from "./financial-series";

export function groupAndSum(
  rows: BudgetRow[],
  groupField: keyof BudgetRow
): Record<string, number> {
  const groups: Record<string, number> = {};
  for (const row of rows) {
    const key = (row[groupField] as string) || "Other";
    groups[key] = (groups[key] || 0) + row.amount;
  }
  return groups;
}

export function toChartData(groups: Record<string, number>): ChartData {
  const sorted = Object.entries(groups).sort((a, b) => b[1] - a[1]);
  return {
    labels: sorted.map(([k]) => k),
    values: sorted.map(([, v]) => v),
  };
}

export function buildExpenseSummaryTiles(
  currentRows: BudgetRow[],
  previousRows: BudgetRow[]
): SummaryTile[] {
  const currentTotal = currentRows.reduce((s, r) => s + r.amount, 0);

  const byFunction = groupAndSum(currentRows, "functionArea");
  const topFunction = Object.entries(byFunction).sort((a, b) => b[1] - a[1])[0];

  const tiles: SummaryTile[] = [
    { label: "Total Budget", value: abbreviateCurrency(currentTotal) },
    {
      label: "Largest Area",
      value: topFunction ? topFunction[0] : "N/A",
    },
  ];

  if (previousRows.length > 0) {
    const previousTotal = previousRows.reduce((s, r) => s + r.amount, 0);
    const change = calculateChange(previousTotal, currentTotal);
    tiles.push(
      {
        label: "$ Change from Last Year",
        value: formatCurrency(change.absolute),
        change: formatPercent(change.percent),
        changeType: change.absolute >= 0 ? "positive" : "negative",
      },
      {
        label: "% Change from Last Year",
        value: formatPercent(change.percent),
        changeType: change.percent >= 0 ? "positive" : "negative",
      }
    );
  }

  return tiles;
}

export function buildRevenueSummaryTiles(
  currentRows: BudgetRow[],
  previousRows: BudgetRow[]
): SummaryTile[] {
  const currentTotal = currentRows.reduce((s, r) => s + r.amount, 0);

  const byCat = groupAndSum(currentRows, "category1");
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];

  const tiles: SummaryTile[] = [
    { label: "Total Revenue", value: abbreviateCurrency(currentTotal) },
    { label: "Top Source", value: topCat ? topCat[0] : "N/A" },
  ];

  if (previousRows.length > 0) {
    const previousTotal = previousRows.reduce((s, r) => s + r.amount, 0);
    const change = calculateChange(previousTotal, currentTotal);
    tiles.push(
      {
        label: "$ Change",
        value: formatCurrency(change.absolute),
        changeType: change.absolute >= 0 ? "positive" : "negative",
      },
      {
        label: "% Change",
        value: formatPercent(change.percent),
        changeType: change.percent >= 0 ? "positive" : "negative",
      }
    );
  }

  return tiles;
}

export function getDistinctFiscalYears(rows: { fiscalYear: string }[]): string[] {
  const years = [...new Set(rows.map((r) => r.fiscalYear))];
  return years.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

export interface YearComparison {
  currentYear: string;
  currentType: string;
  previousYear: string | null;
  previousType: string | null;
  allYears: string[];
  /** "FY2026 – FY2027", or "FY2025 Actual – FY2027 Budget" when the types differ. */
  comparisonLabel: string;
}

/**
 * The headline year is the latest with Budget figures, so Request or
 * Recommended years in a multi-year plan don't take over. It is compared with
 * the latest earlier year of the same type; if there is none, with the latest
 * earlier year of any type, and the label then names both types.
 */
export function detectCurrentAndPreviousYear(rows: FinancialRow[]): YearComparison {
  const years = getDistinctFiscalYears(rows);
  const typeOf = (year: string) => preferredColumnForYear(rows, year)?.amountType ?? "budget";
  const hasType = (year: string, type: string) =>
    rows.some((r) => r.fiscalYear === year && normalizeAmountType(r.amountType) === type);

  const budgetYears = years.filter((y) => hasType(y, "budget"));
  const currentYear = budgetYears.at(-1) ?? years.at(-1) ?? "2026";
  const currentType = typeOf(currentYear);

  const earlier = years.slice(0, years.indexOf(currentYear));
  const previousYear = earlier.filter((y) => hasType(y, currentType)).at(-1) ?? earlier.at(-1) ?? null;
  const previousType = previousYear ? typeOf(previousYear) : null;

  const comparisonLabel =
    previousType === currentType
      ? `FY${previousYear} – FY${currentYear}`
      : `FY${previousYear} ${amountTypeLabel(previousType ?? "")} – FY${currentYear} ${amountTypeLabel(currentType)}`;

  return { currentYear, currentType, previousYear, previousType, allYears: years, comparisonLabel };
}

export function getDistinctFunds(rows: BudgetRow[]): { code: string; name: string }[] {
  const funds = new Map<string, string>();
  for (const row of rows) {
    if (row.fundCode) {
      funds.set(row.fundCode, row.fundName || row.fundCode);
    }
  }
  return Array.from(funds.entries()).map(([code, name]) => ({ code, name }));
}
