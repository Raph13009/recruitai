// Until when a link works. Dates are Paris days: a link always works until the end of its last day.
import { DEFAULT_LINK_DAYS } from "@/lib/ats/stages";
import { isIsoDate } from "@/lib/job";

export const MAX_LINK_DAYS = 90;

const PARIS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit",
});
const parisDay = (time: number) => PARIS.format(new Date(time));

/** 23:59:59 in Paris on this day (YYYY-MM-DD), whatever the season. */
export function endOfParisDay(day: string): string {
  const midnight = Date.parse(`${day}T23:59:59.000Z`);
  // Paris is one or two hours ahead of UTC.
  const inWinter = midnight - 3_600_000;
  return new Date(parisDay(inWinter) === day ? inWinter : inWinter - 3_600_000).toISOString();
}

function dayAfter(days: number, now: number): string {
  const date = new Date(`${parisDay(now)}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const expiryIn = (days: number = DEFAULT_LINK_DAYS, now = Date.now()): string => endOfParisDay(dayAfter(days, now));

/** A day chosen by the recruiter, from today to 90 days ahead. */
export const isAllowedExpiry = (day: string, now = Date.now()): boolean =>
  isIsoDate(day) && day >= dayAfter(0, now) && day <= dayAfter(MAX_LINK_DAYS, now);

/** « jeudi 31 décembre 2026 » */
export const formatLastDay = (expiresAt: string): string =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "full", timeZone: "Europe/Paris" }).format(new Date(expiresAt));
