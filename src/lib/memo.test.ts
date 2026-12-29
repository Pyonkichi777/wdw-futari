import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { restoreDay, type DaySave } from "./daySaves";
import { keepMemos, moveItem, parsePlan, removeItem, reorderDay, restoreItem, setItemMemo, type Plan } from "./plan";
import { planToText } from "./planText";
import { rebuildDay } from "./route";

const plan: Plan = {
  updatedBy: null,
  updatedAt: null,
  days: [
    { date: "2027-05-01", morningPark: "EP", eveningPark: "EP", rest: { mode: "none" }, items: [{ rideId: "frozen", slot: "early", method: "early" }, { rideId: "soarin", slot: "am", method: "standby" }] },
    { date: "2027-05-05", morningPark: "AK", eveningPark: "AK", rest: { mode: "none" }, items: [] },
  ],
};
const withMemo = setItemMemo(plan, "2027-05-01", "soarin", "列は左側。写真スポットあり");
const memoOf = (p: Plan, date: string, id: string): string | undefined => p.days.find((d) => d.date === date)?.items.find((i) => i.rideId === id)?.memo;

describe("予定ごとのメモ", () => {
  it("書く・消す・保存し直しても残る", () => {
    expect(memoOf(withMemo, "2027-05-01", "soarin")).toBe("列は左側。写真スポットあり");
    expect(parsePlan(JSON.parse(JSON.stringify(withMemo))).days[0]!.items[1]!.memo).toBe("列は左側。写真スポットあり");
    expect(memoOf(setItemMemo(withMemo, "2027-05-01", "soarin", "  "), "2027-05-01", "soarin")).toBeUndefined();
  });

  it("並べ替え・別の日への移動・その日の組み直しでも予定と一緒に動く", () => {
    expect(reorderDay(withMemo.days[0]!, "soarin", 0).items[0]!.memo).toBe("列は左側。写真スポットあり");
    expect(memoOf(moveItem(withMemo, "soarin", { date: "2027-05-05", slot: "pm", method: "standby" }), "2027-05-05", "soarin")).toBe("列は左側。写真スポットあり");
    expect(memoOf(rebuildDay(withMemo, "2027-05-01", [], rideById), "2027-05-01", "soarin")).toBe("列は左側。写真スポットあり");
  });

  it("1日の保存を別の日に戻すと、メモも一緒に移る（5/1 エプコット → 5/5）", () => {
    const save: DaySave = { id: "s", by: "toshi", savedAt: 1, name: "EP", park: "EP", day: withMemo.days[0]! };
    const r = restoreDay(withMemo, save, "2027-05-05")!;
    expect(memoOf(r.plan, "2027-05-05", "soarin")).toBe("列は左側。写真スポットあり");
  });

  it("作戦全体を組み直しても、同じ予定にメモを戻す。外して戻してもメモは残る", () => {
    const rebuilt: Plan = { ...plan, days: [{ ...plan.days[0]!, items: [{ rideId: "soarin", slot: "pm", method: "standby" }] }, plan.days[1]!] };
    expect(memoOf(keepMemos(withMemo, rebuilt), "2027-05-01", "soarin")).toBe("列は左側。写真スポットあり");
    const out = removeItem(withMemo, "soarin");
    expect(out.excluded?.[0]?.memo).toBe("列は左側。写真スポットあり");
    expect(memoOf(restoreItem(out, "soarin"), "2027-05-01", "soarin")).toBe("列は左側。写真スポットあり");
  });

  it("文字で控えるにも出る", () => {
    expect(planToText(withMemo, {}, rideById, null, new Date())).toContain("📝 列は左側。写真スポットあり");
  });
});
