import { locale, t } from "./i18n";

/* Biçimleyiciler dile göre önbelleğe alınır (tr-TR: 1.234,5 · en-US: 1,234.5). */
const cache = new Map<string, { int: Intl.NumberFormat; dec: Intl.NumberFormat }>();
function fmt() {
  const loc = locale();
  let f = cache.get(loc);
  if (!f) {
    f = { int: new Intl.NumberFormat(loc), dec: new Intl.NumberFormat(loc, { maximumFractionDigits: 2 }) };
    cache.set(loc, f);
  }
  return f;
}

export const formatInt = (n: number) => fmt().int.format(n);

export function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") return Number.isInteger(value) ? fmt().int.format(value) : fmt().dec.format(value);
  if (typeof value === "boolean") return value ? t("doğru") : t("yanlış");
  return String(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${fmt().dec.format(bytes / 1024)} KB`;
  return `${fmt().dec.format(bytes / 1024 ** 2)} MB`;
}
