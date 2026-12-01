// Reads the demo town's sample files with the same code an admin upload uses
// (parser, row cleaning, normalizer), so the demo matches what uploading
// those files would produce.
import * as fs from "fs";
import * as path from "path";
import { parseUploadedFile } from "../src/lib/parser";
import { normalizeRows, stripZeroAmountRows } from "../src/lib/normalizer";
import type { ColumnMappingInput, DataCategory, NormalizedRow } from "../src/types";

export const SAMPLE_DIR = path.join(__dirname, "..", "sample-data", "csv");

export interface SampleUpload {
  fileName: string;
  dataCategory: DataCategory;
  headers: string[];
  rows: NormalizedRow[];
}

const col = (sourceColumn: string, targetField: string): ColumnMappingInput => ({
  sourceColumn,
  targetField,
});
const year = (sourceColumn: string, fiscalYear: string, amountType: string): ColumnMappingInput => ({
  sourceColumn,
  targetField: "fyAmount",
  fiscalYear,
  amountType,
});

/** The column mappings an admin would confirm for each sample file. */
const SAMPLE_FILES: { fileName: string; dataCategory: DataCategory; mappings: ColumnMappingInput[] }[] = [
  {
    fileName: "expenses.csv",
    dataCategory: "expenses",
    mappings: [
      col("Account Number", "objectCode"),
      col("Description", "lineItem"),
      year("2023 ACTUAL", "2023", "actual"),
      year("2024 ACTUAL", "2024", "actual"),
      year("2025 BUDGET", "2025", "budget"),
      year("2026 BUDGET", "2026", "budget"),
    ],
  },
  {
    fileName: "revenues.csv",
    dataCategory: "revenues",
    mappings: [
      col("REV_CATEGORY_1", "category1"),
      col("REV_CATEGORY_2", "category2"),
      col("Description", "lineItem"),
      year("2023 ACTUAL", "2023", "actual"),
      year("2024 ACTUAL", "2024", "actual"),
      year("2025 ACTUAL", "2025", "actual"),
      year("2026 BUDGET", "2026", "budget"),
    ],
  },
  {
    fileName: "capital.csv",
    dataCategory: "capital",
    mappings: [
      col("FISCAL YEAR", "fiscalYear"),
      col("DEPARTMENT", "department"),
      col("PURPOSE", "purpose"),
      col("AMOUNT", "amount"),
      col("FUNDING SOURCE", "fundingSource"),
    ],
  },
  {
    fileName: "reserves.csv",
    dataCategory: "reserves",
    mappings: [
      col("Fund Name", "fundName"),
      col("Category", "category1"),
      ...["2022", "2023", "2024", "2025", "2026"].map((fy) => year(`FY${fy} Balance`, fy, "balance")),
    ],
  },
];

const FUND_NAMES: Record<string, string> = {
  "010": "General Fund",
  "600": "Sewer Enterprise",
  "650": "Transfer Station",
};

async function readSampleFile(fileName: string) {
  const content = fs.readFileSync(path.join(SAMPLE_DIR, fileName));
  return parseUploadedFile(new File([content], fileName));
}

/**
 * Sutton's expense file only has account numbers (fund-dept-object). Fill in
 * fund, department and function from the chart of accounts, as the town's
 * own export would.
 */
async function addChartOfAccounts(rows: NormalizedRow[]): Promise<NormalizedRow[]> {
  const chart = await readSampleFile("chart-of-accounts.csv");
  const departments = new Map(chart.rows.map((r) => [r["DEPT CODE"]?.trim(), r]));

  return rows.map((row) => {
    const [fundCode, departmentCode] = (row.objectCode ?? "").split("-");
    const entry = departmentCode ? departments.get(departmentCode) : undefined;
    return {
      ...row,
      fundCode: fundCode || null,
      fundName: FUND_NAMES[fundCode] ?? null,
      departmentCode: departmentCode || null,
      department: entry?.["DEPARTMENT"]?.trim() || null,
      functionArea: entry?.["FUNCTION_2"]?.trim() || entry?.["FUNCTION_1"]?.trim() || null,
    };
  });
}

export async function loadSampleData(): Promise<SampleUpload[]> {
  const uploads: SampleUpload[] = [];
  for (const { fileName, dataCategory, mappings } of SAMPLE_FILES) {
    const { headers, rows } = await readSampleFile(fileName);
    let normalized = stripZeroAmountRows(normalizeRows(rows, mappings));
    if (dataCategory === "expenses") normalized = await addChartOfAccounts(normalized);
    uploads.push({ fileName, dataCategory, headers, rows: normalized });
  }
  return uploads;
}
