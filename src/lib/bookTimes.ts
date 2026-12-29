import type { Ride } from "../types";
import type { DayPlan } from "./plan";
import { dayTimeline, gapMinutes, standbyFactor, type RestSegment } from "./timing";
import { toMinutes, type HoursFeed } from "./hours";
import { restEarliest, restOf } from "./rest";

/**
 * 予約するときに選ぶ「時間枠」のおすすめ（作戦の流れから逆算した目安）。
 * - 開園 9:00（開園前入園がある日は 8:30）にパークに着く想定で、所要時間を順に足していく
 * - 食事は混む時間を避ける: 朝食 8:00頃・昼食 11:30頃（遅くとも13:30）・夕食 17:30頃（遅くとも19:00）
 * - 次の予定は、いつも前の予定が終わって移動した後から（上から順に読んで重ならない）
 * - 時短パスは「体験を始める目安」と、その時刻が入る1時間の「予約する枠（到着枠）」を分けて示す
 * - ショー・パレード・夜のショーの時刻は仮置き（夜のショーは 20:30 頃から、場所取りを含む）
 * - 時短パスを予約枠の最後の時刻に乗った場合（最遅）でも、次の予約枠・食事・ショーに間に合うように選ぶ
 * - 2人が「取れた予約の時刻」を入れたら、その時刻に合わせる（前の予定から間に合わなければ知らせる）
 * 開園時間は2027年5月分が出たら確かめ直す
 */
const OPEN = 9 * 60;
const EARLY_OPEN = 8 * 60 + 30;
const NIGHT_STANDBY = 19 * 60;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const clock = (m: number): string => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;

export interface TimeHint {
  /** 体験を始める目安（分、0時から）。前の予定が終わって移動した後の時刻 */
  at: number;
  /** その場所に着く目安（前の予定の終わり＋お土産・歩く・余裕・休憩・移動）。at より早ければ、始まるまで待つ */
  arrive: number;
  /** 終わる目安（at＋所要時間） */
  end: number;
  /** 表示（例: 「11:30頃」「13:30頃（予約する枠 13:30〜14:30）」） */
  text: string;
  /** 時短パスの予約枠（到着枠）。この枠のあいだに着けばよい */
  window?: { from: number; to: number };
  /** 取れた予約の時刻（2人が入力したもの）に合わせた */
  fixed?: boolean;
  /** 2人が手で決めた時刻に合わせた（取れた予約の時刻がなければ、自動の時刻より優先） */
  manual?: boolean;
  /** 取れた予約の時刻（手で決めた時刻）に、前の予定から間に合わない */
  late?: boolean;
  /** 取れた予約の時刻に、前の時短パスを予約枠の最後に乗った場合（最遅）は間に合わない */
  worstLate?: boolean;
  /** 上演時刻はまだ仮置き（公式の時刻を取り込めていない） */
  tentative?: boolean;
  /** 上演時刻が決まっているショー・パレード（固定。前の予定に押されてずらさない）。late = 始まりに間に合わない */
  showFixed?: boolean;
}

/** 取れた予約の時刻（rideId → 分）。食事・Single Pass・Multi Pass の実際の時刻 */
export type FixedTimes = ReadonlyMap<string, number>;

export const timeHints = (day: DayPlan, rideById: (id: string) => Ride | undefined, hours?: HoursFeed | null, fixed?: FixedTimes): Map<string, TimeHint> =>
  dayTimes(day, rideById, hours, fixed).hints;

/** その日の休憩の時刻（leaveAt = パークを出る／休み始める、backAt = 次のパークに着く／休み終わる。分） */
export type DayRest = RestSegment & { leaveAt: number; backAt: number };

