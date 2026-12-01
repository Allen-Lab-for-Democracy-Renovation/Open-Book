# Budget Data Format Guide

OpenBook accepts budget data in CSV (.csv) or Excel (.xlsx) format. This guide describes the expected column structure for each data category.

## General Rules

- One file per data category (expenses, revenues, capital, reserves)
- Files must have a header row with column names
- Maximum file size: 10MB
- Each column must have a unique name
- Empty rows are automatically skipped
- Title rows above the header (such as a merged "Town of X - FY2026 Budget" line) are skipped, as are rows labeled "Total" or "Subtotal"
- CSV files can be separated by commas or semicolons
- Excel files: only the first sheet is read. If your workbook has one sheet per year, upload each sheet as its own file or combine them into one sheet

## Column Mapping

OpenBook auto-detects columns using pattern matching. You can always override the auto-detected mapping during upload. The following column names are recognized:

### Expenses

| Target Field     | Common Column Names                                           |
|------------------|---------------------------------------------------------------|
| Department       | `Department`, `Dept`, `Dept Name`, `Department Name`          |
| Line Item        | `Line Item`, `Description`, `Account Description`, `Detail`   |
| Object Code      | `Object Code`, `Account`, `Account Code`, `Obj Code`          |
| Function Area    | `Function`, `Function Area`, `Program`, `Program Area`        |
| Fund Code        | `Fund`, `Fund Code`, `Fund #`, `Fund Number`                  |
| Fund Name        | `Fund Name`, `Fund Description`                               |

Function Area is recommended but optional: without it, the expense charts group everything as "Other". Files that only have account numbers (fund-department-object) can still be uploaded.

### Revenues

| Target Field | Common Column Names                                              |
|--------------|------------------------------------------------------------------|
| Category     | `Category`, `Revenue Category`, `Type`, `Source`                 |
| Subcategory  | `Subcategory`, `Sub-Category`, `Detail`, `Revenue Source`        |
| Line Item    | `Line Item`, `Description`, `Account Description`                |

### Capital Projects

| Target Field   | Common Column Names                                            |
|----------------|----------------------------------------------------------------|
| Department     | `Department`, `Dept`                                           |
| Purpose        | `Purpose`, `Project`, `Project Name`, `Description`            |
| Funding Source  | `Funding Source`, `Source`, `Fund Source`                      |

### Reserves

| Target Field | Common Column Names                                      |
|--------------|----------------------------------------------------------|
| Fund Name    | `Fund Name`, `Fund Description`                           |
| Category     | `Category`, `Type`                                        |
| Balance      | `FY2026 Balance`, `2026 Ending Balance`, `FY26 Balance`    |

### Amount Columns

OpenBook supports two data layouts:

#### Wide Format (recommended for UMAS exports)

Each fiscal year + type gets its own column:

```csv
Department,Line Item,FY2025 Actual,FY2026 Budget
Police,Salaries,1200000,1250000
Police,Overtime,150000,160000
```

Recognized patterns include `FY2026 Budget`, `FY25 Actual`, `2026 Appropriation`, `FY2026 Balance`, `2026 Ending Balance`, and the type written first, as in `Budget FY2027`.

Each amount column has a type: Budget (also read from Appropriation and Adopted), Actual, or Balance. Columns for proposed amounts, such as `FY2028 Request`, `FY2027 Recommended` or `FY2027 Estimate`, are recognized but set to "Skip this column", since OpenBook doesn't import proposed figures yet. In the long layout, rows whose Type is Request, Recommended, Estimate or Proposed are left out, and the upload preview says how many. A column named only by its year, such as `FY2029`, has no type until you choose one on the mapping screen. If the file has a single `Amount` column and no year anywhere in its columns, the year is taken from the file name (for example `capital-FY2026.csv`); if the name has no year either, the mapping screen asks for one.

Two amount columns can't share the same year and type (for example `2026 BUDGET` and `FY2026 Appropriation`), since their amounts would be added together. Skip one of them, or change its year or type.

Budget and Actual values remain separate throughout the public explorers. A
column such as `FY2025 Budget` is shown independently from `FY2025 Actual`, so
planned and recorded amounts are never added together. Reserve uploads should
use the Balance type.

#### Long Format

A single fiscal year column and a single amount column:

```csv
Department,Line Item,Fiscal Year,Amount,Type
Police,Salaries,2026,1250000,Budget
Police,Salaries,2025,1200000,Actual
```

The `Type` column is optional; without it, amounts are treated as Budget. For reserves, the amount column can be called `Balance` (or `Ending Balance`), and its amounts are saved as balances:

```csv
Fiscal Year,Fund Name,Category,Balance
FY2026,General Stabilization,General,2610000
FY2026,Free Cash,General,2070000
```

## Sample CSV: Expenses

```csv
Dept,Function,Description,Object Code,FY2024 Actual,FY2025 Budget,FY2026 Budget
Selectmen,General Government,Town Administrator Salary,5110,165000,170000,175000
Selectmen,General Government,Office Supplies,5400,3200,3500,3500
Police,Public Safety,Chief Salary,5110,145000,150000,155000
Police,Public Safety,Patrol Officer Salaries,5110,680000,710000,740000
```

## Sample CSV: Revenues

```csv
Category,Source,Description,FY2025 Actual,FY2026 Budget
Tax Levy,Property Tax,Real Estate Tax,28500000,29200000
Tax Levy,Property Tax,Personal Property Tax,450000,460000
State Aid,Chapter 70,School Aid,5200000,5350000
Local Receipts,Motor Vehicle,Motor Vehicle Excise,1800000,1850000
```

## Sample CSV: Capital

```csv
Department,Purpose,FY2026 Budget,Funding Source
DPW,Road Resurfacing Program,500000,Free Cash
Fire,Engine Replacement,350000,Borrowing
Schools,HVAC Replacement - Elementary,200000,Capital Stabilization
```

## Sample CSV: Reserves

```csv
Fund Name,Category,FY2025 Balance,FY2026 Balance
General Stabilization,General,2400000,2550000
Capital Stabilization,Capital,1100000,950000
Free Cash,General,1800000,2050000
```

## Common Issues

**"File has only 1 column"**: OpenBook found only one column. Check that the file uses commas or semicolons between values (tabs and other separators aren't supported), and that the header row has a name for every column.

**"Duplicate column names"**: Each column must have a unique header. Rename duplicates before uploading.

**No fiscal year detected**: Make sure amount columns include the year in the header (e.g., "FY2026 Budget") or include a separate "Fiscal Year" column.

**Dollar signs and commas in amounts**: These are handled automatically. `$1,250,000`, `1,234.56` and `15 000` are read as written. Negatives can be written `-5000`, `(5,000)`, `$(7,500)` or `300-`, and Excel's Accounting format keeps its sign. `1.2M` and `500K` are read as 1,200,000 and 500,000. European-style numbers such as `1.250.000,50` are also read correctly, and `1,234` is always read as one thousand two hundred thirty-four. Blank cells, `0` and `-` count as zero and are left out.

**Amounts that aren't numbers**: Values like `N/A` or `TBD` in an amount column are left out, and the upload preview lists them so you can fix them before saving.

## UMAS Compatibility

OpenBook is designed to work with data exported from the Massachusetts Uniform Municipal Accounting System (UMAS). If your town uses UMAS:

1. Export your budget data to Excel or CSV
2. Upload the file to OpenBook
3. The column auto-detection should recognize most UMAS column names
4. Verify the mappings and adjust any that weren't auto-detected
