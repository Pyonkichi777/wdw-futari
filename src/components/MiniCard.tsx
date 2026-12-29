import { parkName } from "../data/parks";
import { RIDES } from "../data/rides";
import { llLabel } from "../lib/lightningLane";
import { rideRanks } from "../lib/popularity";
import type { Ride } from "../types";

const KIND_ICON: Record<Ride["kind"], string> = { ride: "🎢", show: "🎭", parade: "🎉", night: "🎆", walk: "🚶", greet: "🐭", dining: "🍽" };

/** 図鑑の一覧の小さなカード（名前・パーク・時短パス・人気の順位・自分の投票）。押すと詳しいカードが開く */
export function MiniCard({ ride, vote, inPlan, onOpen }: { ride: Ride; vote: string | null; inPlan: boolean; onOpen: () => void }) {
  const rk = rideRanks(ride, RIDES);
  return (
    <button id={`ride-${ride.id}`} className={`mini-card park-${ride.park}`} onClick={onOpen} aria-label={`${ride.nameJa}の詳しい説明を開く`}>
      <span className="mc-icon" aria-hidden="true">
        {KIND_ICON[ride.kind]}
      </span>
      <span className="mc-main">
        <span className="mc-name">{ride.nameJa}</span>
        <span className="mc-sub">
          {ride.dining && !ride.dining.inPark ? "ホテル・ディズニースプリングス" : parkName(ride.park)}
          {ride.kind !== "dining" && ride.kind !== "greet" && ride.kind !== "walk" && ` ・ ${llLabel(ride)}`}
          {rk.park && ` ・ 🏆${rk.park.rank}位`}
          {rk.top10 !== null && ` ・ 後悔TOP${rk.top10}`}
        </span>
        {(vote || inPlan) && (
          <span className="mc-tags">
            {vote && <span className="mc-vote">あなた: {vote}</span>}
            {inPlan && <span className="mc-plan">🗺 作戦に入っている</span>}
          </span>
        )}
      </span>
      <span className="mc-go" aria-hidden="true">
        ›
      </span>
    </button>
  );
}
