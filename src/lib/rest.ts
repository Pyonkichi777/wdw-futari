import type { ParkId } from "../types";
import type { DayPlan } from "./plan";

/**
 * 日ごとの休憩（2026-12-27 Toshi決定: 毎日休む）。
 * - hotel: 昼にパークを出てホテル（ポップセンチュリー）で休む。away はパークを離れる時間（往復の移動も含む。2/3/4時間から選ぶ）
 * - indoor: マジックキングダムの日だけ選べる。パークの中の涼しい屋内ショーやレストランで約1時間休む
 * - none: 休憩なし
 */
export type RestSetting = { mode: "hotel"; away: RestAway } | { mode: "indoor" } | { mode: "none" };
export type RestAway = 120 | 180 | 240;
export const REST_AWAY_OPTIONS: readonly RestAway[] = [120, 180, 240];

/** 何も選んでいない日は、ホテルで3時間 */
export const DEFAULT_REST: RestSetting = { mode: "hotel", away: 180 };
/** パークの中で休む長さ（分） */
export const INDOOR_REST_MINUTES = 60;
/** パークの奥から出口（入口から乗り場）まで歩く時間（片道・分）。ホテルにいられる時間の計算に使う */
export const GATE_WALK_MINUTES = 10;
/** 休憩を始めるのは早くてもこの時刻から（分。午前の予定が早く終わった日は、それまで午前の自由時間） */
export const REST_EARLIEST = 12 * 60;
/** ホテルにいられる時間がこれより短いと🟡（分） */
export const SHORT_STAY_MINUTES = 60;

/** 屋内で休めるのはマジックキングダムの日だけ（パレードの後にホテルへ戻るか、パークの中で休むかを選ぶ） */
export const canRestIndoor = (park: ParkId): boolean => park === "MK";

/** その日の休憩（選んでいなければ初期値。マジックキングダム以外の日の「屋内」はホテルに読み替える） */
export function restOf(day: Pick<DayPlan, "rest" | "morningPark">): RestSetting {
  const r = day.rest ?? DEFAULT_REST;
  return r.mode === "indoor" && !canRestIndoor(day.morningPark) ? DEFAULT_REST : r;
}

/** 休憩の分だけ、1日に入れる乗り物・ショーの目安を減らす（休憩なし10件、屋内9件、ホテル2時間9・3時間8・4時間7件） */
export function dayCapacity(rest: RestSetting): number {
  if (rest.mode === "none") return 10;
  if (rest.mode === "indoor") return 9;
  return 10 - (rest.away / 60 - 1);
}

export const restLabel = (r: RestSetting): string =>
  r.mode === "none" ? "休憩なし" : r.mode === "indoor" ? "パークの中の屋内で休む（約1時間）" : `ホテルで休む（パークを離れる ${r.away / 60}時間）`;

export function isRestSetting(v: unknown): v is RestSetting {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Record<string, unknown>;
  if (r.mode === "none" || r.mode === "indoor") return true;
  return r.mode === "hotel" && (REST_AWAY_OPTIONS as readonly unknown[]).includes(r.away);
}
