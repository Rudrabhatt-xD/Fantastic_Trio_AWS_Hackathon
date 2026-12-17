import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildTimetable } from "../src/data";
import type { Itinerary, Timetable } from "../src/types";

export const DATA = join(__dirname, "../../../data");
export const read = (p: string) => JSON.parse(readFileSync(join(DATA, p), "utf8"));

export function loadTimetable(): Timetable {
  return buildTimetable(read("stations.json"), read("timetable.json"), read("facilities.json"));
}

export function loadItinerary(id: string): Itinerary {
  return read(`itineraries/${id}.json`);
}
