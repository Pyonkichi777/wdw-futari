import type { ParkId, Ride } from "../types";
import { dayTimes, clock, type FixedTimes } from "./bookTimes";
import { toMinutes, type HoursFeed } from "./hours";
import type { DayPlan } from "./plan";

/**
 * 閉園時刻のチェック。公式の営業時間（public/hours.json。毎朝の巡回が取り込む。2027年5月分は出発の1〜2ヶ月前に公開）があればその日の閉園、
 * なければ例年の5月の目安（仮）で、閉園の後に始まる予定を知らせる。
 * 夜の延長（Extended Evening Hours）はデラックスリゾートなどの宿泊者だけなので使わない（ポップセンチュリーは対象外）
 */
export const TYPICAL_CLOSE: Readonly<Record<ParkId, string>> = { MK: "22:00", EP: "21:00", HS: "21:00", AK: "19:00" };

export interface ParkClose {
  /** 閉園（分） */
  at: number;
  /** 公式の営業時間か（false = 例年の目安・仮） */
  official: boolean;
}

export function closeOf(hours: HoursFeed | null | undefined, date: string, park: ParkId): ParkClose {
  const h = hours?.days[date]?.[park];
  return h ? { at: toMinutes(h.close), official: true } : { at: toMinutes(TYPICAL_CLOSE[park]), official: false };
}

export interface ClosingIssue {
  rideId: string;
  name: string;
  park: ParkId;
  /** 始まる時刻（分） */
  at: number;
  close: ParkClose;
}

/**
 * 閉園の後に始まる予定。乗り物・グリーティングは閉園の時刻までに並べば乗れるので「始まる時刻 > 閉園」で、
 * ショーは閉園の時刻に始まる花火などがあるので「始まる時刻 > 閉園」で判定する。パークの外の食事は除く
 */
export function closingIssues(day: DayPlan, rideById: (id: string) => Ride | undefined, hours?: HoursFeed | null, fixed?: FixedTimes): ClosingIssue[] {
  const t = dayTimes(day, rideById, hours, fixed);
  return day.items.flatMap((it): ClosingIssue[] => {
    const r = rideById(it.rideId);
    const h = t.hints.get(it.rideId);
    if (!r || !h || r.dining?.inPark === false || r.kind === "walk") return [];
    const close = closeOf(hours, day.date, r.park);
    return h.at > close.at ? [{ rideId: r.id, name: r.nameJa, park: r.park, at: h.at, close }] : [];
  });
}

export const closeText = (c: ParkClose): string => `${clock(c.at)}${c.official ? "" : "（仮）"}`;
