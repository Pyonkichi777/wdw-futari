import { describe, expect, it } from "vitest";
import type { Ride } from "../types";
import { applyLlFeed, parseLlFeed } from "./llLive";

const ride = (id: string, park: Ride["park"], lightningLane: Ride["lightningLane"], tier?: 1 | 2): Ride =>
  ({ id, park, kind: "ride", lightningLane, ...(tier ? { multiPassTier: tier } : {}), nameJa: id, nameEn: id }) as unknown as Ride;

describe("公式の時短パスの対象（ll.json）を当てる", () => {
  const feed = parseLlFeed({
    fetchedAt: "2026-12-29",
    source: { url: "https://disneyworld.disney.go.com/lightning-lane-passes/" },
    official: { tron: { ll: "single" }, "big-thunder": { ll: "multi", tier: 1 }, "space-mountain": { ll: "multi" }, everest: { ll: "multi", tier: 1 }, junk: { ll: "zzz" } },
    parks: { MK: {}, AK: {} },
    closed: ["Pirates of the Caribbean"],
    notes: [{ park: "MK", name: "Pirates of the Caribbean", note: "closed for refurbishment beginning January 11, 2027" }],
  })!;

  it("読み取り: 壊れた値は捨てる", () => {
    expect(Object.keys(feed.official).sort()).toEqual(["big-thunder", "everest", "space-mountain", "tron"]);
    expect(feed.parks).toEqual(["MK", "AK"]);
    expect(feed.notes).toHaveLength(1);
    expect(parseLlFeed({ official: {} })).toBeNull();
  });

  it("区分を公式に合わせる: 人気グループ→そのほか、一覧にないもの→なし。読み取れなかったパーク・アニマルキングダムのグループは触らない", () => {
    const rides = [ride("tron", "MK", "single"), ride("space-mountain", "MK", "multi", 1), ride("pirates", "MK", "multi", 2), ride("big-thunder", "MK", "multi", 1), ride("everest", "AK", "multi"), ride("soarin", "EP", "multi", 2)];
    const changes = applyLlFeed(feed, rides);
    expect(changes.map((c) => c.ride.id).sort()).toEqual(["pirates", "space-mountain"]);
    expect(rides[1]).toMatchObject({ lightningLane: "multi", multiPassTier: 2 });
    expect(rides[2]!.lightningLane).toBe("none");
    expect(rides[2]!.multiPassTier).toBeUndefined();
    expect(rides[4]!.multiPassTier).toBeUndefined();
    expect(rides[5]).toMatchObject({ lightningLane: "multi", multiPassTier: 2 });
    // もう一度当てても変わらない
    expect(applyLlFeed(feed, rides)).toEqual([]);
  });
});
