import { describe, expect, it } from "vitest";
import { addForced, keepForced, parsePlan, type Plan } from "./plan";

const base: Plan = {
  updatedBy: null,
  updatedAt: null,
  days: [
    { date: "2027-05-01", morningPark: "MK", eveningPark: "MK", items: [{ rideId: "tron", slot: "am", method: "single" }] },
    { date: "2027-05-02", morningPark: "EP", eveningPark: "EP", items: [] },
  ],
};

describe("図鑑から作戦に入れる（手で追加）", () => {
  it("選んだ日・時間・乗り方に入れ、手で入れた印を付ける", () => {
    const p = addForced(base, "soarin", { date: "2027-05-02", slot: "pm", method: "standby" });
    expect(p.days[1]!.items).toEqual([{ rideId: "soarin", slot: "pm", method: "standby", forced: true }]);
  });

  it("すでに入っているものは、選んだ所へ移して印を付ける", () => {
    const p = addForced(base, "tron", { date: "2027-05-02", slot: "am", method: "standby" });
    expect(p.days[0]!.items).toHaveLength(0);
    expect(p.days[1]!.items[0]).toMatchObject({ rideId: "tron", forced: true });
  });

  it("組み直しても、手で入れたものは同じ日・時間・乗り方・お土産の時間のまま残る（同じものが別の日にあれば移す）", () => {
    const prev = addForced(base, "soarin", { date: "2027-05-02", slot: "pm", method: "standby" });
    prev.days[1]!.items[0]!.shop = 10;
    const rebuilt: Plan = { ...base, days: [{ ...base.days[0]!, items: [...base.days[0]!.items, { rideId: "soarin", slot: "am", method: "multi" }] }, { ...base.days[1]!, items: [] }] };
    const p = keepForced(prev, rebuilt);
    expect(p.days[0]!.items.map((i) => i.rideId)).toEqual(["tron"]);
    expect(p.days[1]!.items).toEqual([{ rideId: "soarin", slot: "pm", method: "standby", forced: true, shop: 10 }]);
  });

  it("保存して読み直しても、手で入れた印が残る", () => {
    const p = addForced(base, "soarin", { date: "2027-05-02", slot: "pm", method: "standby" });
    expect(parsePlan(JSON.parse(JSON.stringify(p))).days[1]!.items[0]!.forced).toBe(true);
  });
});
