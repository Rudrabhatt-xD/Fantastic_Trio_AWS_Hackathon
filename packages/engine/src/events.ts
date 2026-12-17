/**
 * Timed-event view of the timetable (Thursday, task e1).
 *
 * Each departure and each arrival becomes one TimedEvent, sorted by time. Friday's
 * time-expanded search walks this list: from an arrival event at a station, it may
 * connect to any departure event at the same station that is at least the transfer
 * allowance later.
 */
import { toMs } from "./time";
import type { Timetable, TimedEvent } from "./types";

export function toTimedEvents(tt: Timetable): TimedEvent[] {
  const out: TimedEvent[] = [];
  for (const s of tt.services) {
    s.stops.forEach((st, i) => {
      if (st.arr) out.push({ kind: "arr", serviceId: s.id, station: st.station, stopIndex: i, at: toMs(st.arr), iso: st.arr, platform: st.platform ?? null });
      if (st.dep) out.push({ kind: "dep", serviceId: s.id, station: st.station, stopIndex: i, at: toMs(st.dep), iso: st.dep, platform: st.platform ?? null });
    });
  }
  // by time; at the same minute, arrivals first (an arrival can't feed a departure at the same instant anyway)
  return out.sort((a, b) => a.at - b.at || (a.kind === b.kind ? 0 : a.kind === "arr" ? -1 : 1));
}

/** Departures from `station` at or after `fromMs` — the boarding choices for a passenger ready at fromMs. */
export function departuresFrom(events: TimedEvent[], station: string, fromMs: number): TimedEvent[] {
  return events.filter((e) => e.kind === "dep" && e.station === station && e.at >= fromMs);
}

/** Fare in INR to ride a service from stop i to stop j (stops carry cumulative fares). */
export function segmentFare(tt: Timetable, serviceId: string, fromIndex: number, toIndex: number): number {
  const s = tt.services.find((x) => x.id === serviceId);
  if (!s) throw new Error(`Unknown service ${serviceId}`);
  const a = s.stops[fromIndex];
  const b = s.stops[toIndex];
  if (!a || !b || toIndex <= fromIndex) throw new Error(`Bad segment ${serviceId} ${fromIndex}→${toIndex}`);
  return b.fare - a.fare;
}