/** 1日の時刻の目安: パークに着く時刻・各項目の時刻・ホテルに戻る時刻 */
export function dayTimes(
  day: DayPlan,
  rideById: (id: string) => Ride | undefined,
  hours?: HoursFeed | null,
  fixed?: FixedTimes,
): { start: number; end: number; busy: number; idle: number; hints: Map<string, TimeHint>; official: boolean; lateStart: boolean; rest: DayRest | null } {
  const out = new Map<string, TimeHint>();
  const { segments } = dayTimeline(day, rideById);
  const hasEarly = day.items.some((i) => i.method === "early");
  // 公式の営業時間が出ていればそれを使う（開園前入園は公式の時刻、なければ開園の30分前）
  const h = hours?.days[day.date]?.[day.morningPark];
  const open = h ? toMinutes(h.open) : OPEN;
  // 朝の予定がない日（予備日で夕食だけ、など）は、その日の最初の予定に合わせて出かける
  const firstSlot = day.items[0]?.slot;
  const lateStart = firstSlot === "lunch" || firstSlot === "pm" || firstSlot === "dinner" || firstSlot === "night";
  const start = lateStart
    ? firstSlot === "lunch"
      ? 11 * 60 + 30
      : firstSlot === "pm"
        ? 13 * 60
        : 17 * 60 + 30
    : hasEarly
      ? h?.early
        ? toMinutes(h.early)
        : h
          ? open - 30
          : EARLY_OPEN
      : open;
  let t = start;
  let arrived = false;
  // 表示する時刻は、前の項目より前にならないようにする（上から下へ時間が進む）
  // 予定の時間（体験＋移動）の合計。パーク着〜ホテル着との差が空き時間
  let busy = 0;
  const ceil30 = (m: number): number => Math.ceil(m / 30) * 30;
  // 「○○頃」は実際より早く見せない（前の予定が終わる前の時刻を出さない）ように切り上げる
  const ceil10 = (m: number): number => Math.ceil(m / 10) * 10;
  // 次の予定は、いつも「前の予定が終わって移動した後」から始める（画面の時刻を上から順に読んでも重ならない）
  // tw = 最遅の時刻: 時短パスに予約枠の最後の時刻で乗った場合（そこから所要時間・お土産・移動・余裕・休憩を足していく）。
  // 次の時短パスの予約枠・食事・ショーは、この最遅の時刻でも間に合うように選ぶ
  let tw = t;
  let rest: DayRest | null = null;
  for (const seg of segments) {
    if (seg.type === "rest") {
      // 昼の休憩: パークを離れる（休む）時間をそのまま足す。休憩は「空き時間」には数えない
      // 早くても12時（2人が選んだ時刻があればその時刻）から。前の予定が早く終わったら、それまで自由時間
      const leave = Math.max(t, restEarliest(restOf(day)));
      rest = { ...seg, leaveAt: leave, backAt: leave + seg.away };
      t = leave + seg.away;
      tw = Math.max(tw, leave) + seg.away;
      busy += seg.away;
      continue;
    }
    if (seg.type === "gap") {
      // お土産・歩く時間・余裕・トイレ休憩
      const m = gapMinutes(seg.gap);
      t += m;
      tw += m;
      busy += m;
      continue;
    }
    if (seg.type === "travel") {
      // 最初の移動はホテルからの朝の移動（開園時刻に着くように出る）。パーク着より前は、パーク着〜ホテル着の中に入らない
      if (arrived) {
        t += seg.leg.minutes;
        tw += seg.leg.minutes;
        busy += seg.leg.minutes;
      }
      continue;
    }
    const first = !arrived;
    arrived = true;
    const { item, ride, minutes } = seg;
    busy += minutes;
    const got = fixed?.get(ride.id);
    if (got !== undefined) {
      // 取れた予約の時刻に合わせる（前の予定が終わらないなら「間に合わない」、最遅の場合だけ間に合わないなら「最遅だと遅れる」）
      const late = !first && got < t;
      const worstLate = !first && !late && got < tw;
      out.set(ride.id, { at: got, arrive: t, end: Math.max(t, got) + minutes, text: `${clock(got)}（取れた予約）`, fixed: true, ...(late ? { late: true } : {}), ...(worstLate ? { worstLate: true } : {}) });
      t = Math.max(t, got) + minutes;
      tw = Math.max(tw, got) + minutes;
      continue;
    }
    if (item.startAt !== undefined) {
      // 2人が手で決めた時刻に合わせる。最遅の場合も、その時刻に着けるかだけを見る（自分で決めた時刻なので、枠の最後に乗る前提では押し下げない）
      const mine = toMinutes(item.startAt);
      const late = !first && mine < t;
      const worstLate = !first && !late && mine < tw;
      const isPass = item.method === "multi" || item.method === "multiExtra" || item.method === "single";
      const from = Math.floor(mine / 30) * 30;
      out.set(ride.id, {
        at: mine,
        arrive: t,
        end: Math.max(t, mine) + minutes,
        text: isPass ? `${clock(mine)}（自分で決めた時刻。予約する枠 ${clock(from)}〜${clock(from + 60)}）` : `${clock(mine)}（自分で決めた時刻）`,
        manual: true,
        ...(isPass ? { window: { from, to: from + 60 } } : {}),
        ...(late ? { late: true } : {}),
        ...(worstLate ? { worstLate: true } : {}),
      });
      t = Math.max(t, mine) + minutes;
      tw = Math.max(t, Math.max(tw, mine) + minutes);
      continue;
    }
    if (item.method === "meal") {
      const want =
        item.slot === "dinner" || item.slot === "night"
          ? clamp(ceil30(t), 17 * 60 + 30, 19 * 60)
          : item.slot === "lunch" || item.slot === "pm"
            ? clamp(ceil30(t), 11 * 60 + 30, 13 * 60 + 30)
            : // 朝食: その日の最初なら開園前の 8:00 頃、朝イチの後なら終わってすぐ
              first
              ? 8 * 60
              : ceil30(t);
      // 予約の時刻は、最遅の場合でも間に合う時刻に（混む時間を避けた枠より遅くなったら、実際に着ける時刻のまま）
      const at = first ? want : Math.max(want, ceil10(t), ceil10(tw));
      out.set(ride.id, { at, arrive: t, end: at + minutes, text: `${clock(at)}頃` });
      t = at + minutes;
      tw = at + minutes;
      continue;
    }
    if (ride.kind === "night" || ride.kind === "parade" || ride.kind === "show") {
      // 上演時刻はまだ公式のものを取り込めていないので、仮置き（夜のショーは暗くなってから 20:30 頃）。最遅の場合でも間に合う回に
      // 夜のショー: 閉園の時刻に上演するもの（ルミナスなど）は、公式の営業時間が出ていればその日の閉園時刻。なければ仮の時刻（なければ 20:30）
      const closeAt = ride.showAtClose ? hours?.days[day.date]?.[ride.park]?.close : undefined;
      const showAt = closeAt ? toMinutes(closeAt) : ride.showAt ? toMinutes(ride.showAt) : 20 * 60 + 30;
      // 上演時刻が決まっているもの（1日1回・決まった回）は、その時刻に固定。前の予定に押されてずらさず、間に合わなければ知らせる
      if (ride.showOnce || ride.showTimes) {
        const slots = ride.showOnce || closeAt ? [showAt] : (ride.showTimes ?? []).map(toMinutes);
        // 最遅でも間に合う回 → 着く時刻に間に合う回 → 間に合う回がなければ最後の回
        const pick = slots.find((x) => x >= tw) ?? slots.find((x) => x >= t) ?? slots[slots.length - 1] ?? showAt;
        const late = !first && t > pick;
        const worstLate = !first && !late && tw > pick;
        const how = ride.showOnce ? "1日1回の上演" : `1日${slots.length}回の上演（${slots.map(clock).join("・")}）のうち間に合う回`;
        const src = closeAt ? "公式の閉園時刻" : "仮置き。当日アプリで確認";
        out.set(ride.id, {
          at: pick,
          arrive: t,
          end: pick + minutes,
          text: `${clock(pick)}（${how}。${src}）`,
          tentative: true,
          showFixed: true,
          ...(late ? { late: true } : {}),
          ...(worstLate ? { worstLate: true } : {}),
        });
        t = Math.max(t, pick) + minutes;
        tw = Math.max(tw, pick) + minutes;
        continue;
      }
      // 夜のショーと、上演時刻の目安があるショー・パレード（スターライトなど）は、その時刻に合わせる
      const at = ride.kind === "night" || ride.showAt ? Math.max(ceil30(t), showAt, ceil30(tw)) : Math.max(ceil10(t), ceil10(tw));
      const note = closeAt && at === showAt ? "公式の閉園時刻。上演時刻は当日アプリで確認" : "上演時刻は仮置き。当日アプリで確認";
      out.set(ride.id, { at, arrive: t, end: at + minutes, text: `${clock(at)}頃（${note}）`, tentative: true });
      t = at + minutes;
      tw = at + minutes;
      continue;
    }
    // 夜に並ぶもの（Multi Pass を使わない日の人気の乗り物）は、待ちが短くなる 19:00 から（それより早く着いたら、それまで自由時間）
    const best = item.when === "night" ? Math.max(ceil10(t), NIGHT_STANDBY) : ceil10(t);
    if (item.method === "multi" || item.method === "multiExtra" || item.method === "single") {
      // 予約するのは「到着枠」（1時間）。体験を始める目安と、最遅の到着（前の時短パスを枠の最後に乗った場合）の両方が入る枠を選ぶ
      const from = Math.max(Math.floor(best / 30) * 30, Math.ceil((tw - 60) / 30) * 30);
      const at = Math.max(best, from);
      out.set(ride.id, { at, arrive: t, end: at + minutes, text: `${clock(at)}頃（予約する枠 ${clock(from)}〜${clock(from + 60)}）`, window: { from, to: from + 60 } });
      t = at + minutes;
      // 最遅: この枠の最後の時刻に乗った場合
      tw = Math.max(tw, from + 60) + minutes;
    } else {
      // 並ぶ乗り物は、時間帯で待ち時間が変わる（開園直後・夜は短く、昼は長く）
      const ride10 = 10;
      const m = item.method === "standby" && ride.kind === "ride" && ride.lightningLane !== "none" ? ride10 + Math.round(((minutes - ride10) * standbyFactor(best, open)) / 5) * 5 : minutes;
      busy += m - minutes;
      out.set(ride.id, { at: best, arrive: t, end: best + m, text: `${clock(best)}頃` });
      t = best + m;
      tw = Math.max(tw, best) + m;
    }
  }
  return { start, end: t, busy, idle: Math.max(0, t - start - busy), hints: out, official: h !== undefined, lateStart, rest };
}
