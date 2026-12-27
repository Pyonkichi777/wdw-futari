import { describe, expect, it } from "vitest";
import { RIDES, rideById } from "../data/rides";
import { dayTimes } from "./bookTimes";
import { dayAdvice } from "./dayAdvice";
import { buildPlan, parsePlan, setDayRest, type DayPlan, type Plan } from "./plan";
import { dayCapacity, restOf } from "./rest";
import { dayTimeline } from "./timing";
import type { ConsensusItem } from "../types";

const akDay: DayPlan = {
  date: "2027-05-02",
  morningPark: "AK",
  eveningPark: "EP",
  items: [
    { rideId: "flight-of-passage", slot: "early", method: "early" },
    { rideId: "dine-tusker-house", slot: "lunch", method: "meal" },
    { rideId: "luminous", slot: "night", method: "show" },
  ],
};

describe("毎日の昼の休憩（2026-12-27 Toshi決定）", () => {
  it("何も選んでいない日は、ホテルで3時間（パークを離れる時間）", () => {
    expect(restOf(akDay)).toEqual({ mode: "hotel", away: 180 });
  });

  it("昼食の後にホテルへ戻り、夕方は次のパークへ（アニマル→ホテル→エプコット。ホテルにいるのは往復と歩く時間を引いた分）", () => {
    const rest = dayTimeline(akDay, rideById).segments.find((s) => s.type === "rest");
    expect(rest).toMatchObject({ type: "rest", mode: "hotel", from: "AK", to: "EP", away: 180 });
    if (rest?.type === "rest") expect(rest.stay).toBe(180 - (rest.out?.minutes ?? 0) - (rest.back?.minutes ?? 0) - 20);
    const t = dayTimes(akDay, rideById);
    const lunchEnd = t.hints.get("dine-tusker-house")!.end;
    expect(t.rest).toMatchObject({ leaveAt: lunchEnd, backAt: lunchEnd + 180 });
    expect(t.hints.get("luminous")!.at).toBeGreaterThanOrEqual(t.rest!.backAt);
    // 休憩は「空き時間」の注意に数えない
    expect(dayAdvice(akDay, rideById).idle.every((x) => x.to - x.from < 180 || x.from >= t.rest!.backAt)).toBe(true);
  });

  it("パークを離れる時間は 2・3・4時間から選べ、休憩なしも選べる", () => {
    const at = (d: DayPlan): number => dayTimes(d, rideById).hints.get("luminous")!.arrive;
    expect(at({ ...akDay, rest: { mode: "hotel", away: 240 } })).toBeGreaterThan(at({ ...akDay, rest: { mode: "hotel", away: 120 } }));
    expect(dayTimeline({ ...akDay, rest: { mode: "none" } }, rideById).segments.some((s) => s.type === "rest")).toBe(false);
  });

  it("マジックキングダムの日だけ、パークの中の屋内で休むを選べる（他のパークでは ホテル3時間 に読み替える）", () => {
    const mk: DayPlan = {
      date: "2027-05-04",
      morningPark: "MK",
      eveningPark: "MK",
      rest: { mode: "indoor" },
      items: [
        { rideId: "seven-dwarfs", slot: "early", method: "early" },
        { rideId: "festival-of-fantasy", slot: "pm", method: "show" },
        { rideId: "haunted-mansion", slot: "pm", method: "standby" },
      ],
    };
    const indoor = dayTimeline(mk, rideById).segments.find((s) => s.type === "rest");
    expect(indoor).toMatchObject({ mode: "indoor", away: 60 });
    expect(restOf({ ...akDay, rest: { mode: "indoor" } })).toEqual({ mode: "hotel", away: 180 });
  });

  it("マジックキングダムでホテルへ戻る日は、昼のパレードを見てから戻る", () => {
    const mk: DayPlan = {
      date: "2027-05-04",
      morningPark: "MK",
      eveningPark: "MK",
      items: [
        { rideId: "seven-dwarfs", slot: "early", method: "early" },
        { rideId: "festival-of-fantasy", slot: "pm", method: "show" },
        { rideId: "haunted-mansion", slot: "pm", method: "standby" },
      ],
    };
    const segs = dayTimeline(mk, rideById).segments;
    const order = segs.flatMap((s) => (s.type === "rest" ? ["休憩"] : s.type === "item" ? [s.ride.id] : []));
    expect(order).toEqual(["seven-dwarfs", "festival-of-fantasy", "休憩", "haunted-mansion"]);
  });

  it("休憩の分だけ1日の目安を減らす（休憩なし10・屋内9・ホテル2時間9・3時間8・4時間7）", () => {
    expect([{ mode: "none" as const }, { mode: "indoor" as const }, { mode: "hotel" as const, away: 120 as const }, { mode: "hotel" as const, away: 180 as const }, { mode: "hotel" as const, away: 240 as const }].map(dayCapacity)).toEqual([10, 9, 9, 8, 7]);
  });

  it("入りきらないとき、外すのは B だけ。S・A は予備日（5/5）へ回す", () => {
    const mkRides = RIDES.filter((r) => r.park === "MK" && r.kind === "ride");
    const consensus: ConsensusItem[] = [...mkRides.slice(0, 12).map((r) => ({ rideId: r.id, rank: "A" as const })), ...mkRides.slice(12, 16).map((r) => ({ rideId: r.id, rank: "B" as const }))];
    const dates = ["2027-05-01", "2027-05-02", "2027-05-03", "2027-05-04", "2027-05-05"];
    const p = buildPlan(consensus, rideById, dates, { fixedParks: { "2027-05-01": "MK", "2027-05-05": "MK" } });
    const placed = new Set(p.days.flatMap((d) => d.items.map((i) => i.rideId)));
    const mkDay = p.days.find((d) => d.date === "2027-05-01")!;
    // 目安8件＋S・Aの超過2件＋おすすめで足す昼のパレード1件まで
    expect(mkDay.items.filter((i) => i.method !== "meal").length).toBeLessThanOrEqual(8 + 2 + 1);
    // A は全部どこかの日に入る（入りきらなければ 5/5）
    for (const c of consensus.filter((x) => x.rank === "A")) expect(placed.has(c.rideId), c.rideId).toBe(true);
    // B は 3時間の休憩の日の目安（8件）を超えて入れない
    expect(mkDay.items.filter((i) => consensus.find((c) => c.rideId === i.rideId)?.rank === "B").length).toBeLessThanOrEqual(Math.max(0, 8 - 12));
  });

  it("日ごとの休憩は保存して読み直しても残る", () => {
    const plan: Plan = { updatedBy: null, updatedAt: null, days: [akDay] };
    const p = setDayRest(plan, akDay.date, { mode: "hotel", away: 240 });
    expect(parsePlan(JSON.parse(JSON.stringify(p))).days[0]!.rest).toEqual({ mode: "hotel", away: 240 });
  });
});

