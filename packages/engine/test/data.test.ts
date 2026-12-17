import { describe, expect, it } from "vitest";
import { validateItinerary, validateTimetable } from "../src/data";
import { departuresFrom, segmentFare, toTimedEvents } from "../src/events";
import { checkTransfers } from "../src/margin";
import { toMs } from "../src/time";
import { loadItinerary, loadTimetable, read } from "./helpers";

const tt = loadTimetable();

describe("simulated corridor data", () => {
  it("is labelled simulated", () => {
    for (const f of ["stations.json", "timetable.json", "facilities.json"]) expect(read(f).simulated).toBe(true);
  });

  it("passes validation", () => {
    expect(validateTimetable(tt)).toEqual([]);
  });

  it("catches common data mistakes", () => {
    const bad = structuredClone(tt);
    bad.services[0]!.stops[1]!.station = "XYZ";
    bad.services[1]!.stops[1]!.arr = "04:30";
    bad.facilities[0]!.opens = null;
    const errs = validateTimetable(bad).join("\n");
    expect(errs).toMatch(/unknown station XYZ/);
    expect(errs).toMatch(/full timestamp/);
    expect(errs).toMatch(/both opens and closes/);
  });

  it("has the page 2 replacement trains from Agra with the brief's fares", () => {
    const fromAgra = (id: string) => {
      const s = tt.services.find((x) => x.id === id)!;
      return [s.label, s.stops[0]!.dep!.slice(11, 16), s.stops[1]!.arr!.slice(11, 16), segmentFare(tt, id, 0, 1)];
    };
    expect(fromAgra("SIM-1225")).toEqual(["Earlier", "22:10", "05:20", 350]);
    expect(fromAgra("SIM-1233")).toEqual(["Indoor", "22:40", "05:50", 500]);
    expect(fromAgra("SIM-1219")).toEqual(["Express", "22:00", "05:00", 750]);
  });

  it("includes a facility with missing data, so 'unknown' gets exercised", () => {
    expect(tt.facilities.some((f) => f.access === "unknown" && f.opens === null)).toBe(true);
  });
});

describe("timed events", () => {
  const events = toTimedEvents(tt);

  it("has one event per departure and per arrival, in time order", () => {
    const expected = tt.services.reduce((n, s) => n + s.stops.filter((x) => x.arr).length + s.stops.filter((x) => x.dep).length, 0);
    expect(events).toHaveLength(expected);
    for (let i = 1; i < events.length; i++) expect(events[i]!.at).toBeGreaterThanOrEqual(events[i - 1]!.at);
  });

  it("lists Agra departures a passenger can still board after the page 2 delay (ready 21:40)", () => {
    const ids = departuresFrom(events, "AGC", toMs("2026-12-17T21:40:00+05:30")).map((e) => e.serviceId);
    expect(ids).toEqual(["SIM-1241", "SIM-1219", "SIM-1225", "SIM-1233"]); // 21:50, 22:00, 22:10, 22:40
    expect(ids).not.toContain("SIM-1215"); // the original 21:30 is gone
  });
});

describe("sample itineraries", () => {
  it.each(["it-001", "it-002"])("%s matches the timetable", (id) => {
    expect(validateItinerary(loadItinerary(id), tt)).toEqual([]);
  });

  it("it-001 matches the app's mock JSON", () => {
    expect(loadItinerary("it-001")).toEqual(read("../packages/app/src/api/mocks/itinerary.json"));
  });

  it("it-002 (two changes) works on schedule: +45 at Agra, +25 at Jhansi", () => {
    const it2 = loadItinerary("it-002");
    expect(checkTransfers(it2.legs, it2.prefs.transferMin).map((c) => c.marginMin)).toEqual([45, 25]);
  });
});
