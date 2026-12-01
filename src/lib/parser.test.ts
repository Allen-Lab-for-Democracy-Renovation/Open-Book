// File-reading, clutter and amount tests (QA list sections A, B and C). Each
// case is built as a CSV and, where it applies, as the same table in Excel.
import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { unreadableAmountWarning } from "./normalizer";
import { parseAmount, readAmount } from "./format";
import { csvFile, ingest, ingestBoth, toCsv, xlsxFile, type Cell } from "./test-helpers";

const T01: Cell[][] = [
  ["Department", "Function", "Description", "FY2024 Actual", "FY2025 Actual", "FY2026 Budget", "FY2027 Budget"],
  ["Police", "Public Safety", "Patrol", 1000000, 1040000, 1070000, 1110000],
  ["Fire", "Public Safety", "Suppression", 600000, 620000, 640000, 660000],
  ["DPW", "Public Works", "Roads", 300000, 310000, 320000, 330000],
  ["Library", "Culture & Recreation", "Books", 200000, 210000, 220000, 230000],
  ["Clerk", "General Government", "Elections", 110000, 114000, 117000, 123000],
];

test("T01: clean baseline, 4 years, Actual + Budget (CSV and Excel)", async () => {
  const r = await ingestBoth(T01);
  assert.equal(r.rows?.length, 20);
  assert.deepEqual(r.totals, {
    "2024 actual": 2210000,
    "2025 actual": 2294000,
    "2026 budget": 2367000,
    "2027 budget": 2453000,
  });
});

test("T02: special characters, CRLF, commas and quotes in cells", async () => {
  const rows: Cell[][] = [
    ["Department", "Function", "Description", "FY2026 Budget"],
    ["Council on Aging – Senior Center", "Human Services", 'Meals, "Wheels" program', "11,000"],
    ["Café", "Culture & Recreation", "Coffee, tea", "$11,000.00"],
    ["Fire", "Public Safety", "Équipement", 11000],
  ];
  const r = await ingest(csvFile(toCsv(rows, "\r\n")));
  assert.equal(r.rows?.length, 3);
  assert.deepEqual(r.totals, { "2026 budget": 33000 });
  assert.equal(r.rows?.[0].department, "Council on Aging – Senior Center");
  assert.equal(r.rows?.[0].lineItem, 'Meals, "Wheels" program');
  assert.equal(r.rows?.[1].department, "Café");
});

test("T03: semicolon-delimited CSV with European numbers", async () => {
  const text =
    "Department;Function;FY2026 Budget\n" +
    "Police;Public Safety;42.000,50\n" +
    "Fire;Public Safety;1.250.000\n";
  const r = await ingest(csvFile(text));
  assert.equal(r.error, undefined);
  assert.deepEqual(r.rows?.map((x) => x.amount), [42000.5, 1250000]);
});

test("parseAmount: US and European separators", () => {
  assert.equal(parseAmount("42.000,50"), 42000.5);
  assert.equal(parseAmount("1.250.000,00"), 1250000);
  assert.equal(parseAmount("42,50"), 42.5);
  assert.equal(parseAmount("1,234"), 1234);
  assert.equal(parseAmount("1,250,000.50"), 1250000.5);
  assert.equal(parseAmount("$(5,000)"), -5000);
  assert.equal(parseAmount("-1234.5"), -1234.5);
  assert.equal(parseAmount("2026"), 2026);
});

test("readAmount: negatives, scale suffixes, placeholders and junk", () => {
  assert.equal(readAmount("(5,000)"), -5000);
  assert.equal(readAmount("$(7,500)"), -7500);
  assert.equal(readAmount("-$7,500"), -7500);
  assert.equal(readAmount("300-"), -300);
  assert.equal(readAmount("1.2M"), 1200000);
  assert.equal(readAmount("$1.1 m"), 1100000);
  assert.equal(readAmount("500K"), 500000);
  assert.equal(readAmount("15 000"), 15000);
  assert.equal(readAmount("-"), 0);
  assert.equal(readAmount(""), 0);
  assert.equal(readAmount("N/A"), null);
  assert.equal(readAmount("12abc"), null);
  assert.equal(readAmount("#N/A"), null);
});

test("T04: empty file", async () => {
  assert.equal((await ingest(csvFile("  \n"))).error, "File is empty.");
  assert.equal((await ingest(xlsxFile({ Sheet1: [] }))).error, "File is empty.");
});

test("T05: header row only", async () => {
  const r = await ingestBoth([["Department", "Function", "FY2026 Budget"]]);
  assert.equal(r.error, "File has headers but no data rows.");
});

test("T06: only one column", async () => {
  const r = await ingestBoth([["FY2026 Budget"], [100], [200]]);
  assert.match(r.error ?? "", /^File has only 1 column\b/);
});

test("T07: duplicate column names are rejected", async () => {
  const r = await ingestBoth([
    ["Department", "Function", "FY2026 Budget", "FY2026 Budget"],
    ["Police", "Public Safety", 1000000, 1020000],
  ]);
  assert.match(r.error ?? "", /^Duplicate column names found: FY2026 Budget\b/);
});

test("T26: workbook with one sheet per year warns that only the first is read", async () => {
  const sheet = (fy: string, amount: number): Cell[][] => [
    ["Department", "Function", `${fy} Budget`],
    ["Police", "Public Safety", amount],
  ];
  const r = await ingest(
    xlsxFile({ FY2025: sheet("FY2025", 1), FY2026: sheet("FY2026", 2), FY2027: sheet("FY2027", 3) })
  );
  assert.equal(r.rows?.length, 1);
  assert.equal(r.warnings?.length, 1);
  assert.match(r.warnings![0], /only the first sheet, "FY2025"/);
  assert.match(r.warnings![0], /"FY2026", "FY2027"/);

  // A single-sheet workbook gets no warning, and neither do empty extra sheets.
  const single = await ingest(xlsxFile({ Sheet1: sheet("FY2026", 1), Sheet2: [] }));
  assert.deepEqual(single.warnings, []);
});

