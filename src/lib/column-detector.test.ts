// Column-name recognition tests (QA list section D).
import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import {
  detectColumns,
  duplicateAmountColumnErrors,
  unsupportedAmountColumnWarning,
} from "./column-detector";
import type { DataCategory } from "@/types";

const fields = (headers: string[], category?: DataCategory) =>
  Object.fromEntries(
    detectColumns(headers, [], { category }).map((m) => [
      m.sourceColumn,
      m.targetField === "fyAmount" ? `FY${m.fiscalYear} ${m.amountType ?? "(no type)"}` : m.targetField,
    ])
  );

test("T12: many ways of writing year columns", () => {
  const headers = [
    "Department", "Function",
    "FY2023 Actual", "FY 2024 Actual", "fy25 actual", "2026 BUDGET",
    "  FY2026 Appropriation  ", "Budget FY2027", "FY2027 Recommended",
    "FY2028 Request", "FY2029",
  ];
  assert.deepEqual(fields(headers, "expenses"), {
    Department: "department",
    Function: "functionArea",
    "FY2023 Actual": "FY2023 actual",
    "FY 2024 Actual": "FY2024 actual",
    "fy25 actual": "FY2025 actual",
    "2026 BUDGET": "FY2026 budget",
    "  FY2026 Appropriation  ": "FY2026 budget",
    "Budget FY2027": "FY2027 budget",
    // Only Budget, Actual and Balance are imported; proposed amounts are skipped.
    "FY2027 Recommended": "skip",
    "FY2028 Request": "skip",
    FY2029: "FY2029 (no type)",
  });

  assert.match(
    unsupportedAmountColumnWarning(headers) ?? "",
    /^"FY2027 Recommended", "FY2028 Request" look like proposed amounts/
  );

  // The two FY2026 budget columns are reported instead of added together.
  const errors = duplicateAmountColumnErrors(detectColumns(headers, [], { category: "expenses" }));
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^"2026 BUDGET" and "FY2026 Appropriation" are both set to FY2026 Budget/);
});

test("T13: revenue column names", () => {
  assert.deepEqual(fields(["Revenue Type", "Revenue Source", "Detail", "FY2026 Budget"], "revenues"), {
    "Revenue Type": "category1",
    "Revenue Source": "category2",
    Detail: "lineItem",
    "FY2026 Budget": "FY2026 budget",
  });
  // Without a Revenue Source column, Detail is the subcategory.
  assert.equal(fields(["Category", "Detail", "Description"], "revenues").Detail, "category2");
});

test("T14: capital column names", () => {
  assert.deepEqual(
    fields(["Dept Code", "Dept", "Project Description", "Source", "FY2026 Budget"], "capital"),
    {
      "Dept Code": "skip",
      Dept: "department",
      "Project Description": "purpose",
      Source: "fundingSource",
      "FY2026 Budget": "FY2026 budget",
    }
  );
  // A capital file with both Project and Description keeps Project as the purpose.
  const both = fields(["Department", "Project", "Description", "Funding Source"], "capital");
  assert.equal(both.Project, "purpose");
  assert.equal(both["Funding Source"], "fundingSource");
});

test("every column name listed in DATA-FORMAT.md is recognized as documented", () => {
  const doc = fs.readFileSync(path.join(__dirname, "..", "..", "DATA-FORMAT.md"), "utf8");
  const sections: Record<string, DataCategory> = {
    Expenses: "expenses",
    Revenues: "revenues",
    "Capital Projects": "capital",
    Reserves: "reserves",
  };
  const fieldFor: Record<string, string> = {
    Department: "department",
    "Line Item": "lineItem",
    "Object Code": "objectCode",
    "Function Area": "functionArea",
    "Fund Code": "fundCode",
    "Fund Name": "fundName",
    Category: "category1",
    Subcategory: "category2",
    Purpose: "purpose",
    "Funding Source": "fundingSource",
  };

  let checked = 0;
  for (const [heading, category] of Object.entries(sections)) {
    const section = doc.split(`### ${heading}\n`)[1].split("\n### ")[0];
    for (const line of section.split("\n").filter((l) => l.startsWith("| ") && l.includes("`"))) {
      const [label, names] = line.split("|").slice(1, 3).map((c) => c.trim());
      const expected = fieldFor[label];
      if (!expected) continue; // amount columns are covered by T12
      for (const name of [...names.matchAll(/`([^`]+)`/g)].map((m) => m[1])) {
        assert.equal(fields([name], category)[name], expected, `${heading}: "${name}" should be ${label}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 30, `only ${checked} names were checked`);
});
