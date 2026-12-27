import { ITINERARY, TRIP, type TripDayKind } from "../data/trip";
import type { ParkId } from "../types";
import { bookingOpensAt, lightningLaneOpensAt } from "./dining";
import type { DayPlan } from "./plan";

export const PARK_ICON: Record<ParkId, string> = { MK: "🏰", EP: "🌐", HS: "🎬", AK: "🦁" };
export const PARK_TINY: Record<ParkId, string> = { MK: "マジック", EP: "エプコット", HS: "スタジオ", AK: "アニマル" };

/** 全体スケジュールの1日分のマス */
export interface ScheduleTile {
  iso: string;
  /** "4/28" */
  md: string;
  /** "水" */
  wd: string;
  kind: TripDayKind;
  area: string;
  icon: string;
  /** マスの見出し（パークの日は作戦のパーク。例: "アニマル → エプコット"） */
  title: string;
  /** 小さい補足（パークの日は予定の件数、それ以外は泊まる場所） */
  sub: string;
  /** パークの日: 朝のパーク（色分けに使う） */
  park?: ParkId;
  /** 作戦の日ごとのカードへ飛べるか */
  jump: boolean;
}

const WD = ["日", "月", "火", "水", "木", "金", "土"];

/** 旅程と作戦から、全体スケジュールのマスを作る（パークの日は作戦のパークと予定の数を出す） */
export function scheduleTiles(days: readonly DayPlan[]): ScheduleTile[] {
  return ITINERARY.map((d) => {
    const md = `${Number(d.iso.slice(5, 7))}/${Number(d.iso.slice(8, 10))}`;
    const wd = WD[new Date(`${d.iso}T12:00:00Z`).getUTCDay()] ?? "";
    const base = { iso: d.iso, md, wd, kind: d.kind, area: d.area };
    const plan = d.park ? days.find((x) => x.date === d.iso) : undefined;
    if (d.park && plan) {
      const hop = plan.eveningPark !== plan.morningPark;
      return {
        ...base,
        icon: PARK_ICON[plan.morningPark],
        title: hop ? `${PARK_TINY[plan.morningPark]} → ${PARK_TINY[plan.eveningPark]}` : PARK_TINY[plan.morningPark],
        sub: `予定 ${plan.items.length}件`,
        park: plan.morningPark,
        jump: true,
      };
    }
    return { ...base, icon: d.icon, title: d.park ? "パーク" : d.short, sub: d.stayShort ? `🛏 ${d.stayShort}` : d.kind === "home" ? "おかえり" : "機内", jump: false };
  });
}

/** 続いて同じ場所にいる日のまとまり（見出しの帯に使う） */
export function areaRuns(tiles: readonly ScheduleTile[]): { area: string; span: number }[] {
  const runs: { area: string; span: number }[] = [];
  for (const t of tiles) {
    const last = runs[runs.length - 1];
    if (last && last.area === t.area) last.span += 1;
    else runs.push({ area: t.area, span: 1 });
  }
  return runs;
}

export interface Milestone {
  label: string;
  at: Date;
  /** あと何日（日本時間の日付で数える。当日は0、過ぎたら負） */
  daysLeft: number;
}

const DAY = 86_400_000;
const JST = 9 * 3_600_000;
const jstDay = (t: number): number => Math.floor((t + JST) / DAY);

/** 出発までの大事な日（予約の開始と出発）。古い順 */
export function milestones(now: Date): Milestone[] {
  const list = [
    { label: "食事の予約", at: bookingOpensAt(TRIP.checkIn) },
    { label: "ロッジの食事の予約", at: bookingOpensAt(TRIP.lodgeCheckIn) },
    { label: "時短パスの予約", at: lightningLaneOpensAt(TRIP.checkIn) },
    // 出発日は時刻を持たないので、日本時間のその日の0時とする
    { label: "日本出発", at: new Date(Date.parse(`${TRIP.departJapan}T00:00:00+09:00`)) },
  ];
  return list.map((m) => ({ ...m, daysLeft: jstDay(m.at.getTime()) - jstDay(now.getTime()) })).sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** 旅の何日目か（日本出発日=1日目）。旅の前後は null */
export function tripDayNumber(isoToday: string): number | null {
  const i = ITINERARY.findIndex((d) => d.iso === isoToday);
  return i >= 0 ? i + 1 : null;
}
