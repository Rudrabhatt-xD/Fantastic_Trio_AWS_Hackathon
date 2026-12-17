/**
 * Transfer margin (Thursday, task e3 — brief, page 3):
 *
 *   margin = updated departure − updated arrival − required transfer time
 *
 *   margin < 0   → "failed"   (connection lost under the current estimate)
 *   0–9 minutes  → "tight"
 *   10+ minutes  → "feasible"   (threshold adjustable via EngineConfig.tightBelowMin)
 *
 * Uses full timestamps, so an arrival at 23:50 and a departure at 00:20 the next day
 * gives +30 minutes, not −23 hours.
 */
import { minutesBetween, toIST, toMs } from "./time";
import { DEFAULT_CONFIG, type ConnectionStatus, type EngineConfig, type ISO, type TransferCheck } from "./types";

export function transferMargin(arr: ISO | number, dep: ISO | number, requiredTransferMin: number): number {
  if (!Number.isFinite(requiredTransferMin) || requiredTransferMin < 0)
    throw new Error(`Transfer time must be 0 or more minutes (got ${requiredTransferMin})`);
  const a = typeof arr === "number" ? arr : toMs(arr);
  const d = typeof dep === "number" ? dep : toMs(dep);
  return minutesBetween(a, d) - requiredTransferMin;
}

export function classifyMargin(marginMin: number, cfg: EngineConfig = DEFAULT_CONFIG): ConnectionStatus {
  if (marginMin < 0) return "failed";
  if (marginMin < cfg.tightBelowMin) return "tight";
  return "feasible";
}

/** Earliest moment the passenger can board after arriving: arrival + transfer time. */
export function earliestBoarding(arr: ISO | number, requiredTransferMin: number): ISO {
  const a = typeof arr === "number" ? arr : toMs(arr);
  return toIST(a + requiredTransferMin * 60_000);
}

export interface LegTimes {
  from: string;
  to: string;
  dep: ISO; // latest known departure
  arr: ISO; // latest known arrival
  cancelled?: boolean;
}

/**
 * Check every change of train on a trip, not just the first (brief: "verify every later
 * transfer through to the destination"). Pass the LATEST known times for each leg.
 */
export function checkTransfers(legs: LegTimes[], requiredTransferMin: number, cfg: EngineConfig = DEFAULT_CONFIG): TransferCheck[] {
  const checks: TransferCheck[] = [];
  for (let k = 0; k < legs.length - 1; k++) {
    const inbound = legs[k]!;
    const onward = legs[k + 1]!;
    if (inbound.to !== onward.from)
      throw new Error(`Leg ${k + 1} ends at ${inbound.to} but leg ${k + 2} starts at ${onward.from}`);
    const marginMin = transferMargin(inbound.arr, onward.dep, requiredTransferMin);
    checks.push({
      station: inbound.to,
      arr: inbound.arr,
      dep: onward.dep,
      transferMin: requiredTransferMin,
      marginMin,
      status: onward.cancelled ? "cancelled" : classifyMargin(marginMin, cfg),
    });
  }
  return checks;
}

/** The first transfer that fails or is cancelled, or null if the whole trip still works. */
export function firstBrokenTransfer(checks: TransferCheck[]): TransferCheck | null {
  return checks.find((c) => c.status === "failed" || c.status === "cancelled") ?? null;
}
