import { describe, expect, it } from "vitest";
import { RIDES } from "../data/rides";
import { popularRanking } from "./popularity";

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