describe("休憩を始める時刻", () => {
  it("午前の予定が早く終わっても、休憩は12時から（それまでは午前の自由時間）", () => {
    const d: DayPlan = {
      date: "2027-05-03",
      morningPark: "HS",
      eveningPark: "HS",
      items: [
        { rideId: "rise-of-the-resistance", slot: "early", method: "early" },
        { rideId: "fantasmic", slot: "night", method: "show" },
      ],
    };
    expect(dayTimes(d, rideById).rest?.leaveAt).toBe(12 * 60);
  });
});

describe("休憩のタイミングを自由に（どの予定の後・何時から）", () => {
  const day: DayPlan = {
    date: "2027-05-01",
    morningPark: "EP",
    eveningPark: "EP",
    items: [
      { rideId: "remy", slot: "early", method: "early" },
      { rideId: "soarin", slot: "am", method: "standby" },
      { rideId: "frozen", slot: "pm", method: "standby" },
      { rideId: "luminous", slot: "night", method: "show" },
    ],
  };
  const order = (d: DayPlan): string[] => dayTimeline(d, rideById).segments.flatMap((s) => (s.type === "rest" ? ["休憩"] : s.type === "item" ? [s.ride.id] : []));

  it("自動では午前の後（午後の前）", () => {
    expect(order(day)).toEqual(["remy", "soarin", "休憩", "frozen", "luminous"]);
  });

  it("「この予定の後」を選ぶと、その後に休む。午後の予定の後でもよい", () => {
    expect(order({ ...day, rest: { mode: "hotel", away: 180, after: "remy" } })).toEqual(["remy", "休憩", "soarin", "frozen", "luminous"]);
    expect(order({ ...day, rest: { mode: "hotel", away: 180, after: "frozen" } })).toEqual(["remy", "soarin", "frozen", "休憩", "luminous"]);
  });

  it("選んだ予定が作戦から消えたら自動に戻る。最後の予定の後は休憩なし", () => {
    expect(order({ ...day, rest: { mode: "hotel", away: 180, after: "tron" } })).toEqual(["remy", "soarin", "休憩", "frozen", "luminous"]);
    expect(order({ ...day, rest: { mode: "hotel", away: 180, after: "luminous" } })).not.toContain("休憩");
  });

  it("「何時から」を選ぶと、その時刻より前には休まない（12時より早くも遅くもできる）", () => {
    expect(dayTimes({ ...day, rest: { mode: "hotel", away: 180, from: 14 * 60 } }, rideById).rest?.leaveAt).toBe(14 * 60);
    expect(dayTimes({ ...day, rest: { mode: "hotel", away: 180, after: "remy", from: 10 * 60 } }, rideById).rest?.leaveAt).toBeLessThan(12 * 60);
  });

  it("休み方・長さを変えてもタイミングは残り、保存して読み直しても残る", () => {
    const p = setDayRest({ updatedBy: null, updatedAt: null, days: [day] }, day.date, { mode: "hotel", away: 240, after: "soarin", from: 13 * 60 });
    expect(parsePlan(JSON.parse(JSON.stringify(p))).days[0]!.rest).toEqual({ mode: "hotel", away: 240, after: "soarin", from: 13 * 60 });
  });
});
