/**
 * Build a Timetable from the three JSON files in data/ and check it for mistakes
 * early, so a typo in the simulated data fails loudly instead of giving odd routes.
 *
 * In a Lambda, import the JSON directly (esbuild bundles it):
 *   import stations from "../../../data/stations.json";
 *   const tt = buildTimetable(stations, timetable, facilities);
 */
import { toMs } from "./time";
import type { Facility, Itinerary, Service, Station, Timetable } from "./types";

export function buildTimetable(
  stations: { stations: Station[] },
  timetable: { services: Service[] },
  facilities: { facilities: Facility[] },
): Timetable {
  const tt: Timetable = { stations: stations.stations, services: timetable.services, facilities: facilities.facilities };
  const errors = validateTimetable(tt);
  if (errors.length) throw new Error(`Timetable data has problems:\n- ${errors.join("\n- ")}`);
  return tt;
}

export function validateTimetable(tt: Timetable): string[] {
  const errs: string[] = [];
  const codes = new Set(tt.stations.map((s) => s.code));
  const ids = new Set<string>();
  for (const s of tt.services) {
    if (ids.has(s.id)) errs.push(`duplicate service id ${s.id}`);
    ids.add(s.id);
    if (s.stops.length < 2) errs.push(`${s.id} needs at least two stops`);
    let last = -Infinity;
    let lastFare = -Infinity;
    s.stops.forEach((st, i) => {
      if (!codes.has(st.station)) errs.push(`${s.id} stop ${i}: unknown station ${st.station}`);
      if (i > 0 && !st.arr) errs.push(`${s.id} stop ${i}: missing arr`);
      if (i < s.stops.length - 1 && !st.dep) errs.push(`${s.id} stop ${i}: missing dep`);
      for (const t of [st.arr, st.dep]) {
        if (!t) continue;
        try {
          const ms = toMs(t);
          if (ms < last) errs.push(`${s.id} stop ${i}: times go backwards at ${t}`);
          last = ms;
        } catch (e) {
          errs.push(`${s.id} stop ${i}: ${(e as Error).message}`);
        }
      }
      if (st.fare < lastFare) errs.push(`${s.id} stop ${i}: cumulative fare goes down`);
      lastFare = st.fare;
    });
  }
  for (const f of tt.facilities) {
    if (!codes.has(f.station)) errs.push(`facility ${f.id}: unknown station ${f.station}`);
    for (const t of [f.opens, f.closes]) if (t !== null && !/^\d\d:\d\d$/.test(t)) errs.push(`facility ${f.id}: bad time ${t}`);
    if ((f.opens === null) !== (f.closes === null)) errs.push(`facility ${f.id}: give both opens and closes, or neither`);
  }
  return errs;
}

/** Check that an itinerary's legs exist in the timetable with the same scheduled times. */
export function validateItinerary(it: Itinerary, tt: Timetable): string[] {
  const errs: string[] = [];
  if (!it.legs.length) errs.push(`${it.itineraryId}: no legs`);
  it.legs.forEach((l, i) => {
    const s = tt.services.find((x) => x.id === l.serviceId);
    if (!s) return errs.push(`${it.itineraryId} leg ${i + 1}: unknown service ${l.serviceId}`);
    const a = s.stops.findIndex((st) => st.station === l.from);
    const b = s.stops.findIndex((st) => st.station === l.to);
    if (a < 0 || b < 0 || b <= a) return errs.push(`${it.itineraryId} leg ${i + 1}: ${l.serviceId} doesn't run ${l.from}→${l.to}`);
    if (s.stops[a]!.dep && toMs(s.stops[a]!.dep!) !== toMs(l.dep)) errs.push(`${it.itineraryId} leg ${i + 1}: dep ${l.dep} doesn't match timetable ${s.stops[a]!.dep}`);
    if (s.stops[b]!.arr && toMs(s.stops[b]!.arr!) !== toMs(l.arr)) errs.push(`${it.itineraryId} leg ${i + 1}: arr ${l.arr} doesn't match timetable ${s.stops[b]!.arr}`);
    if (i > 0 && it.legs[i - 1]!.to !== l.from) errs.push(`${it.itineraryId} leg ${i + 1}: starts at ${l.from}, previous leg ends at ${it.legs[i - 1]!.to}`);
  });
  toMs(it.prefs.arriveBy);
  return errs;
}
