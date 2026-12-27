import { ITINERARY, TRIP } from "../data/trip";
import { parkName } from "../data/parks";
import type { Ride } from "../types";
import { clock, dayTimes } from "./bookTimes";
import { fixedTimesFor, type Checks } from "./checks";
import type { HoursFeed } from "./hours";
import { METHOD_LABEL, type Plan } from "./plan";
import { bookingSteps, daysUntil } from "./reservations";

/** 作戦タブの一番上に出す「次にやること」 */
export type NextAction =
  /** 出発前: まだ済んでいない予約・購入のうち、いちばん先にやるもの */
  | { kind: "booking"; title: string; when: string; daysLeft: number | null; left: number }
  /** 出発前: 予約・購入はすべて済み */
  | { kind: "ready"; daysLeft: number }
  /** パークの日: 今からの次の予定 */
  | { kind: "next"; date: string; rideId: string; name: string; time: string; method: string; after: number }
  /** パークの日: 昼の休憩（ホテルへ戻る・ホテルを出る・屋内で休む） */
  | { kind: "rest"; date: string; step: "leave" | "back"; mode: "hotel" | "indoor"; time: string; until: string; to: string }
  /** パークの日: 今日の予定はもう終わった */
  | { kind: "dayDone"; date: string; hotel: string }
  /** パーク以外の旅の日（移動・ロッジなど） */
  | { kind: "travel"; date: string; label: string; plan: string; stay: string | null };

/** オーランドの今日（"2027-05-02"）と、今の時刻（0時からの分） */
export function orlandoNow(now: Date): { date: string; minutes: number } {
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const [h = 0, m = 0] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(now)
    .split(":")
    .map(Number);
  return { date, minutes: h * 60 + m };
}

/**
 * 今の日時から「次にやること」を1つ決める。
 * 旅の前は予約・購入（済んでいない最初の1件）、旅の間はその日の次の予定（パーク以外の日は旅程）。旅の後は null
 */
export function nextAction(now: Date, plan: Plan, checks: Checks, rideById: (id: string) => Ride | undefined, hours: HoursFeed | null): NextAction | null {
  const { date, minutes } = orlandoNow(now);
  const departJst = new Date(Date.parse(`${TRIP.departJapan}T00:00:00+09:00`));

  if (now.getTime() < departJst.getTime()) {
    const steps = bookingSteps(plan, rideById, hours);
    const todo = steps.flatMap((st) => st.tasks.filter((t) => checks[t.id] === undefined && t.kind !== "singleOptional").map((t) => ({ t, st })));
    const first = todo[0];
    if (!first) return { kind: "ready", daysLeft: daysUntil(departJst, now) };
    return { kind: "booking", title: first.t.title, when: first.st.when, daysLeft: first.st.at ? daysUntil(first.st.at, now) : null, left: todo.length };
  }

  // 日本を出た直後は、オーランドではまだ前日。その間は旅の1日目として扱う
  const first = ITINERARY[0];
  const trip = ITINERARY.find((d) => d.iso === date) ?? (first && date < first.iso ? first : undefined);
  if (!trip) return null;
  const day = trip.park ? plan.days.find((d) => d.date === date) : undefined;
  if (!day || day.items.length === 0) {
    return { kind: "travel", date: trip.iso, label: trip.date, plan: trip.plan, stay: trip.stay };
  }
  const times = dayTimes(day, rideById, hours, fixedTimesFor(checks, date));
  // 始まる時刻（取れた予約・時短パスの枠の目安）がまだ来ていない、いちばん早い予定
  const upcoming = day.items
    .map((i) => ({ i, h: times.hints.get(i.rideId) }))
    .filter((x): x is { i: (typeof day.items)[number]; h: NonNullable<typeof x.h> } => x.h !== undefined && x.h.at >= minutes)
    .sort((a, b) => a.h.at - b.h.at);
  const n = upcoming[0];
  // 昼の休憩: 休憩の前の予定が全部終わっていて、休憩がまだ終わっていなければ、休憩を先に知らせる
  const r = times.rest;
  if (r && minutes < r.backAt && (!n || n.h.at >= r.backAt)) {
    // ホテルを出る時刻 = 次のパークに着く時刻 − 戻りの移動 − 入口から歩く時間
    const leaveHotel = r.backAt - (r.back?.minutes ?? 0) - 10;
    const step: "leave" | "back" = minutes < r.leaveAt || r.mode === "indoor" ? "leave" : "back";
    return {
      kind: "rest",
      date,
      step,
      mode: r.mode,
      time: clock(step === "leave" ? r.leaveAt : leaveHotel),
      until: clock(r.backAt),
      to: parkName(r.to),
    };
  }
  if (!n) return { kind: "dayDone", date, hotel: clock(times.end) };
  return {
    kind: "next",
    date,
    rideId: n.i.rideId,
    name: rideById(n.i.rideId)?.nameJa ?? n.i.rideId,
    time: n.h.text,
    method: METHOD_LABEL[n.i.method],
    after: upcoming.length - 1,
  };
}
