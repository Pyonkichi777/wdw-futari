import { describe, expect, it } from "vitest";
import type { Ride } from "../types";
import { applyEeFeed, parseEeFeed } from "./eeLive";

const ride = (id: string, park: Ride["park"], earlyEntry: boolean, kind: Ride["kind"] = "ride"): Ride => ({ id, park, kind, earlyEntry, nameJa: id, nameEn: id }) as unknown as Ride;

describe("公式の開園前入園の対象（ee.json）を当てる", () => {
  const feed = parseEeFeed({ fetchedAt: "2026-12-29", official: { "seven-dwarfs": true, "space-mountain": true, junk: "x" }, parks: { MK: [], EP: [] } })!;
  it("読み取り", () => {
    expect([...feed.official].sort()).toEqual(["seven-dwarfs", "space-mountain"]);
    expect(feed.parks).toEqual(["MK", "EP"]);
    expect(parseEeFeed({ official: {} })).toBeNull();
  });
  it("対象・対象外を公式に合わせる（読み取れたパークだけ。食事は触らない）", () => {
    const rides = [ride("seven-dwarfs", "MK", true), ride("space-mountain", "MK", false), ride("haunted-mansion", "MK", true), ride("dine-x", "MK", true, "dining"), ride("flight-of-passage", "AK", true)];
    const ch = applyEeFeed(feed, rides);
    expect(ch.map((c) => `${c.ride.id}:${c.to}`).sort()).toEqual(["haunted-mansion:false", "space-mountain:true"]);
    expect(rides[3]!.earlyEntry).toBe(true);
    expect(rides[4]!.earlyEntry).toBe(true);
    expect(applyEeFeed(feed, rides)).toEqual([]);
  });
});
