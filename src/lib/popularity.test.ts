import { describe, expect, it } from "vitest";
import { RIDES } from "../data/rides";
import { popularRanking, rideRanks } from "./popularity";

describe("パークごとの人気ランキング", () => {
  it("Single Pass専用 → 人気グループ → Multi Pass → なし の順。同じ区分は口コミの件数の多い順", () => {
    const ak = popularRanking(RIDES, "AK");
    expect(ak[0]?.ride.id).toBe("flight-of-passage");
    expect(ak[0]?.review).toContain("1,973件");
    const mk = popularRanking(RIDES, "MK");
    expect(mk.slice(0, 2).map((e) => e.ride.id).sort()).toEqual(["seven-dwarfs", "tron"]);
    expect(popularRanking(RIDES, "HS")[0]?.ride.id).toBe("rise-of-the-resistance");
    expect(popularRanking(RIDES, "EP")[0]?.ride.id).toBe("guardians");
  });
  it("乗り物だけ・最大10件・順位は1から", () => {
    for (const p of ["MK", "EP", "HS", "AK"] as const) {
      const list = popularRanking(RIDES, p);
      expect(list.length).toBeLessThanOrEqual(10);
      expect(list.every((e) => e.ride.kind === "ride" && e.ride.park === p)).toBe(true);
      expect(list.map((e) => e.rank)).toEqual(list.map((_, i) => i + 1));
    }
  });
});

describe("乗り物ごとのランキング情報", () => {
  it("パークの人気の順位・TOP10・口コミ", () => {
    const fop = RIDES.find((r) => r.id === "flight-of-passage")!;
    const r = rideRanks(fop, RIDES);
    expect(r.park).toMatchObject({ rank: 1 });
    expect(r.park!.total).toBeGreaterThan(3);
    expect(r.top10).toBe(1);
    expect(r.review).toContain("★4.8");
    const show = RIDES.find((x) => x.kind === "night")!;
    expect(rideRanks(show, RIDES).park).toBeNull();
  });
});

describe("時短パスの区分の表示（ティア）", () => {
  it("Single Pass専用・Multi Pass ティア1／ティア2・アニマルキングダムはティアなし", async () => {
    const { llLabel, llMark } = await import("./lightningLane");
    const r = (id: string) => RIDES.find((x) => x.id === id)!;
    expect(llLabel(r("tron"))).toBe("Single Pass専用");
    expect(llMark(r("tron"))).toBe("SP");
    expect(llLabel(r("slinky-dog"))).toBe("Multi Pass ティア1");
    expect(llMark(r("slinky-dog"))).toBe("MP T1");
    expect(llLabel(r("tower-of-terror"))).toBe("Multi Pass ティア2");
    expect(llLabel(r("kilimanjaro"))).toBe("Multi Pass（ティアなし）");
    expect(llMark(r("kilimanjaro"))).toBe("MP");
  });
});