test("T27: merged title row, accounting format, SUM total row", async () => {
  const rows: Cell[][] = [
    ["Town of Testville - FY2026 Budget", null, null, null],
    ["Department", "Function", "Description", "FY2026 Budget"],
    ["Police", "Public Safety", "Patrol", 600000],
    ["Fire", "Public Safety", "Suppression", 640000],
    ["DPW", "Public Works", "Snow credit", -45000],
    ["Total", null, null, 1195000],
  ];
  const accounting = '_($* #,##0_);_($* (#,##0);_($* "-"??_);_(@_)';
  const file = xlsxFile({ Budget: rows }, (wb) => {
    const ws = wb.Sheets.Budget;
    ws["!merges"] = [XLSX.utils.decode_range("A1:D1")];
    for (const addr of ["D3", "D4", "D5", "D6"]) ws[addr].z = accounting;
    ws.D6.f = "SUM(D3:D5)";
  });
  const r = await ingest(file);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.parsed?.headers, ["Department", "Function", "Description", "FY2026 Budget"]);
  assert.equal(r.rows?.length, 3);
  assert.deepEqual(r.totals, { "2026 budget": 1195000 });
  assert.ok(r.rows?.some((x) => x.amount === -45000));

  // The same table as CSV, title row included, reads the same way.
  const csv = await ingest(csvFile(toCsv(rows)));
  assert.deepEqual(csv.rows, r.rows);
});

test("numeric year header keeps its column order and Total rows are dropped", async () => {
  const r = await ingestBoth([
    ["Department", "Function", "Description", 2025, "FY2026 Budget"],
    ["Police", "Public Safety", "Patrol", 1234.5, -5000],
    ["Total", null, null, 1234.5, -5000],
  ]);
  assert.deepEqual(r.parsed?.headers, ["Department", "Function", "Description", "2025", "FY2026 Budget"]);
  assert.equal(r.rows?.length, 2);
});

test("T09: title rows and a blank row above the header are skipped", async () => {
  const r = await ingestBoth([
    ["Town of Testville", null, null, null],
    ["FY2026 Operating Budget – as voted at Town Meeting", "Prepared by Finance", null, null],
    [null, null, null, null],
    ["Department", "Function", "Description", "FY2026 Budget"],
    ...T01.slice(1).map((row) => [row[0], row[1], row[2], row[5]]),
  ]);
  assert.deepEqual(r.parsed?.headers, ["Department", "Function", "Description", "FY2026 Budget"]);
  assert.equal(r.rows?.length, 5);
  assert.deepEqual(r.totals, { "2026 budget": 2367000 });
});

test("T10: subtotal and total rows are removed, real 'Total ...' lines kept", async () => {
  const r = await ingestBoth([
    ["Department", "Function", "Description", "FY2026 Budget"],
    ["Police", "Public Safety", "Patrol", 1000000],
    ["Fire", "Public Safety", "Suppression", 600000],
    ["Fire", "Public Safety", "Total", 600000],
    ["Total Fire", null, null, 600000],
    ["** SUBTOTAL **", null, null, 2200000],
    ["DPW", "Public Works", "Roads", 400000],
    ["Human Resources", "General Government", "Total Compensation Study", 225000],
    ["Total", null, null, 2225000],
    ["Grand Total", null, null, 2225000],
  ]);
  assert.equal(r.rows?.length, 4);
  assert.deepEqual(r.totals, { "2026 budget": 2225000 });
  assert.ok(r.rows?.some((x) => x.lineItem === "Total Compensation Study"));
});

test("T11 (CSV): different ways of writing amounts", async () => {
  const values = [
    "$1,250,000", "1,234.56", "-5000", "15 000", "-", "0", "",
    "(5,000)", "$(7,500)", "1.2M", "300-", "N/A",
  ];
  const rows: Cell[][] = [
    ["Department", "Function", "Description", "FY2026 Budget"],
    ...values.map((v, i) => ["Police", "Public Safety", `Line ${i + 1}`, v]),
  ];
  const r = await ingest(csvFile(toCsv(rows)));
  assert.deepEqual(
    r.rows?.map((x) => x.amount),
    [1250000, 1234.56, -5000, 15000, -5000, -7500, 1200000, -300]
  );
  assert.deepEqual(r.totals, { "2026 budget": 2448434.56 });

  const warning = unreadableAmountWarning(r.parsed!.rows, r.mappings);
  assert.match(warning ?? "", /^1 amount couldn't be read as numbers and will be left out: "N\/A" in FY2026 Budget\./);
});

test("T11 (Excel): Accounting format negatives keep their sign", async () => {
  const accounting = '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)';
  const file = xlsxFile(
    {
      Budget: [
        ["Department", "Function", "Description", "FY2026 Budget"],
        ["Police", "Public Safety", "Patrol", 1250000],
        ["Fire", "Public Safety", "Supplies", 1234.56],
        ["DPW", "Public Works", "Credit", -5000],
        ["Clerk", "General Government", "Refund", -7500],
      ],
    },
    (wb) => {
      for (const addr of ["D2", "D3", "D4", "D5"]) wb.Sheets.Budget[addr].z = accounting;
    }
  );
  const r = await ingest(file);
  assert.deepEqual(r.totals, { "2026 budget": 1238734.56 });
  assert.equal(unreadableAmountWarning(r.parsed!.rows, r.mappings), null);
});
