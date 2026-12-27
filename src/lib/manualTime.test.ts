import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { dayTimes } from "./bookTimes";
import { parsePlan, setItemAt, type DayPlan, type Plan } from "./plan";

const day: DayPlan = {
  date: "2027-05-01",
  morningPark: "EP",
  eveningPark: "EP",
  rest: { mode: "none" },
  items: [
    { rideId: "soarin", slot: "am", method: "standby" },
    { rideId: "frozen", slot: "am", method: "multi" },
    { rideId: "park-space-220-lounge", slot: "lunch", method: "meal" },
    { rideId: "test-track", slot: "pm", method: "standby" },
  ],
};
const plan = { days: [day] } as unknown as Plan;
const hint = (d: DayPlan, id: string) => dayTimes(d, rideById).hints.get(id)!;

describe("始める時刻を自分で決める", () => {
  it("決めた時刻に合わせ、次の予定もそこから計算する", () => {
    const d = setItemAt(plan, day.date, "park-space-220-lounge", "13:15").days[0]!;
    const h = hint(d, "park-space-220-lounge");
    expect(h.at).toBe(13 * 60 + 15);
    expect(h.manual).toBe(true);
    expect(h.text).toContain("自分で決めた時刻");
    expect(hint(d, "test-track").at).toBeGreaterThanOrEqual(h.end);
  });

  it("食事は時短パスの枠の最後に乗る前提で押し下げない（枠の頭から間に合えばよい）", () => {
    const auto = hint(day, "park-space-220-lounge");
    // 時短パスの枠の頭に乗った場合に着く時刻（5分単位に切り上げ）
    const m = Math.ceil(auto.arrive / 5) * 5;
    const early = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const d = setItemAt(plan, day.date, "park-space-220-lounge", early).days[0]!;
    const h = hint(d, "park-space-220-lounge");
    expect(h.late).toBeUndefined();
    expect(h.at).toBeLessThan(auto.at);
  });

  it("前の予定から間に合わない時刻なら late", () => {
    const d = setItemAt(plan, day.date, "test-track", "09:05").days[0]!;
    expect(hint(d, "test-track").late).toBe(true);
  });

  it("null で自動の時刻に戻し、保存し直しても残る", () => {
    const set = setItemAt(plan, day.date, "frozen", "10:30");
    expect(parsePlan(JSON.parse(JSON.stringify(set))).days[0]!.items[1]!.startAt).toBe("10:30");
    expect(setItemAt(set, day.date, "frozen", null).days[0]!.items[1]!.startAt).toBeUndefined();
    expect(setItemAt(plan, day.date, "frozen", "25:00").days[0]!.items[1]!.startAt).toBeUndefined();
  });

  it("時短パスは決めた時刻の入る枠を示す", () => {
    const d = setItemAt(plan, day.date, "frozen", "10:40").days[0]!;
    expect(hint(d, "frozen").window).toEqual({ from: 10 * 60 + 30, to: 11 * 60 + 30 });
  });
});
