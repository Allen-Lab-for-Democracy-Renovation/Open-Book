// Multiple-fiscal-year tests (QA list section E): reading year layouts, and
// which year the portal headlines and compares against.
import test from "node:test";
import assert from "node:assert/strict";
import { detectCurrentAndPreviousYear } from "./aggregator";
import { preferredRowsForYear } from "./financial-series";
import { unsupportedTypeWarning } from "./normalizer";
import { csvFile, ingest, ingestBoth, toCsv, type Cell } from "./test-helpers";

const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

test("T15: long layout with Actual and Budget for the same year", async () => {
  const r = await ingestBoth(
    [
      ["Year", "Department", "Function", "Type", "Amount"],
      [2024, "Police", "Public Safety", "Actual", 1250000],
      [2024, "DPW", "Public Works", "Actual", 800000],
      [2025, "Police", "Public Safety", "Actual", 1300000],
      [2025, "DPW", "Public Works", "Actual", 835000],
      [2025, "Police", "Public Safety", "Budget", 1280000],
      [2025, "DPW", "Public Works", "Budget", 812300],
      [2026, "Police", "Public Safety", "Budget", 1340000],
      [2026, "DPW", "Public Works", "Budget", 860000],
    ],
    "expenses"
  );
  const fields = Object.fromEntries(r.mappings.map((m: { sourceColumn: string; targetField: string }) => [m.sourceColumn, m.targetField]));
  assert.equal(fields.Year, "fiscalYear");
  assert.equal(fields.Type, "amountType");
  assert.equal(fields.Amount, "amount");
  assert.deepEqual(r.totals, {
    "2024 actual": 2050000,
    "2025 actual": 2135000,
    "2025 budget": 2092300,
    "2026 budget": 2200000,
  });
});

test("T16: years written inconsistently are the same years", async () => {
  const r = await ingest(
    csvFile(
      toCsv([
        ["Fiscal Year", "Department", "Function", "Amount"],
        ["FY2025", "Police", "Public Safety", 100],
        ["2026", "Police", "Public Safety", 200],
        ["FY 2027", "Police", "Public Safety", 300],
        ["FY27", "Fire", "Public Safety", 400],
      ])
    ),
    "expenses"
  );
  assert.deepEqual(r.totals, { "2025 budget": 100, "2026 budget": 200, "2027 budget": 700 });
});

test("T17: five-year capital plan in long layout", async () => {
  const projects: Cell[][] = Array.from({ length: 14 }, (_, i) => [
    `FY${2025 + (i % 5)}`, ["DPW", "Fire", "Schools"][i % 3], `Project ${i + 1}`, 100000 + i * 1000, "Free Cash",
  ]);
  const r = await ingestBoth([["Fiscal Year", "Department", "Purpose", "Amount", "Funding Source"], ...projects], "capital");
  assert.equal(r.rows?.length, 14);
  assert.deepEqual([...new Set(r.rows?.map((x) => x.fiscalYear))].sort(), ["2025", "2026", "2027", "2028", "2029"]);
});

test("T18: wide capital plan imports the adopted FY2027 budget and skips requests", async () => {
  const r = await ingest(
    csvFile(
      toCsv([
        ["Department", "Purpose", "Funding Source", "FY2027 Budget", "FY2028 Request", "FY2029 Request", "FY2030 Request", "FY2031 Request"],
        ["DPW", "Roads", "Free Cash", 500000, 520000, 540000, 560000, 900000],
        ["Fire", "Engine", "Borrowing", 300000, 0, 0, 0, 918000],
      ])
    ),
    "capital"
  );
  const years = detectCurrentAndPreviousYear(r.rows!);
  assert.equal(years.currentYear, "2027");
  assert.equal(sum(preferredRowsForYear(r.rows!, years.currentYear)), 800000);
  assert.deepEqual([...new Set(r.rows?.map((x) => x.amountType))], ["budget"]);
});

