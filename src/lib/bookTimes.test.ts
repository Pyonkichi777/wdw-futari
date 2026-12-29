import type { HoursFeed } from "./hours";
import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import type { DayPlan } from "./plan";
import { dayTimes, timeHints } from "./bookTimes";

const day: DayPlan = {
  date: "2027-05-02",
  morningPark: "MK",
  eveningPark: "MK",
  items: [
    { rideId: "seven-dwarfs", slot: "early", method: "early" },
    { rideId: "tron", slot: "am", method: "single" },
    { rideId: "space-mountain", slot: "am", method: "multi" },
    { rideId: "park-be-our-guest", slot: "lunch", method: "meal" },
    { rideId: "dine-cinderella-royal-table", slot: "dinner", method: "meal" },
  ],
};
const h = timeHints(day, rideById);

describe("予約で選ぶ時間枠のおすすめ", () => {
  it("開園前入園の日は8:30から数えて、時短パスは1時間の枠", () => {
    expect(h.get("tron")?.text).toMatch(/^\d+:\d{2}頃（予約する枠 (8|9):(00|30)〜(9|10):(00|30)）$/);
    const w = h.get("tron")!.window!;
    expect(h.get("tron")!.at).toBeGreaterThanOrEqual(w.from);
    expect(h.get("tron")!.at).toBeLessThan(w.to);
    expect(h.get("space-mountain")!.at).toBeGreaterThan(h.get("tron")!.at);
  });
  it("昼食は11:30〜13:30、夕食は17:30〜19:00の間", () => {
    const lunch = h.get("park-be-our-guest")!.at;
    const dinner = h.get("dine-cinderella-royal-table")!.at;
    expect(lunch).toBeGreaterThanOrEqual(11 * 60 + 30);
    expect(lunch).toBeLessThanOrEqual(13 * 60 + 30);
    expect(dinner).toBeGreaterThanOrEqual(17 * 60 + 30);
    expect(dinner).toBeLessThanOrEqual(19 * 60);
  });
});

