// Small display rules shared by the screens: rupees, days-left chips, dates, category names.
import { has, t, type Lang } from "./i18n";

/** A whole number with Indian grouping: 126765 -> "1,26,765". The API sends rupee figures already rounded as the page words them. */
export const indian = (value: number): string => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(value));
export const rupees = (value: number): string => "₹" + indian(value);

export type Tone = "gone" | "soon" | "quiet";
export interface Chip { key: "chip_no_date" | "chip_expired" | "chip_today" | "chip_one_day" | "chip_days"; tone: Tone; days?: number }

/** The days-left word and how loud it is (DESIGN.md §5): a red tag to 1 day left, bold for 2 to 3, quiet after. */
export function chipFor(daysLeft: number | null): Chip {
  if (daysLeft === null) return { key: "chip_no_date", tone: "quiet" };
  const days = Math.floor(daysLeft);
  const tone: Tone = days <= 1 ? "gone" : days <= 3 ? "soon" : "quiet";
  const key = days < 0 ? "chip_expired" : days === 0 ? "chip_today" : days === 1 ? "chip_one_day" : "chip_days";
  return { key, tone, days };
}
export const chipText = (chip: Chip): string => t(chip.key, { days: chip.days ?? 0 });

/** The phone's own calendar day as YYYY-MM-DD (not the UTC one: India is ahead of it). */
export function isoDate(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

const LOCALES: Record<Lang, string> = { en: "en-GB", hi: "hi-IN", ta: "ta-IN" };

/** "2026-12-15" as day and month in the language: "15 Dec". */
export function shortDate(iso: string, lang: Lang): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "short" }).format(new Date(year, month - 1, day));
}

/** Today as the top of the phone's screen says it: "Wed 23 Dec". */
export const todayText = (lang: Lang): string =>
  new Intl.DateTimeFormat(LOCALES[lang], { weekday: "short", day: "numeric", month: "short" }).format(new Date());

/** A category as the person reads it: translated when there is a string, else as typed ("Other" when blank). */
export function categoryLabel(category: string | null | undefined): string {
  const raw = category?.trim() || "Other";
  const key = `cat_${raw.toLowerCase()}`;
  return has(key) ? t(key) : raw;
}

/** A unit as the person reads it: "loaf" in their language; kg, g, L, ml and one typed by hand stay as they are. */
export function unitLabel(unit: string | null | undefined): string {
  const key = `unit_${unit}`;
  return has(key) ? t(key) : unit ?? "";
}
