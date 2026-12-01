// Category rule tests (QA list section F).
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import { csvFile, ingest, ingestBoth } from "./test-helpers";

const fieldsOf = (mappings: { sourceColumn: string; targetField: string }[]) =>
  Object.fromEntries(mappings.map((m) => [m.sourceColumn, m.targetField]));

test("T24: expenses with account numbers and no Function column import", async () => {
  const r = await ingestBoth(
    [
      ["Account Number", "Description", "2024 ACTUAL", "2025 BUDGET"],
      ["010-113-57300", "ACTUARIAL SERVICES", "1,000,000.00", "1,050,000.00"],
      ["010-114-52000", "GENERAL EXPENSES", "400.00", "450.00"],
    ],
    "expenses"
  );
  assert.equal(r.error, undefined);
  assert.deepEqual(r.totals, { "2024 actual": 1000400, "2025 budget": 1050450 });
  assert.ok(r.rows?.every((x) => x.functionArea === null));

  // The original sample file has the same shape.
  const sample = fs.readFileSync(path.join(__dirname, "..", "..", "sample-data", "csv", "expenses.csv"), "utf8");
  const s = await ingest(csvFile(sample, "expenses.csv"), "expenses");
  assert.equal(s.rows?.length, 1320);
});

test("T25: reserves in long layout (Fiscal Year + Balance)", async () => {
  const r = await ingestBoth(
    [
      ["Fiscal Year", "Fund Name", "Category", "Balance"],
      ["FY2025", "General Stabilization", "General", 2490000],
      ["FY2025", "Free Cash", "General", 1940000],
      ["FY2026", "General Stabilization", "General", 2610000],
      ["FY2026", "Free Cash", "General", 2070000],
    ],
    "reserves"
  );
  assert.deepEqual(fieldsOf(r.mappings), {
    "Fiscal Year": "fiscalYear",
    "Fund Name": "fundName",
    Category: "category1",
    Balance: "amount",
  });
  assert.equal(r.rows?.length, 4);
  assert.ok(r.rows?.every((x) => x.amountType === "balance"));
  assert.deepEqual(r.totals, { "2025 balance": 4430000, "2026 balance": 4680000 });
});

test("a Balance column in an expenses file is not taken as the amount", async () => {
  const r = await ingest(
    csvFile("Department,Function,FY2026 Budget,Balance\nPolice,Public Safety,100,5\n"),
    "expenses"
  );
  assert.equal(fieldsOf(r.mappings!).Balance, "skip");
});
