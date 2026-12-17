/**
 * FogRescue engine — data model (Thursday, task e1).
 *
 * Two groups of types:
 *  1. Contract types that mirror docs/contracts.md (Itinerary, UpdateEvent). When the
 *     team locks the contracts, move these into packages/shared/src/types.ts.
 *  2. Engine data: stations, services with stops, facilities, and the timed-event view
 *     the journey search will use on Friday.
 *
 * Every timestamp is a full ISO string with the IST offset, e.g. "2026-12-17T21:25:00+05:30",
 * so trips that cross midnight compare correctly. Durations are whole minutes; money is whole INR.
 */

export type ISO = string;

/* ───────────── Contract: POST /itineraries ───────────── */

export interface Leg {
  serviceId: string;
  from: string; // station code
  to: string;
  dep: ISO; // scheduled, as ticketed
  arr: ISO;
}

export type WaitingPreference = "least_outdoor" | "earliest" | "cheapest";

export interface Prefs {
  transferMin: number; // platform-change time the passenger needs
  extraTransferMin: number; // added for luggage or limited mobility
  maxExtraFare: number; // INR
  arriveBy: ISO;
  waiting: WaitingPreference;
}

export interface Itinerary {
  itineraryId: string;
  legs: Leg[];
  prefs: Prefs;
  companionToken: string | null;
}

/* ───────────── Contract: POST /updates ───────────── */

export interface UpdateEvent {
  eventId: string;
  type: "delay" | "cancel" | "facility";
  serviceId: string | null;
  station: string | null;
  newArr: ISO | null;
  newDep: ISO | null;
  facilityId: string | null;
  indoorOpen: boolean | null; // true → confirmed open, false → closed, null → unknown
  reportedAt: ISO;
  source: string;
}

/* ───────────── Transfer checks (contract "connection") ───────────── */

export type ConnectionStatus = "feasible" | "tight" | "failed" | "cancelled";

export interface TransferCheck {
  station: string;
  arr: ISO; // latest arrival of the incoming train
  dep: ISO; // latest departure of the onward train
  transferMin: number; // transferMin + extraTransferMin
  marginMin: number;
  status: ConnectionStatus;
}

/* ───────────── Engine data (data/*.json) ───────────── */

export interface Station {
  code: string;
  name: string;
}

export interface Stop {
  station: string;
  arr?: ISO; // missing at the first stop
  dep?: ISO; // missing at the last stop
  platform?: string;
  fare: number; // cumulative INR from the service's first stop
}

export interface Service {
  id: string;
  name: string;
  label: string; // short name for the passenger screen, e.g. "Indoor"
  stops: Stop[];
}

export type Access = "confirmed" | "closed" | "unknown";

export interface Facility {
  id: string;
  station: string;
  platform: string;
  name: string;
  opens: string | null; // "HH:MM" IST, daily; null = data missing → treat as unknown
  closes: string | null;
  access: Access;
  platformBufferMin: number; // last minutes before departure spent back on the open platform
}

export interface Timetable {
  stations: Station[];
  services: Service[];
  facilities: Facility[];
}

/**
 * One departure or arrival (brief, page 4: "Represent each departure and arrival as a timed event").
 * Friday's search connects an arrival event to a later departure event at the same station
 * only when the transfer allowance is satisfied.
 */
export interface TimedEvent {
  kind: "dep" | "arr";
  serviceId: string;
  station: string;
  stopIndex: number;
  at: number; // epoch ms
  iso: ISO;
  platform: string | null;
}

export interface EngineConfig {
  tightBelowMin: number; // margins 0..tightBelowMin-1 are "tight" (adjustable demo threshold)
}

export const DEFAULT_CONFIG: EngineConfig = { tightBelowMin: 10 };
