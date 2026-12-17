/**
 * npm run demo -w @fogrescue/engine
 * Prints the page 2 Agra connection: on schedule, after the fog delay, and after recovery.
 */
import itinerary from "../../../data/itineraries/it-001.json";
import { checkTransfers, earliestBoarding, type LegTimes } from "./margin";
import { hhmm } from "./time";

const transfer = itinerary.prefs.transferMin + itinerary.prefs.extraTransferMin;
const inbound: LegTimes = itinerary.legs[0]!;
const onward: LegTimes = itinerary.legs[1]!;

const cases: [string, LegTimes[]][] = [
  ["On schedule", [inbound, onward]],
  ["Fog delay: arrive 21:25", [{ ...inbound, arr: "2026-12-17T21:25:00+05:30" }, onward]],
  ["Recovery: onward leaves 22:00", [{ ...inbound, arr: "2026-12-17T21:25:00+05:30" }, { ...onward, dep: "2026-12-17T22:00:00+05:30" }]],
];

console.log(`SIMULATED · ${itinerary.itineraryId} · ${transfer}-minute platform change at Agra\n`);
for (const [title, legs] of cases) {
  const c = checkTransfers(legs, transfer)[0]!;
  const sign = c.marginMin >= 0 ? "+" : "";
  console.log(
    `${title.padEnd(32)} arr ${hhmm(c.arr)}  board from ${hhmm(earliestBoarding(c.arr, transfer))}  dep ${hhmm(c.dep)}  margin ${sign}${c.marginMin} min  → ${c.status}`,
  );
}
