# Demo data: Town of Alder Brook

A complete, fictional town budget that imports cleanly and exercises every
public page: Expenses, Revenues, Capital, Reserves and the home page. Every
file exists as CSV (`csv/`) and Excel (`xlsx/`) with identical numbers.

For edge cases and known failures, see `testing-data-set/` instead.

> **Use the CSV files for now.** Excel uploads currently fail when you click
> Save: the admin page re-reads the `.xlsx` as text
> (see `testing-data-set/README.md`, "Known blockers"). The Excel files are
> correct, and the server parses them to the same totals as the CSVs, so they
> will work once that bug is fixed.

## Files and upload order

Upload these in any order. Choose the category named in the file. The
detected column mappings are already correct, so you can save without changes.

| File | Category | Shows off | Rows saved | Years / types |
|------|----------|-----------|-----------:|---------------|
| `expenses-FY2024-FY2027` | Expenses | Several years in one file; Budget and Actual for the same year (FY2025); two funds (General, Sewer Enterprise); 20 departments in 8 functions | 295 | FY2024 actual, FY2025 actual + budget, FY2026 budget, FY2027 budget |
| `revenues-FY2024-FY2027` | Revenues | Same years as expenses; Category → Subcategory → Line Item; one negative line (bond premium) | 80 | same as expenses |
| `capital-FY2025` | Capital Projects | One file per year, with the year in the name | 8 | FY2025 budget |
| `capital-FY2026` | Capital Projects | Second year, added without replacing FY2025 | 9 | FY2026 budget |
| `capital-FY2027` | Capital Projects | Third year; becomes the current capital year | 9 | FY2027 budget |
| `reserves-FY2022-FY2026` | Reserves | Five years of fund balances | 30 | FY2022–FY2026 balance |

Uploading the three capital files one after another should **not** trigger a
"replace existing data" prompt, because each covers a different year. To see
that prompt, upload `capital-FY2026` a second time.

## What you should see after uploading

Totals the site should display (verified with `scripts/check-sample-datasets.ts`):

| | FY2024 | FY2025 | FY2026 | FY2027 |
|---|---:|---:|---:|---:|
| Expenses, Actual | 34,083,900 | 34,362,963 | | |
| Expenses, Budget | | 35,598,700 | 36,756,300 | **38,381,000** |
| Revenues, Actual | 34,492,907 | 34,672,230 | | |
| Revenues, Budget | | 35,598,700 | 36,756,300 | **38,381,000** |
| Capital, Budget | | 2,225,000 | 2,948,000 | **3,803,000** |

Reserve balances (FY2022 → FY2026): 6,650,000 · 7,417,000 · 7,545,000 · 8,028,000 · **8,476,000**.

Things to check:

- **Current year** on Expenses and Revenues is FY2027, the latest year with a Budget. The comparison is against FY2026 budget: +4.4%.
- **Budget equals revenue** in every budget year. Real-estate tax is generated as the balancing line, the way a town sets its levy.
- **FY2025 Budget and FY2025 Actual** appear as separate columns, never added together. Actual comes in under budget overall, while Snow & Ice and overtime lines run over.
- **Fund filter** on Expenses shows General Fund (010) and Sewer Enterprise Fund (600).
- **Capital** shows FY2027 as current and FY2026 as previous. The by-department chart and the funding-source breakdown both have several categories.
- **Reserves** chart shows five years, and the composition view groups funds by category (General, Capital, Special Purpose, Trust, Enterprise).

## Regenerating

The data is generated deterministically by `scripts/generate-sample-datasets.ts`.
Edit the tables there (`EXPENSE_LINES`, `DEMO_CAPITAL`, `demoReserves`), then run:

```bash
npx tsx scripts/generate-sample-datasets.ts
npx tsx scripts/check-sample-datasets.ts demo-data
```
