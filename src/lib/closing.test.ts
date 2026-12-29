import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { closeOf, closingIssues } from "./closing";
import type { HoursFeed } from "./hours";
import type { DayPlan } from "./plan";

const ak: DayPlan = {
  date: "2027-05-04",
  morningPark: "AK",
  eveningPark: "AK",
  rest: { mode: "none" },
  items: [
    { rideId: "flight-of-passage", slot: "early", method: "early" },
    { rideId: "everest", slot: "pm", method: "standby", startAt: "18:20" },
    { rideId: "kilimanjaro", slot: "night", method: "standby", startAt: "19:30" },
  ],
};
const hours = (close: string): HoursFeed => ({ source: { name: "テスト", url: "https://example.com" }, fetchedAt: "2027-04-01", days: { "2027-05-04": { AK: { open: "08:00", close, extendedClose: "22:00" } } } });

describe("閉園時刻のチェック", () => {
  it("公式の営業時間が出るまでは例年の目安（仮）。アニマルキングダムは19:00", () => {
    expect(closeOf(null, ak.date, "AK")).toEqual({ at: 19 * 60, official: false });
    const issues = closingIssues(ak, rideById, null);
    expect(issues.map((x) => x.rideId)).toEqual(["kilimanjaro"]);
    expect(issues[0]!.close.official).toBe(false);
  });
  it("公式の閉園で判定し、夜の延長（デラックスの宿泊者だけ）は使わない", () => {
    expect(closingIssues(ak, rideById, hours("20:00"))).toEqual([]);
    const late = closingIssues(ak, rideById, hours("18:00"));
    expect(late.map((x) => x.rideId)).toEqual(["everest", "kilimanjaro"]);
    expect(late[0]!.close).toEqual({ at: 18 * 60, official: true });
  });
});
