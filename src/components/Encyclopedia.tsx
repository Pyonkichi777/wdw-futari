import { useState } from "react";
import { DATA_AS_OF, RIDES } from "../data/rides";
import { MiniCard } from "./MiniCard";
import { voteLabel } from "../lib/consensus";
import { applyFilters } from "../lib/listFilters";
import type { Votes } from "../types";
import type { Method, Plan, Slot } from "../lib/plan";
import { PlanAdd } from "./PlanAdd";
import { PopularRanking } from "./PopularRanking";
import { LlStatusNote } from "./LlStatusNote";
import { RideCard } from "./RideCard";
import { useRideFocus, type RideFocus } from "./useRideFocus";
import { ListFilterBar } from "./ListFilterBar";
import { useListFilters } from "./useListFilters";

interface Props {
  /** 自分の投票（リンクの文言に今の回答を出す） */
  myVotes: Votes;
  focus: RideFocus | null;
  onGoVote: (rideId: string) => void;
  /** 作戦（図鑑から好きな日に入れる） */
  plan: Plan;
  onAddToPlan: (rideId: string, to: { date: string; slot: Slot; method: Method }) => void;
  onGoPlan: (date: string) => void;
}

/** A1 アトラクション図鑑 */
export function Encyclopedia({ myVotes, focus, onGoVote, plan, onAddToPlan, onGoPlan }: Props) {
  const [filters, setFilters] = useListFilters("zukan");
  const lit = useRideFocus(focus);
  const { base, rides } = applyFilters(RIDES, filters, myVotes, focus?.rideId);
  // 一覧は1〜2行の小さなカード。押すと詳しいカードが開く（飛んできたカードは開いておく）
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (id: string): void =>
    setOpened((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const inPlan = new Set(plan.days.flatMap((d) => d.items.map((i) => i.rideId)));
  return (
    <section>
      <h2>アトラクション図鑑</h2>
      <details className="about">
        <summary>この図鑑について</summary>
        <p className="note">
        4パークの乗り物・ショー・パレード・夜のショー・散策路・キャラクターグリーティング・キャラクターダイニングの全{RIDES.length}件。身長制限・時短パス・開園前入園は{DATA_AS_OF}に公式サイトで確認した内容で、出発1ヶ月前に再確認します。
        </p>
        <LlStatusNote />
      </details>
      <ListFilterBar filters={filters} onChange={setFilters} base={base} myVotes={myVotes} />
      <PopularRanking
        park={filters.park}
        plan={plan}
        onPick={(id) => {
          setOpened((cur) => new Set([...cur, id]));
          // 図鑑のそのカードへ（今の絞り込みで出ていなければ、絞り込みを外す）
          const go = (): void => document.getElementById(`ride-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          if (document.getElementById(`ride-${id}`)) go();
          else {
            setFilters({ ...filters, kind: "ALL", features: [], statuses: [], q: "" });
            setTimeout(go, 100);
          }
        }}
      />
      <p className="count">{rides.length}件を表示</p>
      <div className="list">
        {rides.map((r) => {
          const mine = myVotes[r.id];
          if (!opened.has(r.id) && focus?.rideId !== r.id) {
            return <MiniCard key={r.id} ride={r} vote={mine ? voteLabel(r, mine) : null} inPlan={inPlan.has(r.id)} onOpen={() => toggle(r.id)} />;
          }
          return (
          <div key={r.id} className="card-open">
          <button className="mini card-close" onClick={() => toggle(r.id)}>
            ▲ 小さくする
          </button>
          <RideCard
            ride={r}
            detail
            lit={lit === r.id}
            jump={{
              label: mine ? `⭐ 投票済み「${voteLabel(r, mine)}」を変える` : "⭐ これに投票する",
              onClick: () => onGoVote(r.id),
            }}
          >
            <PlanAdd ride={r} plan={plan} onAdd={(to) => onAddToPlan(r.id, to)} onGoPlan={onGoPlan} />
          </RideCard>
          </div>
          );
        })}
        {rides.length === 0 && <p className="empty">この条件に当てはまるものはありません。</p>}
      </div>
    </section>
  );
}
