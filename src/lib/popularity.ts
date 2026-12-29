import { REVIEWS } from "../data/reviews";
import type { ParkId, Ride } from "../types";
import { scoreOf } from "./reviewScore";

/**
 * パークごとの乗り物の人気ランキング。待ち時間の実データ（TouringPlans など）は使わず、次の順で並べる:
 * 1. ディズニー公式の時短パスの区分（人気が高いほど高い区分になる）: Single Pass専用 → Multi Pass人気グループ → Multi Pass → 時短パスなし
 * 2. 口コミの件数（多いほど乗る人が多い）
 * 3. 口コミの★
 */
export interface PopularEntry {
  rank: number;
  ride: Ride;
  /** 区分の表示（例: 「Single Pass専用」） */
  tier: string;
  /** 口コミの表示（例: 「★4.8・1,973件」）。なければ null */
  review: string | null;
}

const tierOf = (r: Ride): { score: number; label: string } => {
  if (r.lightningLane === "single") return { score: 3, label: "Single Pass専用" };
  if (r.lightningLane === "multi" && r.multiPassTier === 1 && r.park !== "AK") return { score: 2, label: "Multi Pass ティア1" };
  if (r.lightningLane === "multi") return { score: 1, label: r.park === "AK" ? "Multi Pass（ティアなし）" : "Multi Pass ティア2" };
  return { score: 0, label: "時短パスなし" };
};

export function popularRanking(rides: readonly Ride[], park: ParkId, limit = 10): PopularEntry[] {
  return rides
    .filter((r) => r.park === park && r.kind === "ride")
    .map((r) => {
      const rv = REVIEWS[r.id];
      const sc = rv ? scoreOf(rv) : null;
      return { r, tier: tierOf(r), count: rv?.count ?? 0, rating: sc?.rating ?? 0 };
    })
    .sort((a, b) => b.tier.score - a.tier.score || b.count - a.count || b.rating - a.rating || a.r.nameJa.localeCompare(b.r.nameJa, "ja"))
    .slice(0, limit)
    .map((x, i) => ({
      rank: i + 1,
      ride: x.r,
      tier: x.tier.label,
      review: x.rating > 0 ? `★${x.rating.toFixed(1)}・${x.count.toLocaleString("en-US")}件` : null,
    }));
}

/** 乗り物ごとのランキング情報: パークの人気の順位（乗り物の中で）・「乗らなかったら後悔するTOP10」・口コミ */
export interface RideRanks {
  park: { rank: number; total: number } | null;
  top10: number | null;
  review: string | null;
}

export function rideRanks(ride: Ride, rides: readonly Ride[]): RideRanks {
  const all = ride.kind === "ride" ? popularRanking(rides, ride.park, Infinity) : [];
  const hit = all.find((e) => e.ride.id === ride.id);
  const rv = REVIEWS[ride.id];
  const sc = rv ? scoreOf(rv) : null;
  return {
    park: hit ? { rank: hit.rank, total: all.length } : null,
    top10: ride.top10 ?? null,
    review: sc?.rating ? `★${sc.rating.toFixed(1)}（${(rv?.count ?? 0).toLocaleString("en-US")}件）` : null,
  };
}
