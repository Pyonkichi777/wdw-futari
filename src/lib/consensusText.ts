import { MEAL_LABEL } from "../data/dining";
import { parkName } from "../data/parks";
import type { Consensus, Rank, Ride } from "../types";
import { voteLabel, type Candidate } from "./consensus";
import { suggestMeal, type AllMeals } from "./meals";
import { PERSON_LABEL } from "./store";

const RANK_TITLE: Record<Rank, string> = { S: "S 何があっても乗る・行く", A: "A なるべく乗る", B: "B 乗れたら乗る" };

const votesOf = (c: Candidate | undefined): string =>
  c ? `${PERSON_LABEL.toshi}: ${voteLabel(c.ride, c.toshi)} ／ ${PERSON_LABEL.tsuma}: ${voteLabel(c.ride, c.tsuma)}` : "投票なし";

/**
 * 合意リストを文字だけで書き出す（ほかのリストとの照合や、Claude に貼って相談する用）。
 * ランク（S・A・B）ごとの順番・パーク・2人の投票・レストランの時間帯と、リストに入っていない候補
 */
export function consensusToText(consensus: Consensus, candidates: readonly Candidate[], meals: AllMeals, rideById: (id: string) => Ride | undefined, now: Date): string {
  const byId = new Map(candidates.map((c) => [c.ride.id, c]));
  const lines: string[] = [];
  lines.push("ぞうたん Disney Tour 合意リストの書き出し");
  lines.push(`書き出した日時: ${now.toLocaleString("ja-JP")}（これより後の変更は入っていません）`);
  lines.push(`状態: ${consensus.confirmed ? "2人で確定済み" : "まだ確定していない"}`);
  for (const rank of ["S", "A", "B"] as const) {
    const group = consensus.items.filter((it) => it.rank === rank);
    lines.push("");
    lines.push(`■ ${RANK_TITLE[rank]}（${group.length}件）`);
    if (group.length === 0) lines.push("  なし");
    group.forEach((it, i) => {
      const r = rideById(it.rideId);
      if (!r) {
        lines.push(`  ${i + 1}. （図鑑にない項目: ${it.rideId}）`);
        return;
      }
      const meal = r.dining ? (it.meal ?? suggestMeal(r, meals)?.meal) : undefined;
      const mealText = meal ? `　🍽 ${MEAL_LABEL[meal]}${it.meal === undefined ? "（おすすめ）" : ""}` : "";
      lines.push(`  ${i + 1}. ${r.nameJa}［${parkName(r.park)}］　${votesOf(byId.get(r.id))}${mealText}`);
    });
  }
  const listed = new Set(consensus.items.map((it) => it.rideId));
  const notListed = candidates.filter((c) => !listed.has(c.ride.id));
  lines.push("");
  lines.push(`■ リストに入っていない候補（${notListed.length}件。2人とも「乗らない」は含まない）`);
  if (notListed.length === 0) lines.push("  なし");
  for (const c of notListed) lines.push(`  ・${c.ride.nameJa}［${parkName(c.ride.park)}］　${votesOf(c)}`);
  return lines.join("\n");
}
