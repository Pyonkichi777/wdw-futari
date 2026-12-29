import type { Ride } from "../types";

/** 時短パス（Lightning Lane）の対象を公式サイトで最後に確認した日 */
export const LL_VERIFIED_AT = "2026-12-29";

export type LlKind = "singleOnly" | "multiTier1" | "multi" | "none";

/** 乗り物ごとの時短パスの区分 */
export function llKind(r: Ride): LlKind {
  if (r.lightningLane === "single") return "singleOnly";
  if (r.lightningLane === "multi") return r.multiPassTier === 1 && r.park !== "AK" ? "multiTier1" : "multi";
  return "none";
}

/**
 * 乗り物ごとの時短パスの区分の表示。Multi Pass はティア（グループ）まで出す:
 * ティア1＝人気グループ（事前予約の3本のうち1日1本まで）、ティア2＝そのほか。アニマルキングダムはティアの分けがない
 */
export function llLabel(r: Ride): string {
  if (r.lightningLane === "single") return "Single Pass専用";
  if (r.lightningLane === "multi") {
    if (r.park === "AK") return "Multi Pass（ティアなし）";
    return r.multiPassTier === 1 ? "Multi Pass ティア1" : "Multi Pass ティア2";
  }
  return "時短パスなし";
}

/** 1行の予定に添える短い印（SP・MP T1・MP T2・MP）。時短パスがなければ null */
export function llMark(r: Ride): string | null {
  if (r.lightningLane === "single") return "SP";
  if (r.lightningLane === "multi") return r.park === "AK" ? "MP" : r.multiPassTier === 1 ? "MP T1" : "MP T2";
  return null;
}

export const LL_SHORT: Record<LlKind, string> = {
  singleOnly: "Single Pass専用",
  multiTier1: "Multi Pass ティア1（人気）",
  multi: "Multi Pass ティア2（アニマルキングダムはティアなし）",
  none: "時短パスなし",
};

export const LL_LONG: Record<LlKind, string> = {
  singleOnly: "Single Pass専用（1本ずつ有料で買う。Multi Passでは乗れない）",
  multiTier1: "Multi Pass ティア1（人気グループ：事前予約の3本のうち1日1本まで）",
  multi: "Multi Passで乗れる",
  none: "時短パスなし（並ぶだけ）",
};
