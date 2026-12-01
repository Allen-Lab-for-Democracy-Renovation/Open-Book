export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function abbreviateCurrency(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(0)}K`;
  return `$${value}`;
}

export function calculateChange(
  previous: number,
  current: number
): { absolute: number; percent: number } {
  const absolute = current - previous;
  const percent = previous !== 0 ? (absolute / previous) * 100 : 0;
  return { absolute, percent };
}

export function formatPercent(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

const SCALE: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9 };

/**
 * Read a dollar amount as typed in a budget file, or null when the text isn't
 * an amount (e.g. "N/A"). Blank and "-" mean zero. Negatives may be written
 * "-5000", "(5,000)", "$(5,000)" or "5000-"; "1.2M" and "500K" are scaled.
 */
export function readAmount(value: string | null | undefined): number | null {
  let text = (value ?? "").toString().replace(/[\s$]/g, "");
  if (!text || /^[-–—]$/.test(text)) return 0;

  let negative = false;
  const signs: [RegExp, string][] = [[/^\((.*)\)$/, "$1"], [/^-(.*)$/, "$1"], [/^(.*)-$/, "$1"]];
  for (const [pattern, rest] of signs) {
    if (pattern.test(text)) {
      negative = true;
      text = text.replace(pattern, rest).replace(/^\$/, "");
      break;
    }
  }

  const scale = SCALE[text.slice(-1).toLowerCase()] ?? 1;
  if (scale !== 1) text = text.slice(0, -1);

  const number = normalizeSeparators(text);
  if (!/^(\d+\.?\d*|\.\d+)$/.test(number)) return null;
  const amount = Math.round(Number(number) * scale * 100) / 100;
  return negative ? -amount : amount;
}

/** Like readAmount, but anything unreadable counts as 0. */
export function parseAmount(value: string): number {
  return readAmount(value) ?? 0;
}

/**
 * Rewrite a number so "." is the decimal point and nothing else separates
 * digits. US style ("1,250,000.50") is the default; European style
 * ("1.250.000,50", "42,50") is recognized when the comma is clearly the
 * decimal mark. "1,234" stays one thousand two hundred thirty-four.
 */
function normalizeSeparators(text: string): string {
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma === -1) {
    // "1.250.000": several dots can only be thousands separators
    return (text.match(/\./g)?.length ?? 0) > 1 ? text.replace(/\./g, "") : text;
  }
  if (lastDot > lastComma) return text.replace(/,/g, ""); // 1,250.50
  if (lastDot !== -1) return text.replace(/\./g, "").replace(",", "."); // 1.250,50
  // Commas only: grouped by thousands is US ("1,250,000"); otherwise the
  // comma is a decimal mark ("42,50").
  return /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
}

export function titleCase(str: string): string {
  return str
    .toLowerCase()
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
