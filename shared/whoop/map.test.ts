import { describe, expect, it } from "vitest";
import { dateAt, matchSpan, nights, offsetMs, qualityOf } from "./map";
import type { WhoopSleep } from "./types";

const sleep = (id: string, start: string, end: string, nap = false): WhoopSleep => ({
  id,
  start,
  end,
  timezone_offset: "-05:00",
  nap,
  score_state: "SCORED",
});

describe("WHOOP mapping", () => {
  it("reads timezone offsets and local dates", () => {
    expect(offsetMs("+01:00")).toBe(3_600_000);
    expect(offsetMs("-05:30")).toBe(-19_800_000);
    // 03:00 UTC is still the previous evening in New York.
    expect(dateAt(Date.parse("2026-11-20T03:00:00Z"), "-05:00")).toBe("2026-11-19");
  });

  it("picks the longest night per morning and skips naps", () => {
    const n = nights([
      sleep("a", "2026-11-19T04:00:00Z", "2026-11-19T11:30:00Z"),
      sleep("b", "2026-11-19T12:00:00Z", "2026-11-19T12:40:00Z"),
      sleep("nap", "2026-11-19T19:00:00Z", "2026-11-19T19:25:00Z", true),
    ]);
    expect([...n.entries()].map(([d, s]) => [d, s.id])).toEqual([["2026-11-19", "a"]]);
  });

  it("bands recovery: below 60 bad, 60–84 ok, 85 and up good", () => {
    const b = { ok: 60, good: 85 };
    expect(qualityOf(59, b)).toBe("bad");
    expect(qualityOf(60, b)).toBe("ok");
    expect(qualityOf(84, b)).toBe("ok");
    expect(qualityOf(85, b)).toBe("good");
  });

  it("matches a span to the session it overlaps at least half of", () => {
    const s = [
      { id: "relax", from: 0, to: 20 },
      { id: "deep", from: 30, to: 90 },
    ];
    expect(matchSpan({ id: "w", from: 2, to: 22 }, s)?.id).toBe("relax");
    expect(matchSpan({ id: "w", from: 15, to: 40 }, s)).toBeNull();
  });
});
