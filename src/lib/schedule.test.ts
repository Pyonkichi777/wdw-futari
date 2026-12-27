import { describe, expect, it } from "vitest";
import { ITINERARY } from "../data/trip";
import type { DayPlan } from "./plan";
import { areaRuns, milestones, scheduleTiles, tripDayNumber } from "./schedule";

const days: DayPlan[] = [
  { date: "2027-05-01", morningPark: "AK", eveningPark: "EP", items: [{ rideId: "flight-of-passage", slot: "early", method: "early" }] },
  { date: "2027-05-02", morningPark: "MK", eveningPark: "MK", items: [] },
];

describe("旅の全体スケジュール", () => {
  it("12日分のマスを作り、パークの日は作戦のパーク（ホッパーは→）と予定の数を出す", () => {
    const t = scheduleTiles(days);
    expect(t).toHaveLength(ITINERARY.length);
    const d1 = t.find((x) => x.iso === "2027-05-01")!;
    expect(d1).toMatchObject({ title: "アニマル → エプコット", sub: "予定 1件", park: "AK", jump: true, wd: "土" });
    expect(t.find((x) => x.iso === "2027-05-02")!.title).toBe("マジック");
  });

  it("作戦がまだない日・パーク以外の日は、旅程の言葉と宿を出し、押せない", () => {
    const t = scheduleTiles(days);
    expect(t.find((x) => x.iso === "2027-05-03")).toMatchObject({ title: "パーク", jump: false });
    expect(t.find((x) => x.iso === "2027-05-06")).toMatchObject({ title: "ロッジ", sub: "🛏 ロッジ", kind: "hotel" });
    expect(t.find((x) => x.iso === "2027-05-08")!.sub).toBe("機内");
  });

  it("続けて同じ場所にいる日を見出しにまとめる", () => {
    expect(areaRuns(scheduleTiles(days))).toEqual([
      { area: "サンフランシスコ", span: 2 },
      { area: "オーランド", span: 7 },
      { area: "ロサンゼルス", span: 1 },
      { area: "帰国", span: 2 },
    ]);
  });

  it("出発までの大事な日を古い順に、日本時間の日付で「あと何日」を数える", () => {
    const m = milestones(new Date("2027-02-28T12:00:00+09:00"));
    expect(m.map((x) => x.label)).toEqual(["食事の予約", "ロッジの食事の予約", "時短パスの予約", "日本出発"]);
    expect(m[0]!.daysLeft).toBe(1);
    expect(m[3]!.daysLeft).toBe(59);
  });

  it("旅の何日目か（日本出発日が1日目、旅の外は null）", () => {
    expect(tripDayNumber("2027-04-28")).toBe(1);
    expect(tripDayNumber("2027-05-09")).toBe(12);
    expect(tripDayNumber("2027-05-10")).toBeNull();
  });
});
