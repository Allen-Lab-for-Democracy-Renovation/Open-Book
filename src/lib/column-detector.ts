import type { ColumnMappingInput, DataCategory, DetectedMapping } from "@/types";
import { looksLikeAmountTypes } from "./normalizer";

type Rule = [field: string, pattern: RegExp];

/**
 * Column-name rules in priority order: for each rule, the first unclaimed
 * header that matches gets that field (one header per field). Exact names come
 * before loose ones, so "Dept" wins Department over "Dept Code".
 */
const EXACT_RULES: Rule[] = [
  ["department", /^dept$/i],
  ["department", /^department$/i],
  ["department", /^dept(artment)?\s*name$/i],
  ["lineItem", /^line\s*item$/i],
  ["lineItem", /^description$/i],
  ["objectCode", /^(object|obj)\s*code$/i],
  ["objectCode", /^account$/i],
  ["objectCode", /^account\s*(number|#|no|code)$/i],
  ["functionArea", /^function(\s*area)?$/i],
  ["functionArea", /^program(\s*area)?$/i],
  ["fundCode", /^fund(\s*(code|#|no|number))?$/i],
  ["fundName", /^fund\s*(name|description)$/i],
  ["category1", /^(revenue\s*)?category$/i],
  ["category2", /^sub-?\s*category$/i],
  ["purpose", /^(purpose|project|project\s*name)$/i],
  ["fundingSource", /^(funding|fund)\s*source$/i],
  ["fiscalYear", /^(fiscal\s*year|fy|year)$/i],
  ["amount", /^(amount|total\s*amount|dollars?)$/i],
  ["amountType", /^(amount|budget)\s*type$/i],
];

const LOOSE_RULES: Rule[] = [
  ["department", /department|division|dept/i],
  ["lineItem", /line\s*item|account\s*desc|description|detail|^name$/i],
  ["objectCode", /object\s*code|obj\s*code|account\s*(number|#|no)/i],
  ["functionArea", /function|func/i],
  ["fundCode", /fund\s*(code|#|no)/i],
  ["fundName", /fund\s*(name|desc)/i],
  ["category1", /rev.*cat.*1|revenue\s*type|^source$|^type$/i],
  ["category2", /rev.*cat.*2|sub.*cat/i],
  ["fundingSource", /fund.*source/i],
];

/** Where a data type reads a name differently, its rules come first. */
const CATEGORY_RULES: Partial<Record<DataCategory, Rule[]>> = {
  revenues: [
    ["category2", /^sub-?\s*category$/i],
    ["category2", /^revenue\s*source$/i],
    ["category2", /^detail$/i],
  ],
  capital: [
    ["fundingSource", /^(funding|fund)\s*source$/i],
    ["fundingSource", /^source$/i],
    ["purpose", /^(purpose|project|project\s*name)$/i],
    ["purpose", /^project\s*description$/i],
    ["purpose", /^description$/i],
  ],
  reserves: [["amount", /^(ending\s*|fund\s*)?balance$/i]],
};

/**
 * "FY2026 Budget", "fy25 actual", "2026 Ending Balance", or with the type
 * first: "Budget FY2027". A bare "FY2029" is recognized with no type, so the
 * admin chooses one rather than it being assumed.
 */
const AMOUNT_TYPE_WORDS =
  "actual|budget|appropriation|approp|adopted|recommended|request|estimate|ending\\s+balance|balance";
const YEAR_THEN_TYPE = new RegExp(`(?:fy\\s*)?(\\d{2}|\\d{4})\\s*(${AMOUNT_TYPE_WORDS})`, "i");
const TYPE_THEN_YEAR = new RegExp(`^(${AMOUNT_TYPE_WORDS})\\s*(?:fy\\s*)?(\\d{2}|\\d{4})$`, "i");
const YEAR_ONLY = /^(?:fy\s*)?(\d{4})$/i;

/** The amount types OpenBook imports. */
export const AMOUNT_TYPES = [
  { value: "budget", label: "Budget" },
  { value: "actual", label: "Actual" },
  { value: "balance", label: "Balance" },
];
const isSupportedType = (type?: string) => AMOUNT_TYPES.some((t) => t.value === type);

function amountTypeFromWord(word: string): string {
  const w = word.toLowerCase();
  if (w.includes("balance")) return "balance";
  if (w === "actual") return "actual";
  if (/budget|approp|adopted/.test(w)) return "budget";
  return w; // recommended, request, estimate: recognized but not imported
}

function matchFYAmount(header: string): Omit<DetectedMapping, "sourceColumn" | "targetField"> | null {
  const typeFirst = header.match(TYPE_THEN_YEAR);
  const yearFirst = header.match(YEAR_THEN_TYPE);
  const [year, word] = typeFirst ? [typeFirst[2], typeFirst[1]] : yearFirst ? [yearFirst[1], yearFirst[2]] : [];
  if (year && word) {
    return {
      fiscalYear: year.length === 2 ? `20${year}` : year,
      amountType: amountTypeFromWord(word),
      confidence: 0.95,
    };
  }
  const yearOnly = header.match(YEAR_ONLY);
  return yearOnly ? { fiscalYear: yearOnly[1], confidence: 0.5 } : null;
}

/**
 * A year in the file name, as in "capital-FY2026.csv" or "budget_2026.xlsx",
 * with its amount type when the name gives one.
 */
function periodFromFileName(fileName: string): { fiscalYear?: string; amountType?: string } {
  const name = fileName.replace(/\.[^.]+$/, "");
  const fy = name.match(/(?:^|[^a-z0-9])fy[\s_-]*(\d{4}|\d{2})(?!\d)/i)?.[1] ?? name.match(/(?<!\d)(20\d{2})(?!\d)/)?.[1];
  const word = name.match(new RegExp(AMOUNT_TYPE_WORDS, "i"))?.[0];
  return {
    fiscalYear: fy ? (fy.length === 2 ? `20${fy}` : fy) : undefined,
    amountType: word ? amountTypeFromWord(word) : undefined,
  };
}

export function detectColumns(
  headers: string[],
  sampleRows: Record<string, string>[] = [],
  { category, fileName = "" }: { category?: DataCategory; fileName?: string } = {}
): DetectedMapping[] {
  const mappings: DetectedMapping[] = headers.map((header) => {
    const fy = matchFYAmount(header.trim());
    if (!fy) return { sourceColumn: header, targetField: "skip", confidence: 0 };
    // Request / Recommended / Estimate columns are recognized but skipped.
    if (fy.amountType && !isSupportedType(fy.amountType)) {
      return { sourceColumn: header, targetField: "skip", confidence: 0.9, fiscalYear: fy.fiscalYear };
    }
    return { sourceColumn: header, targetField: "fyAmount", ...fy };
  });

  const rules = [...((category && CATEGORY_RULES[category]) ?? []), ...EXACT_RULES, ...LOOSE_RULES];
  const usedFields = new Set<string>();
  for (const [field, pattern] of rules) {
    if (usedFields.has(field)) continue;
    const match = mappings.find((m) => m.targetField === "skip" && pattern.test(m.sourceColumn.trim()));
    if (match) {
      match.targetField = field;
      match.confidence = 0.9;
      usedFields.add(field);
    }
  }

  // A single "Amount" column with no year anywhere in the columns: the year
  // comes from the file name, or is left blank for the admin to fill in.
  const amountColumn = mappings.find((m) => m.targetField === "amount");
  if (amountColumn && !usedFields.has("fiscalYear") && !mappings.some((m) => m.targetField === "fyAmount")) {
    const { fiscalYear, amountType } = periodFromFileName(fileName);
    Object.assign(amountColumn, {
      targetField: "fyAmount",
      confidence: 0.5,
      fiscalYear,
      amountType: isSupportedType(amountType) ? amountType : undefined,
    });
  }

  // Long format: a "Type" column whose values are all Budget / Actual /
  // Balance is the amount type, not a category.
  const isLongFormat = usedFields.has("fiscalYear") && !mappings.some((m) => m.targetField === "fyAmount");
  if (isLongFormat && !usedFields.has("amountType")) {
    const typeColumn = mappings.find(
      (m) =>
        (m.targetField === "category1" || m.targetField === "skip") &&
        looksLikeAmountTypes(sampleRows.map((row) => row[m.sourceColumn]))
    );
    if (typeColumn) {
      typeColumn.targetField = "amountType";
      typeColumn.confidence = 0.9;
    }
  }

  return mappings;
}

/** Warn that per-year Request / Recommended / Estimate columns are skipped. */
export function unsupportedAmountColumnWarning(headers: string[]): string | null {
  const columns = headers.filter((h) => {
    const type = matchFYAmount(h.trim())?.amountType;
    return type !== undefined && !isSupportedType(type);
  });
  if (columns.length === 0) return null;
  return (
    `${columns.map((c) => `"${c.trim()}"`).join(", ")} ${columns.length === 1 ? "looks" : "look"} like ` +
    `proposed amounts (Request, Recommended or Estimate). OpenBook imports Budget, Actual and Balance ` +
    `amounts only, so ${columns.length === 1 ? "it is" : "they are"} set to "Skip this column".`
  );
}

/**
 * Amount columns set to the same year and type would be added together, so
 * each pair is reported for the admin to fix.
 */
export function duplicateAmountColumnErrors(mappings: ColumnMappingInput[]): string[] {
  const byKey = new Map<string, string[]>();
  for (const m of mappings) {
    if (m.targetField !== "fyAmount" || !m.fiscalYear?.trim() || !m.amountType) continue;
    const type = AMOUNT_TYPES.find((t) => t.value === m.amountType)?.label ?? m.amountType;
    const key = `FY${m.fiscalYear.trim()} ${type}`;
    byKey.set(key, [...(byKey.get(key) ?? []), m.sourceColumn.trim()]);
  }
  return [...byKey]
    .filter(([, columns]) => columns.length > 1)
    .map(
      ([key, columns]) =>
        `${columns.map((c) => `"${c}"`).join(" and ")} are both set to ${key}, so they would be added together. Change one, or set it to "Skip this column".`
    );
}

export const TARGET_FIELDS = [
  { value: "department", label: "Department" },
  { value: "lineItem", label: "Line Item / Description" },
  { value: "objectCode", label: "Account / Object Code" },
  { value: "functionArea", label: "Function Area" },
  { value: "fundCode", label: "Fund Code" },
  { value: "fundName", label: "Fund Name" },
  { value: "category1", label: "Category" },
  { value: "category2", label: "Subcategory" },
  { value: "purpose", label: "Purpose / Project" },
  { value: "fundingSource", label: "Funding Source" },
  { value: "fiscalYear", label: "Fiscal Year" },
  { value: "fyAmount", label: "Fiscal Year Amount" },
  { value: "amount", label: "Amount (with a Fiscal Year column)" },
  { value: "amountType", label: "Amount Type (Budget / Actual / Balance)" },
  { value: "skip", label: "Skip this column" },
];
