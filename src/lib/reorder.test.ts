import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { dayTimes } from "./bookTimes";
import { autoOrder, parsePlan, reorderDay, reorderItem, type DayPlan, type Plan } from "./plan";
import { optimizePlan } from "./route";

const day: DayPlan = {
  date: "2027-05-01",
  morningPark: "EP",
  eveningPark: "EP",
  rest: { mode: "none" },
  items: [
    { rideId: "remy", slot: "early", method: "early" },
    { rideId: "soarin", slot: "am", method: "standby" },
    { rideId: "frozen", slot: "am", method: "standby" },
    { rideId: "park-space-220-lounge", slot: "lunch", method: "meal" },
    { rideId: "test-track", slot: "pm", method: "standby" },
  ],
};
const ids = (d: DayPlan): string[] => d.items.map((i) => i.rideId);

describe("予定を好きな位置へ動かす（並べ替え）", () => {
  it("好きな位置へ動かせ、時間の枠は前の予定に合わせる（朝イチの後なら午前）", () => {
    const d = reorderDay(day, "test-track", 1);
    expect(ids(d)).toEqual(["remy", "test-track", "soarin", "frozen", "park-space-220-lounge"]);
    expect(d.items[1]).toMatchObject({ rideId: "test-track", slot: "am" });
    expect(reorderDay(day, "test-track", 3).items[3]).toMatchObject({ rideId: "test-track", slot: "am" });
    expect(reorderDay(day, "soarin", 3).items[3]).toMatchObject({ rideId: "soarin", slot: "lunch" });
    expect(d.manualOrder).toBe(true);
  });

  it("朝イチの予定を後ろへ動かしたら「ふつうに並ぶ」に。先頭へ動かしたものは次の予定の枠になる", () => {
    const d = reorderDay(day, "remy", 2);
    expect(d.items[2]).toMatchObject({ rideId: "remy", slot: "am", method: "standby" });
    expect(reorderDay(day, "frozen", 0).items[0]).toMatchObject({ rideId: "frozen", slot: "early" });
  });

  it("並べた順に時刻が計算し直される（前に動かしたものは早く、後ろは遅く）", () => {
    const before = dayTimes(day, rideById).hints.get("test-track")!.at;
    const after = dayTimes(reorderDay(day, "test-track", 1), rideById).hints.get("test-track")!.at;
    expect(after).toBeLessThan(before);
  });

  it("並べ替えた日は、自動の「近い順」で崩れない。「自動の並びに戻す」で戻る。保存しても残る", () => {
    const plan: Plan = { updatedBy: null, updatedAt: null, days: [day] };
    const p = reorderItem(plan, day.date, "test-track", 1);
    expect(ids(optimizePlan(p).days[0]!)).toEqual(ids(p.days[0]!));
    expect(parsePlan(JSON.parse(JSON.stringify(p))).days[0]!.manualOrder).toBe(true);
    expect(autoOrder(p, day.date).days[0]!.manualOrder).toBeUndefined();
  });
});