test("T19: year taken from the file name, or left for the admin", async () => {
  const table = toCsv([
    ["Department", "Purpose", "Funding Source", "Amount"],
    ["DPW", "Roads", "Free Cash", 500000],
  ]);
  const named = await ingest(csvFile(table, "T19-capital-expenses-FY2026.csv"), "capital");
  const amount = named.mappings.find((m: { sourceColumn: string }) => m.sourceColumn === "Amount");
  assert.equal(amount.targetField, "fyAmount");
  assert.equal(amount.fiscalYear, "2026");
  assert.equal(amount.amountType, undefined); // the admin chooses the type

  const unnamed = await ingest(csvFile(table, "capital.csv"), "capital");
  const blank = unnamed.mappings.find((m: { sourceColumn: string }) => m.sourceColumn === "Amount");
  assert.equal(blank.targetField, "fyAmount");
  assert.equal(blank.fiscalYear, undefined); // the mapping screen asks for it

  const typed = await ingest(csvFile(table, "capital_budget_2026.csv"), "capital");
  assert.equal(typed.mappings.find((m: { sourceColumn: string }) => m.sourceColumn === "Amount").amountType, "budget");
});

test("long layout with Request rows keeps Budget and Actual typed, leaves Request out", async () => {
  const r = await ingest(
    csvFile(
      toCsv([
        ["Year", "Department", "Function", "Type", "Amount"],
        [2026, "Police", "Public Safety", "Actual", 90],
        [2027, "Police", "Public Safety", "Budget", 100],
        [2028, "Police", "Public Safety", "Request", 200],
        [2028, "Fire", "Public Safety", "Recommended Budget", 300],
      ])
    ),
    "expenses"
  );
  assert.equal(r.mappings.find((m: { sourceColumn: string }) => m.sourceColumn === "Type").targetField, "amountType");
  assert.deepEqual(r.totals, { "2026 actual": 90, "2027 budget": 100 });
  assert.match(
    unsupportedTypeWarning(r.parsed!.rows, r.mappings) ?? "",
    /^2 rows with a type of "Request", "Recommended Budget" will be left out/
  );
});

const row = (fiscalYear: string, amountType: string, amount: number) => ({ fiscalYear, amountType, amount });

test("T21: a budget year with only actuals before it says so in the label", () => {
  const years = detectCurrentAndPreviousYear([
    row("2024", "actual", 2210000),
    row("2025", "actual", 2294000),
    row("2025", "budget", 2200000),
  ]);
  assert.equal(years.currentYear, "2025");
  assert.equal(years.previousYear, "2024");
  assert.equal(years.comparisonLabel, "FY2024 Actual – FY2025 Budget");
});

test("T22: capital budget and actual for the same year are not added together", () => {
  const rows = [row("2026", "budget", 1203000), row("2026", "actual", 1209500)];
  const { currentYear } = detectCurrentAndPreviousYear(rows);
  assert.equal(sum(preferredRowsForYear(rows, currentYear)), 1203000);
});

test("T23: revenues with gaps compare like with like, or label the difference", () => {
  const gaps = [row("2023", "actual", 26900000), row("2025", "actual", 27740000), row("2027", "budget", 29240000)];
  assert.equal(detectCurrentAndPreviousYear(gaps).comparisonLabel, "FY2025 Actual – FY2027 Budget");

  const withBudget = [...gaps, row("2023", "budget", 27000000)];
  const years = detectCurrentAndPreviousYear(withBudget);
  assert.equal(years.previousYear, "2023");
  assert.equal(years.comparisonLabel, "FY2023 – FY2027");
});

test("sample data keeps comparing consecutive budget years", () => {
  const years = detectCurrentAndPreviousYear([
    row("2023", "actual", 1), row("2024", "actual", 1), row("2025", "budget", 1), row("2026", "budget", 1),
  ]);
  assert.equal(years.comparisonLabel, "FY2025 – FY2026");
});