describe("時刻は上から下へ進む（前の項目より前の時刻にならない）", async () => {
  const { dayTimeline } = await import("./timing");
  const { optimizePlan } = await import("./route");
  it("朝イチの後の朝食は、朝イチより後の時刻", () => {
    const d: DayPlan = {
      date: "2027-05-01",
      morningPark: "EP",
      eveningPark: "EP",
      items: [
        { rideId: "remy", slot: "early", method: "early" },
        { rideId: "park-creperie-de-paris", slot: "am", method: "meal" },
        { rideId: "test-track", slot: "am", method: "standby" },
      ],
    };
    const day = optimizePlan({ days: [d], updatedBy: null, updatedAt: null }).days[0]!;
    const h = timeHints(day, rideById);
    expect(h.get("park-creperie-de-paris")!.at).toBeGreaterThan(h.get("remy")!.at);
    // 並びの順に時刻が増えていく
    const order = dayTimeline(day, rideById).segments.flatMap((s) => (s.type === "item" ? [h.get(s.ride.id)!.at] : []));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
  it("朝食がその日の最初なら、開園前の 8:00 頃", () => {
    const d: DayPlan = { date: "2027-05-01", morningPark: "EP", eveningPark: "EP", items: [{ rideId: "park-creperie-de-paris", slot: "am", method: "meal" }, { rideId: "test-track", slot: "am", method: "standby" }] };
    expect(timeHints(d, rideById).get("park-creperie-de-paris")?.text).toBe("8:00頃");
  });
});

describe("改善提案 E02・E05", () => {
  it("E02: 8:30の朝イチ（約35分）の次は、9:05より前の時刻を出さない", () => {
    const d: DayPlan = {
      date: "2027-05-03",
      morningPark: "HS",
      eveningPark: "HS",
      items: [
        { rideId: "rise-of-the-resistance", slot: "early", method: "early" },
        { rideId: "millennium-falcon", slot: "am", method: "standby" },
      ],
    };
    const h = timeHints(d, rideById);
    expect(h.get("millennium-falcon")!.at).toBeGreaterThanOrEqual(9 * 60 + 5);
  });
  it("E05: 朝の予定がなく夕食だけの日は、9:00パーク着とせず夕食に合わせる", () => {
    const d: DayPlan = { date: "2027-05-05", morningPark: "AK", eveningPark: "MK", items: [{ rideId: "dine-cinderella-royal-table", slot: "dinner", method: "meal" }] };
    const t = dayTimes(d, rideById);
    expect(t.lateStart).toBe(true);
    expect(t.start).toBe(17 * 60 + 30);
  });
});

describe("改善提案v2 I02・N01・I05", () => {
  // 取れた予約の時刻の確かめ方を見るため、昼の休憩なしの日で
  const day: DayPlan = {
    date: "2027-05-04",
    morningPark: "AK",
    eveningPark: "AK",
    rest: { mode: "none" },
    items: [
      { rideId: "dine-tusker-house", slot: "lunch", method: "meal" },
      { rideId: "lion-king", slot: "pm", method: "show" },
      { rideId: "kilimanjaro", slot: "pm", method: "multi" },
      { rideId: "zootopia", slot: "pm", method: "show" },
    ],
  };
  it("I02: 上から順に読んで、次の予定は前の予定の終わり（開始＋所要時間）より前にならない", async () => {
    const { dayTimeline } = await import("./timing");
    const t = dayTimes(day, rideById);
    const segs = dayTimeline(day, rideById).segments.flatMap((s) => (s.type === "item" ? [s] : []));
    for (let i = 1; i < segs.length; i++) {
      const prev = t.hints.get(segs[i - 1]!.ride.id)!;
      const cur = t.hints.get(segs[i]!.ride.id)!;
      expect(cur.at, segs[i]!.ride.id).toBeGreaterThanOrEqual(prev.at + segs[i - 1]!.minutes);
    }
  });
  it("N01: ショー・パレードの時刻は仮置きと表示", () => {
    const h = timeHints(day, rideById);
    expect(h.get("lion-king")?.tentative).toBe(true);
    expect(h.get("lion-king")?.text).toContain("仮置き");
  });
  it("I05: 取れた予約の時刻に合わせ、前の予定から間に合わなければ知らせる", () => {
    const h = timeHints(day, rideById, null, new Map([["kilimanjaro", 12 * 60]]));
    expect(h.get("kilimanjaro")).toMatchObject({ at: 12 * 60, fixed: true, late: true });
    const ok = timeHints(day, rideById, null, new Map([["kilimanjaro", 16 * 60]]));
    expect(ok.get("kilimanjaro")?.late).toBeUndefined();
    expect(ok.get("zootopia")!.at).toBeGreaterThanOrEqual(16 * 60);
  });
});

describe("改善提案v2 N02・N04", async () => {
  const { dayTimeline } = await import("./timing");
  it("N02: パーク着〜ホテル着 = 予定の時間 + 空き時間", () => {
    const d: DayPlan = { date: "2027-05-01", morningPark: "MK", eveningPark: "MK", items: [{ rideId: "tron", slot: "early", method: "early" }, { rideId: "dine-cinderella-royal-table", slot: "dinner", method: "meal" }] };
    const t = dayTimes(d, rideById);
    expect(t.end - t.start).toBe(t.busy + t.idle);
    expect(t.idle).toBeGreaterThan(5 * 60);
  });
  it("N04: 予定のない日・予定のない「夕方から」のパークへは移動を描かない", () => {
    expect(dayTimeline({ date: "2027-05-05", morningPark: "AK", eveningPark: "AK", items: [] }, rideById).segments).toEqual([]);
    const segs = dayTimeline({ date: "2027-05-04", morningPark: "AK", eveningPark: "EP", items: [{ rideId: "everest", slot: "am", method: "standby" }] }, rideById).segments;
    expect(segs.some((s) => s.type === "travel" && s.to === "EP")).toBe(false);
  });
});

describe("取れた予約: 最遅だと間に合わない場合", () => {
  it("前の時短パスを枠の最後に乗ると間に合わないときは worstLate", () => {
    const d: DayPlan = {
      date: "2027-05-04",
      morningPark: "MK",
      eveningPark: "MK",
      items: [
        { rideId: "seven-dwarfs", slot: "am", method: "multi" },
        { rideId: "peter-pan", slot: "am", method: "standby" },
      ],
    };
    const first = timeHints(d, rideById).get("seven-dwarfs")!;
    // 最初の時短パスの枠の終わりより少し前に、次の予約が取れた
    const got = first.window!.to;
    const h = timeHints(d, rideById, null, new Map([["peter-pan", got]]));
    expect(h.get("peter-pan")?.late).toBeUndefined();
    expect(h.get("peter-pan")?.worstLate).toBe(true);
  });
});

describe("夜のショーの上演時刻（ルミナス）", () => {
  const day: DayPlan = {
    date: "2027-05-01",
    morningPark: "EP",
    eveningPark: "EP",
    rest: { mode: "none" },
    items: [
      { rideId: "remy", slot: "early", method: "early" },
      { rideId: "luminous", slot: "night", method: "show" },
    ],
  };
  it("公式の時刻が出るまでは 21:00（時刻を確かめられていない夜のショーは 20:30 のまま）", () => {
    expect(dayTimes(day, rideById).hints.get("luminous")!.at).toBe(21 * 60);
    // 上演時刻を確かめられていない夜のショーは 20:30 のまま
    const hs: DayPlan = { ...day, morningPark: "HS", eveningPark: "HS", items: [{ rideId: "rise-of-the-resistance", slot: "early", method: "early" }, { rideId: "wonderful-world-animation", slot: "night", method: "show" }] };
    expect(dayTimes(hs, rideById).hints.get("wonderful-world-animation")!.at).toBe(20 * 60 + 30);
  });
  it("公式の営業時間が出たら、その日のエプコットの閉園時刻に合わせる", () => {
    const hours: HoursFeed = { source: { name: "テスト", url: "" }, fetchedAt: "2027-04-01", days: { "2027-05-01": { EP: { open: "09:00", close: "21:30" } } } };
    const h = dayTimes(day, rideById, hours).hints.get("luminous")!;
    expect(h.at).toBe(21 * 60 + 30);
    expect(h.text).toContain("公式の閉園時刻");
  });
});

describe("夜のショーの上演時刻（2026年の上演時刻をもとにした仮の時刻）", () => {
  const at = (park: "MK" | "HS", id: string, first: string, hours?: HoursFeed): number =>
    dayTimes({ date: "2027-05-04", morningPark: park, eveningPark: park, rest: { mode: "none" }, items: [{ rideId: first, slot: "early", method: "early" }, { rideId: id, slot: "night", method: "show" }] }, rideById, hours ?? null).hints.get(id)!.at;
  it("ハピリー・エバー・アフター 21:00（閉園時刻が出たらそれに合わせる）・スターライト 19:45・ファンタズミック 21:00", () => {
    expect(at("MK", "happily-ever-after", "seven-dwarfs")).toBe(21 * 60);
    expect(at("MK", "starlight-parade", "seven-dwarfs")).toBe(19 * 60 + 45);
    expect(at("HS", "fantasmic", "rise-of-the-resistance")).toBe(21 * 60);
    const hours: HoursFeed = { source: { name: "テスト", url: "" }, fetchedAt: "2027-04-01", days: { "2027-05-04": { MK: { open: "09:00", close: "22:00" } } } };
    expect(at("MK", "happily-ever-after", "seven-dwarfs", hours)).toBe(22 * 60);
  });
});

describe("1日に何回もあるショー", () => {
  it("フェスティバル・オブ・ザ・ライオン・キングは10:00〜16:00の1時間おき。間に合う回を選び、最後の回に間に合わなければ🔴", () => {
    const d = (startAt: string): DayPlan => ({ date: "2027-05-04", morningPark: "AK", eveningPark: "AK", rest: { mode: "none" }, items: [{ rideId: "flight-of-passage", slot: "early", method: "early" }, { rideId: "kilimanjaro", slot: "am", method: "standby", startAt }, { rideId: "lion-king", slot: "pm", method: "show" }] });
    const ok = dayTimes(d("11:00"), rideById).hints.get("lion-king")!;
    expect(ok.showFixed).toBe(true);
    expect(ok.at % 60).toBe(0);
    expect(ok.at).toBeGreaterThanOrEqual(12 * 60);
    expect(ok.late).toBeUndefined();
    const late = dayTimes(d("16:00"), rideById).hints.get("lion-king")!;
    expect(late.at).toBe(16 * 60);
    expect(late.late).toBe(true);
  });
});

describe("ヴィランズ（40分おきのショー）", () => {
  it("10:30〜19:50 の40分おき。間に合う回を選び、最後の回に間に合わなければ🔴", () => {
    const d = (startAt: string): DayPlan => ({ date: "2027-05-03", morningPark: "HS", eveningPark: "HS", rest: { mode: "none" }, items: [{ rideId: "rise-of-the-resistance", slot: "early", method: "early" }, { rideId: "tower-of-terror", slot: "pm", method: "standby", startAt }, { rideId: "villains-unfairly-ever-after", slot: "pm", method: "show" }] });
    const ok = dayTimes(d("17:00"), rideById).hints.get("villains-unfairly-ever-after")!;
    expect(ok.showFixed).toBe(true);
    expect(((ok.at - (10 * 60 + 30)) % 40)).toBe(0);
    expect(ok.late).toBeUndefined();
    const late = dayTimes(d("19:50"), rideById).hints.get("villains-unfairly-ever-after")!;
    expect(late.at).toBe(19 * 60 + 50);
    expect(late.late).toBe(true);
  });
});

describe("昼のパレード", () => {
  it("フェスティバル・オブ・ファンタジーは1日1回 15:00 に固定（前の予定の直後に置かない）", () => {
    const d: DayPlan = { date: "2027-05-02", morningPark: "MK", eveningPark: "MK", rest: { mode: "none" }, items: [{ rideId: "seven-dwarfs", slot: "early", method: "early" }, { rideId: "festival-of-fantasy", slot: "pm", method: "show" }] };
    const h = dayTimes(d, rideById).hints.get("festival-of-fantasy")!;
    expect(h.at).toBe(15 * 60);
    expect(h.showFixed).toBe(true);
    expect(h.late).toBeUndefined();
  });
});

describe("夜の枠の並び", () => {
  it("上演時刻の早い順（スターライト 19:45 → ハピリー・エバー・アフター 21:00）", async () => {
    const { orderByRoute } = await import("./route");
    const items = orderByRoute([
      { rideId: "happily-ever-after", slot: "night", method: "show" },
      { rideId: "starlight-parade", slot: "night", method: "show" },
    ]);
    expect(items.map((i) => i.rideId)).toEqual(["starlight-parade", "happily-ever-after"]);
  });
});

describe("上演時刻が決まっているショーは固定（休憩や前の予定でずらさない）", () => {
  it("1日1回のショー（ルミナス）は、休憩が長くても 21:00 のまま。間に合わなければ遅れの印", () => {
    const d: DayPlan = {
      date: "2027-05-01",
      morningPark: "EP",
      eveningPark: "EP",
      rest: { mode: "hotel", away: 240, from: 17 * 60 + 30 },
      items: [
        { rideId: "remy", slot: "early", method: "early" },
        { rideId: "soarin", slot: "am", method: "standby" },
        { rideId: "luminous", slot: "night", method: "show" },
      ],
    };
    const h = dayTimes(d, rideById).hints.get("luminous")!;
    expect(h).toMatchObject({ at: 21 * 60, showFixed: true, late: true });
    expect(h.arrive).toBeGreaterThan(21 * 60);
    const ok = dayTimes({ ...d, rest: { mode: "hotel", away: 180 } }, rideById).hints.get("luminous")!;
    expect(ok).toMatchObject({ at: 21 * 60, showFixed: true });
    expect(ok.late).toBeUndefined();
  });

  it("1日2回のスターライトは、間に合う回（19:45 に間に合わなければ 22:00）", () => {
    const d: DayPlan = {
      date: "2027-05-04",
      morningPark: "MK",
      eveningPark: "MK",
      rest: { mode: "hotel", away: 180, from: 17 * 60 },
      items: [
        { rideId: "seven-dwarfs", slot: "early", method: "early" },
        { rideId: "haunted-mansion", slot: "am", method: "standby" },
        { rideId: "starlight-parade", slot: "night", method: "show" },
      ],
    };
    expect(dayTimes(d, rideById).hints.get("starlight-parade")!.at).toBe(22 * 60);
    expect(dayTimes({ ...d, rest: { mode: "hotel", away: 120 } }, rideById).hints.get("starlight-parade")!.at).toBe(19 * 60 + 45);
  });
});
