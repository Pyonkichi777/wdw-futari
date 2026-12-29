import { useMemo, useState } from "react";
import { rideById } from "../data/rides";
import { parkName } from "../data/parks";
import { clock } from "../lib/bookTimes";
import type { Plan } from "../lib/plan";
import { STRATEGY_IDS, STRATEGY_LABEL, SALES_TAX, allStrategies, summarize, type DayResult, type StrategyId, type StrategyResult } from "../lib/strategies";
import { hoursText } from "../lib/timing";
import type { ConsensusItem } from "../types";

const STRATEGY_ICON: Record<StrategyId, string> = { now: "📍", full: "🎢", balance: "⚖️", easy: "🌿" };
const STRATEGY_SHORT: Record<StrategyId, string> = { now: "いま", full: "たっぷり", balance: "バランス", easy: "ゆったり" };
const md = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const names = (ids: readonly string[]): string => ids.map((id) => rideById(id)?.nameJa ?? id).join("・");

/**
 * 回り方の案と見積もり: 今の作戦（並べ替えた後のまま）をもとに、たっぷり・バランス・ゆったりの3案を計算して比べる。
 * 日ごとに案を混ぜられる。「この案にする」で並び順は崩さずに当てる
 */
export function StrategyPanel({ plan, consensus, onApply }: { plan: Plan; consensus: readonly ConsensusItem[]; onApply: (picks: Record<string, DayResult>, label: string) => void }) {
  const all = useMemo(() => allStrategies(plan, consensus, rideById), [plan, consensus]);
  const [mix, setMix] = useState<Record<string, StrategyId>>({});
  const chosen = (date: string): StrategyId => mix[date] ?? "now";
  const mixed: StrategyResult = summarize(
    "now",
    plan.days.map((d) => all[chosen(d.date)].days.find((x) => x.date === d.date)!),
    consensus,
  );
  const now = all.now;
  const diff = (s: StrategyResult): string => {
    const dc = s.costTax - now.costTax;
    const dn = s.count - now.count;
    const dw = now.wait - s.wait;
    if (s.id === "now") return "—";
    const parts = [dc === 0 ? "±$0" : `${dc > 0 ? "+" : "−"}$${Math.abs(dc)}`];
    if (dn > 0 && dc > 0) parts.push(`$${Math.round(dc / dn)}/本`);
    if (dw > 0 && dc > 0) parts.push(`$${Math.round(dc / (dw / 60))}/時`);
    return parts.join(" ");
  };
  const apply = (id: StrategyId | "mix"): void => {
    const picks: Record<string, DayResult> = {};
    for (const d of plan.days) picks[d.date] = (id === "mix" ? all[chosen(d.date)] : all[id]).days.find((x) => x.date === d.date)!;
    onApply(picks, id === "mix" ? "日ごとに選んだ組み合わせ" : STRATEGY_LABEL[id]);
  };
  // 表は狭い画面に4案を並べるので、見出しと数字は短く（くわしくは ⓘ と日ごとの内訳）
  const rows: { label: string; v: (s: StrategyResult) => string }[] = [
    { label: "💰 税込", v: (s) => `$${s.costTax}` },
    { label: "🎢 本数", v: (s) => `${s.count}` },
    { label: "⏳ 並ぶ", v: (s) => clock(s.wait) },
    { label: "🏨 最遅", v: (s) => clock(s.latestEnd) },
    { label: "🧭 長い日", v: (s) => (s.longDays > 0 ? `🟡${s.longDays}` : "—") },
    { label: "⭐ S欠け", v: (s) => (s.missingS.length > 0 ? `🔴${s.missingS.length}` : "—") },
    { label: "いまとの差", v: diff },
  ];
  return (
    <div className="plan-day strategy-panel">
      <h4>💰 回り方の案と見積もり</h4>
      <div className="st-table-wrap">
        <table className="st-table">
          <thead>
            <tr>
              <th />
              {STRATEGY_IDS.map((id) => (
                <th key={id}>
                  <span className="st-icon">{STRATEGY_ICON[id]}</span>
                  {STRATEGY_SHORT[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <th>{r.label}</th>
                {STRATEGY_IDS.map((id) => (
                  <td key={id}>{r.v(all[id])}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th />
              {STRATEGY_IDS.map((id) => (
                <td key={id}>
                  {id !== "now" && (
                    <button className="mini" onClick={() => apply(id)} aria-label={`${STRATEGY_LABEL[id]}の案にする`}>
                      これに
                    </button>
                  )}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <details className="st-days">
        <summary>日ごとの内訳・日ごとに案を選ぶ</summary>
        <ul>
          {plan.days.map((d) => {
            const pick = chosen(d.date);
            const r = all[pick].days.find((x) => x.date === d.date)!;
            return (
              <li key={d.date}>
                <div className="st-day-head">
                  <strong>
                    {md(d.date)} {parkName(d.morningPark)}
                  </strong>
                  <select value={pick} onChange={(e) => setMix({ ...mix, [d.date]: e.target.value as StrategyId })} aria-label={`${md(d.date)}の案`}>
                    {STRATEGY_IDS.map((id) => (
                      <option key={id} value={id}>
                        {STRATEGY_LABEL[id]}（${Math.round(all[id].days.find((x) => x.date === d.date)!.cost * (1 + SALES_TAX))}・{all[id].days.find((x) => x.date === d.date)!.count}本）
                      </option>
                    ))}
                  </select>
                </div>
                <small>
                  {r.count > 0 ? `${r.count}本・並ぶ${hoursText(r.wait).replace("約", "")}・〜${clock(r.end)}` : "予定なし"}
                  {r.multi && "・Multi Pass"}
                  {r.singles.length > 0 && `・Single Pass ${names(r.singles)}`}
                  {r.added.length > 0 && `・＋${names(r.added)}`}
                  {r.removed.length > 0 && `・−${names(r.removed)}`}
                </small>
              </li>
            );
          })}
        </ul>
        <p className="st-mix">
          選んだ組み合わせ: <strong>${mixed.costTax}</strong>（税込み目安）・{mixed.count}本・並ぶ{hoursText(mixed.wait).replace("約", "")}
        </p>
        <button className="mini primary" onClick={() => apply("mix")}>
          この組み合わせにする
        </button>
      </details>

      <details className="info-tip">
        <summary>ⓘ 説明</summary>
        <div className="note">
          表の見方: 税込＝2人分の時短パスの費用（税込みの目安）、本数＝乗り物・ショー・グリーティングの数、並ぶ＝並ぶ時間の合計（時間:分）、最遅＝いちばん遅くホテルに着く日の時刻、長い日＝1日の合計が13時間を超える日の数、S欠け＝どの日にも入らないSの数、いまとの差＝いまの案との費用の差と、1本・並ぶ時間1時間あたりの値段。
          今の作戦（並べ替えた後のまま）をもとに計算します。🎢 たっぷり＝全日 Multi Pass と Single Pass の対象をすべて買い（朝イチは別の人気の乗り物へ）、浮いた時間で合意リストの残りを足す。⚖️ バランス＝損得の判定（基準: 2人で1時間あたりの値段）で買い得のものだけ買い、浮いた時間で残りを足す。🌿 ゆったり＝パスを買わず、Bを外し、1日の合計が約11時間を超える日は人気の低いAから外す（Sは外さない）。費用は2人分で、入れた値段か2026年の例に売上税 約{Math.round(SALES_TAX * 1000) / 10}%を足した目安（地域によって7.5%）。「この案にする」は並び順を崩さずに当て、当てる前の作戦は「💾 保存」に自動で残します。外した予定は「外したもの」から戻せます。
        </div>
      </details>
    </div>
  );
}
