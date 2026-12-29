import { useState } from "react";
import { PARKS } from "../data/parks";
import { RIDES } from "../data/rides";
import { REVIEWS_AS_OF } from "../data/reviews";
import type { Plan } from "../lib/plan";
import { popularRanking } from "../lib/popularity";
import type { ParkId } from "../types";

/** パークごとの乗り物の人気ランキング（図鑑の上）。押すと図鑑のそのカードへ */
export function PopularRanking({ park, plan, onPick }: { park: ParkId | "ALL"; plan: Plan; onPick: (rideId: string, park: ParkId) => void }) {
  const [tab, setTab] = useState<ParkId>("MK");
  const shown: ParkId = park === "ALL" ? tab : park;
  const inPlan = new Set(plan.days.flatMap((d) => d.items.map((i) => i.rideId)));
  const list = popularRanking(RIDES, shown);
  return (
    <details className="popular" open>
      <summary>🏆 パークごとの人気ランキング（乗り物）</summary>
      {park === "ALL" && (
        <div className="popular-tabs" role="tablist">
          {PARKS.map((p) => (
            <button key={p.id} role="tab" aria-selected={tab === p.id} className={tab === p.id ? `pt on park-${p.id}` : `pt park-${p.id}`} onClick={() => setTab(p.id)}>
              {p.nameJa}
            </button>
          ))}
        </div>
      )}
      <ol className="popular-list">
        {list.map((e) => (
          <li key={e.ride.id}>
            <button onClick={() => onPick(e.ride.id, shown)}>
              <span className={`pr-rank r${Math.min(e.rank, 4)}`}>{e.rank}</span>
              <span className="pr-main">
                <span className="pr-name">
                  {e.ride.nameJa}
                  {inPlan.has(e.ride.id) && <span className="pr-in">🗺 作戦に入っている</span>}
                </span>
                <span className="pr-sub">
                  {e.tier}
                  {e.review && ` ・ 口コミ${e.review}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <small className="note">
        順位の決め方: ①ディズニー公式の時短パスの区分（人気が高いものほど Single Pass専用・Multi Pass ティア1（人気グループ）になる）→ ②口コミの件数（乗る人の多さ）→ ③口コミの★。口コミは TripAdvisor（{REVIEWS_AS_OF}集計）。実際の待ち時間のデータではありません。
      </small>
    </details>
  );
}
