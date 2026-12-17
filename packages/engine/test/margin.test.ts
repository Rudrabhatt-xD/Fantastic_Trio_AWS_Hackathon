import { describe, expect, it } from "vitest";
import { checkTransfers, classifyMargin, earliestBoarding, firstBrokenTransfer, transferMargin } from "../src/margin";
import { hhmm, toIST, toMs } from "../src/time";

const T = (hm: string, day = 17) => `2026-12-${day}T${hm}:00+05:30`;

describe("transferMargin — page 2 Agra case", () => {
  it("scheduled: 20:50 arrival, 21:30 departure, 15 min change → +25", () => {
    expect(transferMargin(T("20:50"), T("21:30"), 15)).toBe(25);
  });
  it("fog delay: arrival 21:25 → −10 (acceptance test: delay)", () => {
    expect(transferMargin(T("21:25"), T("21:30"), 15)).toBe(-10);
    expect(earliestBoarding(T("21:25"), 15)).toBe(T("21:40"));
  });
  it("recovery: onward train moved to 22:00 → +20 (acceptance test: recovery)", () => {
    expect(transferMargin(T("21:25"), T("22:00"), 15)).toBe(20);
  });
  it("adds extra transfer time for luggage or limited mobility", () => {
    expect(transferMargin(T("20:50"), T("21:30"), 15 + 10)).toBe(15);
  });
});

describe("classifyMargin", () => {
  it.each([
    [-10, "failed"],
    [-1, "failed"],
    [0, "tight"],
    [9, "tight"],
    [10, "feasible"],
    [25, "feasible"],
  ])("%i min → %s", (m, s) => expect(classifyMargin(m)).toBe(s));

  it("threshold is adjustable for the demo", () => {
    expect(classifyMargin(12, { tightBelowMin: 15 })).toBe("tight");
  });
});

describe("midnight crossing (acceptance test)", () => {
  it("23:50 arrival → 00:20 next-day departure is +15, not −23 h", () => {
    expect(transferMargin(T("23:50"), T("00:20", 18), 15)).toBe(15);
  });
  it("00:40 arrival → 00:50 departure, same next day, is −5", () => {
    expect(transferMargin(T("00:40", 18), T("00:50", 18), 15)).toBe(-5);
  });
  it("rejects bare clock times, which would break midnight", () => {
    expect(() => transferMargin("21:25", "21:30", 15)).toThrow(/full timestamp/);
  });
  it("formats back to IST", () => {
    expect(toIST(toMs(T("04:30", 18)))).toBe(T("04:30", 18));
    expect(hhmm(T("00:05", 18))).toBe("00:05");
  });
});

describe("checkTransfers — every change, not just the first", () => {
  const legs = [
    { from: "NDLS", to: "AGC", dep: T("18:10"), arr: T("20:50") },
    { from: "AGC", to: "JHS", dep: T("21:50"), arr: T("00:40", 18) }, // second delay farther down the line
    { from: "JHS", to: "BPL", dep: T("00:50", 18), arr: T("06:10", 18) },
  ];

  it("Agra works, Jhansi fails → first broken transfer is Jhansi", () => {
    const checks = checkTransfers(legs, 15);
    expect(checks.map((c) => [c.station, c.marginMin, c.status])).toEqual([
      ["AGC", 45, "feasible"],
      ["JHS", -5, "failed"],
    ]);
    expect(firstBrokenTransfer(checks)?.station).toBe("JHS");
  });

  it("a cancelled onward train is reported as cancelled even with time to spare", () => {
    const checks = checkTransfers([legs[0]!, { ...legs[1]!, cancelled: true }], 15);
    expect(checks[0]!.status).toBe("cancelled");
  });

  it("refuses legs that don't join up", () => {
    expect(() => checkTransfers([legs[0]!, legs[2]!], 15)).toThrow(/ends at AGC/);
  });
});
