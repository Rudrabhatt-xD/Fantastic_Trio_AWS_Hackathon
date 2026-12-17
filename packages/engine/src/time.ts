/**
 * Time helpers. Everything is compared as epoch milliseconds, so trips that cross
 * midnight just work: 00:10 on the 18th is simply later than 23:50 on the 17th.
 */
import type { ISO } from "./types";

export const MIN = 60_000;
const IST_OFFSET_MIN = 330;

/** Parse a full timestamp. Rejects times without a date or an offset, which break midnight crossings. */
export function toMs(iso: ISO): number {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?([+-]\d\d:\d\d|Z)$/.test(iso))
    throw new Error(`Use a full timestamp with date and offset, e.g. 2026-12-17T21:30:00+05:30 (got "${iso}")`);
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Bad timestamp: ${iso}`);
  return ms;
}

/** Epoch ms → "2026-12-18T04:30:00+05:30" */
export function toIST(ms: number): ISO {
  return new Date(ms + IST_OFFSET_MIN * MIN).toISOString().slice(0, 19) + "+05:30";
}

/** Whole minutes from a to b (b − a), rounded down. */
export function minutesBetween(aMs: number, bMs: number): number {
  return Math.floor((bMs - aMs) / MIN);
}

/** "21:25" in IST, for messages. */
export function hhmm(msOrIso: number | ISO): string {
  return toIST(typeof msOrIso === "number" ? msOrIso : toMs(msOrIso)).slice(11, 16);
}
