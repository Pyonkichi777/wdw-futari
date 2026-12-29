import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import type { ConsensusItem } from "../types";
import type { Plan } from "./plan";
import { applyStrategies, strategy } from "./strategies";

const consensus: ConsensusItem[] = [
  { rideId: "seven-dwarfs", rank: "S" },
  { rideId: "tron", rank: "A" },
  { rideId: "space-mountain", rank: "A" },
  { rideId: "big-thunder", rank: "A" },
  { rideId: "peter-pan", rank: "B" },
  { rideId: "haunted-mansion", rank: "B" },
  { rideId: "jungle-cruise", rank: "A" },
];
// 手で並べた MK の日（ジャングルクルーズはまだ入っていない）
const plan: Plan = {
  updatedBy: null,
  updatedAt: null,
  days: [
    {
      date: "2027-05-02",
      morningPark: "MK",
      eveningPark: "MK",
      rest: { mode: "none" },
      manualOrder: true,
      items: [
        { rideId: "seven-dwarfs", slot: "early", method: "early" },
        { rideId: "haunted-mansion", slot: "am", method: "standby" },
        { rideId: "space-mountain", slot: "am", method: "standby", when: "open" },
        { rideId: "tron", slot: "pm", method: "single" },
        { rideId: "big-thunder", slot: "pm", method: "standby" },
        { rideId: "peter-pan", slot: "pm", method: "standby" },
      ],
    },
  ],
};
const ids = (p: Plan): string[] => p.days[0]!.items.map((i) => i.rideId);

describe("回り方の案と見積もり", () => {
  it("いまの案: 今の作戦のまま（Single Pass のトロンだけ。2人分＋税）", () => {
    const s = strategy("now", plan, consensus, rideById);
    expect(s.cost).toBe(50);
    expect(s.costTax).toBe(53);
    expect(s.count).toBe(6);
  });

  it("たっぷり: Multi Pass・Single Pass をすべて買い、朝イチを別の人気の乗り物にして、残りを足す。並び順は崩さない", () => {
    const s = strategy("full", plan, consensus, rideById);
    const d = s.days[0]!;
    expect(d.multi).toBe(true);
    expect(d.singles.sort()).toEqual(["seven-dwarfs", "tron"]);
    expect(d.day.items.find((i) => i.method === "early")?.rideId).not.toBe("seven-dwarfs");
    expect(d.added).toContain("jungle-cruise");
    expect(s.wait).toBeLessThan(strategy("now", plan, consensus, rideById).wait);
    expect(s.cost).toBeGreaterThan(50);
  });

  it("ゆったり: パスを買わず、Bを外す（Sは残す）", () => {
    const s = strategy("easy", plan, consensus, rideById);
    const d = s.days[0]!;
    expect(s.cost).toBe(0);
    expect(d.removed.sort()).toEqual(["haunted-mansion", "peter-pan"]);
    expect(d.day.items.some((i) => i.rideId === "seven-dwarfs")).toBe(true);
    expect(s.missingS).toEqual([]);
  });

  it("この案にする: 並び順のまま当て、外したものは「外したもの」に、買わない Single Pass は skipSingle に", () => {
    const easy = strategy("easy", plan, consensus, rideById);
    const p = applyStrategies(plan, { [plan.days[0]!.date]: easy.days[0]! }, "toshi");
    expect(ids(p)).toEqual(["seven-dwarfs", "space-mountain", "tron", "big-thunder"]);
    expect(p.days[0]!.manualOrder).toBe(true);
    expect((p.excluded ?? []).map((e) => e.rideId).sort()).toEqual(["haunted-mansion", "peter-pan"]);
    expect(p.skipSingle).toEqual(["tron"]);
    const full = strategy("full", plan, consensus, rideById);
    const q = applyStrategies(plan, { [plan.days[0]!.date]: full.days[0]! }, "toshi");
    expect(q.days[0]!.multiPass).toBe(true);
    expect(q.skipSingle).toBeUndefined();
  });
});
