import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import type { Checks } from "./checks";
import { nextAction, orlandoNow } from "./nextAction";
import type { Plan } from "./plan";
import { bookingSteps } from "./reservations";

const plan: Plan = {
  updatedBy: null,
  updatedAt: null,
  days: [
    {
      date: "2027-05-02",
      morningPark: "AK",
      eveningPark: "AK",
      items: [
        { rideId: "flight-of-passage", slot: "early", method: "early" },
        { rideId: "dine-tusker-house", slot: "lunch", method: "meal" },
      ],
    },
  ],
};

describe("次にやること（作戦タブの一番上）", () => {
  it("オーランドの日付と時刻で数える（日本時間ではない）", () => {
    // 2027-05-02 13:00 UTC = 米東部 9:00（夏時間）
    expect(orlandoNow(new Date("2027-05-02T13:00:00Z"))).toEqual({ date: "2027-05-02", minutes: 9 * 60 });
  });

  it("出発前は、まだ済んでいない予約・購入の最初の1件と残りの件数", () => {
    const a = nextAction(new Date("2027-02-01T12:00:00+09:00"), plan, {}, rideById, null);
    expect(a?.kind).toBe("booking");
    if (a?.kind === "booking") {
      expect(a.title).toContain("My Disney Experience");
      expect(a.left).toBeGreaterThan(1);
    }
  });

  it("予約・購入がすべて済んだら、出発まであと何日か", () => {
    const all: Checks = Object.fromEntries(
      bookingSteps(plan, rideById, null)
        .flatMap((st) => st.tasks)
        .map((t) => [t.id, { by: "toshi" as const, at: 1 }]),
    );
    const a = nextAction(new Date("2027-04-26T12:00:00+09:00"), plan, all, rideById, null);
    expect(a).toEqual({ kind: "ready", daysLeft: 2 });
  });

  it("パークの日は、今からの次の予定（朝イチが終わったら昼食）", () => {
    const early = nextAction(new Date("2027-05-02T12:00:00Z"), plan, {}, rideById, null); // 米東部 8:00
    expect(early).toMatchObject({ kind: "next", rideId: "flight-of-passage", after: 1 });
    const later = nextAction(new Date("2027-05-02T14:00:00Z"), plan, {}, rideById, null); // 米東部 10:00
    expect(later).toMatchObject({ kind: "next", rideId: "dine-tusker-house", after: 0 });
  });

  it("昼の休憩: 昼食の後は「パークを出てホテルへ」、ホテルにいる間は「ホテルを出て次のパークへ」", () => {
    const withNight: Plan = { ...plan, days: [{ ...plan.days[0]!, eveningPark: "EP", items: [...plan.days[0]!.items, { rideId: "luminous", slot: "night", method: "show" }] }] };
    const lunchDone = nextAction(new Date("2027-05-02T16:00:00Z"), withNight, {}, rideById, null); // 米東部 12:00（昼食中）
    expect(lunchDone).toMatchObject({ kind: "rest", step: "leave", mode: "hotel" });
    const atHotel = nextAction(new Date("2027-05-02T18:30:00Z"), withNight, {}, rideById, null); // 米東部 14:30
    expect(atHotel).toMatchObject({ kind: "rest", step: "back", to: "エプコット" });
  });

  it("予定が全部終わったら「今日はおしまい」、パーク以外の日は旅程、旅の後は出さない", () => {
    expect(nextAction(new Date("2027-05-03T03:00:00Z"), plan, {}, rideById, null)).toMatchObject({ kind: "dayDone", date: "2027-05-02" }); // 米東部 5/2 23:00
    expect(nextAction(new Date("2027-05-06T16:00:00Z"), plan, {}, rideById, null)).toMatchObject({ kind: "travel", stay: "アニマルキングダム・ロッジ" });
    expect(nextAction(new Date("2027-05-12T16:00:00Z"), plan, {}, rideById, null)).toBeNull();
    // 4/28 の朝に日本を出た直後（オーランドはまだ 4/27）も、旅の1日目を出す
    expect(nextAction(new Date("2027-04-28T08:00:00+09:00"), plan, {}, rideById, null)).toMatchObject({ kind: "travel", date: "2027-04-28" });
  });
});
