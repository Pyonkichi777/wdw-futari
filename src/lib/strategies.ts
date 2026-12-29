import type { ConsensusItem, Rank, Ride } from "../types";
import { dayTimes } from "./bookTimes";
import { MULTI_PASS_PRICE_EXAMPLE } from "./passCompare";
import { SINGLE_PASS_PRICE_EXAMPLE, multiValue, singleKey, singleValues } from "./passValue";
import { setDayMultiPass, type DayPlan, type Plan, type PlanItem, type Slot } from "./plan";
import { bestMethod } from "./planFixes";
import { rideRanks } from "./popularity";
import { DAY_LIMIT_MINUTES, dayTimeline } from "./timing";
import { RIDES } from "../data/rides";

/**
 * 回り方の案（今の作戦＝並べ替えた後の作戦をもとに、並び順は崩さずに計算する）
 * - now: 今の作戦のまま
 * - full: たっぷり（全日 Multi Pass・Single Pass の対象はすべて買う・朝イチは別の人気の乗り物へ・浮いた時間で合意リストの残りを足す）
 * - balance: バランス（損得の判定で買い得のものだけ買う・浮いた時間で残りを足す）
 * - easy: ゆったり（パスを買わない・Bを外し、1日の合計が約11時間に収まるまで人気の低いAも外す。Sは外さない）
 */
export type StrategyId = "now" | "full" | "balance" | "easy";
export const STRATEGY_IDS: readonly StrategyId[] = ["now", "full", "balance", "easy"];
export const STRATEGY_LABEL: Record<StrategyId, string> = { now: "いまの案", full: "🎢 たっぷり", balance: "⚖️ バランス", easy: "🌿 ゆったり" };

/** 売上税の目安（オーランドのあるオレンジ郡 6.5%。Osceola 郡は 7.5%） */
export const SALES_TAX = 0.065;
/** ゆったり案の1日の合計の目安（分） */
export const EASY_LIMIT_MINUTES = 11 * 60;

export interface DayResult {
  date: string;
  day: DayPlan;
  /** 2人分の時短パスの費用（税抜き、ドル） */
  cost: number;
  multi: boolean;
  singles: string[];
  added: string[];
  removed: string[];
  /** 乗り物・ショー・グリーティングの数（食事は数えない） */
  count: number;
  /** 並ぶ時間の合計（分） */
  wait: number;
  /** 終わる時刻（分） */
  end: number;
  /** 1日の合計（移動・休憩を含む、分） */
  total: number;
}

export interface StrategyResult {
  id: StrategyId;
  days: DayResult[];
  cost: number;
  costTax: number;
  count: number;
  wait: number;
  latestEnd: number;
  longDays: number;
  /** どの日にも入らないS */
  missingS: string[];
}

type ById = (id: string) => Ride | undefined;

const RANK_SORT: Record<Rank, number> = { S: 0, A: 1, B: 2 };
const isCounted = (r: Ride | undefined): boolean => r !== undefined && r.kind !== "dining";

const multiPrice = (plan: Plan, d: DayPlan): number => (plan.prices?.multi?.[d.date] ?? MULTI_PASS_PRICE_EXAMPLE[d.morningPark]) * 2;
const singlePrice = (plan: Plan, date: string, rideId: string): number => (plan.prices?.single?.[singleKey(date, rideId)] ?? SINGLE_PASS_PRICE_EXAMPLE[rideId] ?? 20) * 2;

/** 1日の計算（費用・本数・並ぶ時間・終わる時刻） */
function measure(plan: Plan, d: DayPlan, byId: ById, added: string[], removed: string[]): DayResult {
  const t = dayTimes(d, byId);
  const multi = d.items.some((i) => i.method === "multi" || i.method === "multiExtra");
  const singles = d.items.filter((i) => i.method === "single").map((i) => i.rideId);
  let wait = 0;
  for (const it of d.items) {
    const r = byId(it.rideId);
    const h = t.hints.get(it.rideId);
    if (r?.kind === "ride" && h) wait += Math.max(0, h.end - h.at - 10);
  }
  return {
    date: d.date,
    day: d,
    cost: (multi ? multiPrice(plan, d) : 0) + singles.reduce((s, id) => s + singlePrice(plan, d.date, id), 0),
    multi,
    singles,
    added,
    removed,
    count: d.items.filter((i) => isCounted(byId(i.rideId))).length,
    wait,
    end: t.end,
    total: dayTimeline(d, byId).totalMinutes,
  };
}

const withMethod = (d: DayPlan, rideId: string, f: (i: PlanItem) => PlanItem): DayPlan => ({ ...d, items: d.items.map((i) => (i.rideId === rideId ? f(i) : i)) });
const plain = (i: PlanItem): PlanItem => {
  const { when: _w, ...x } = i;
  return x;
};
const oneDay = (plan: Plan, d: DayPlan): Plan => ({ ...plan, days: [d] });
const setMulti = (plan: Plan, d: DayPlan, on: boolean, byId: ById): DayPlan => setDayMultiPass(oneDay(plan, d), d.date, on, byId).days[0] ?? d;

/** その日の時間の枠の終わりに足す（並び順は崩さない。夕食・夜の予定の前） */
function insert(d: DayPlan, item: PlanItem): DayPlan {
  const order: Slot[] = ["early", "am", "lunch", "pm", "dinner", "night"];
  const k = order.indexOf(item.slot);
  const at = d.items.findIndex((i) => order.indexOf(i.slot) > k);
  const items = at < 0 ? [...d.items, item] : [...d.items.slice(0, at), item, ...d.items.slice(at)];
  return { ...d, items };
}

/** 合意リストの残り（そのパークのもの）を、1日の合計が上限に収まるだけ足す */
function fill(d: DayPlan, consensus: readonly ConsensusItem[], used: Set<string>, excluded: ReadonlySet<string>, ranks: readonly Rank[], byId: ById, limit: number, buySingle: boolean): { day: DayPlan; added: string[] } {
  let day = d;
  const added: string[] = [];
  const cands = consensus
    .filter((c) => ranks.includes(c.rank) && !used.has(c.rideId) && !excluded.has(c.rideId))
    .map((c, k) => ({ c, k, r: byId(c.rideId) }))
    .filter((x): x is { c: ConsensusItem; k: number; r: Ride } => x.r !== undefined && x.r.kind !== "dining" && x.r.park === d.morningPark && !(x.r.kind === "night" && d.eveningPark !== d.morningPark))
    .sort((a, b) => RANK_SORT[a.c.rank] - RANK_SORT[b.c.rank] || a.k - b.k);
  for (const { r } of cands) {
    const slot: Slot = r.kind === "night" ? "night" : "pm";
    const m = bestMethod(r, day, byId);
    const next = insert(day, { rideId: r.id, slot, method: m === "single" && !buySingle ? "standby" : m });
    if (dayTimeline(next, byId).totalMinutes > limit) continue;
    day = next;
    added.push(r.id);
    used.add(r.id);
  }
  return { day, added };
}

/** たっぷり: 朝イチが Single Pass の対象なら Single Pass にして、朝イチを次に人気の乗り物（開園前入園できる S→A）へ */
function freeEarly(d: DayPlan, consensus: readonly ConsensusItem[], used: Set<string>, byId: ById): DayPlan {
  const early = d.items.find((i) => i.method === "early");
  const er = early ? byId(early.rideId) : undefined;
  if (!early || er?.lightningLane !== "single") return d;
  const rank = (id: string): number => RANK_SORT[consensus.find((c) => c.rideId === id)?.rank ?? "B"];
  const pop = (r: Ride): number => rideRanks(r, RIDES).park?.rank ?? 99;
  const inDay = d.items.filter((i) => i.rideId !== early.rideId).flatMap((i) => {
    const r = byId(i.rideId);
    return r && r.kind === "ride" && r.earlyEntry && r.lightningLane !== "single" && rank(r.id) < 2 ? [r] : [];
  });
  const outside = consensus.flatMap((c) => {
    const r = byId(c.rideId);
    return r && !used.has(r.id) && r.park === d.morningPark && r.kind === "ride" && r.earlyEntry && r.lightningLane !== "single" && c.rank !== "B" ? [r] : [];
  });
  const next = [...inDay, ...outside].sort((a, b) => rank(a.id) - rank(b.id) || pop(a) - pop(b))[0];
  if (!next) return d;
  let day = withMethod(d, early.rideId, (i) => ({ ...plain(i), slot: "am", method: "single" }));
  if (day.items.some((i) => i.rideId === next.id)) {
    const moved = day.items.find((i) => i.rideId === next.id)!;
    day = { ...day, items: [{ ...plain(moved), slot: "early", method: "early" }, ...day.items.filter((i) => i.rideId !== next.id)] };
  } else {
    day = { ...day, items: [{ rideId: next.id, slot: "early", method: "early" }, ...day.items] };
    used.add(next.id);
  }
  return day;
}

/** 1つの案を5日分計算する（日の順に、足す候補を使い回さない） */
export function strategy(id: StrategyId, plan: Plan, consensus: readonly ConsensusItem[], byId: ById): StrategyResult {
  const used = new Set(plan.days.flatMap((d) => d.items.map((i) => i.rideId)));
  const excluded = new Set((plan.excluded ?? []).map((e) => e.rideId));
  const rankOf = (rid: string): Rank | undefined => consensus.find((c) => c.rideId === rid)?.rank;
  const days: DayResult[] = plan.days.map((d0) => {
    if (id === "now") return measure(plan, d0, byId, [], []);
    if (id === "full") {
      let d = freeEarly(d0, consensus, used, byId);
      d = setMulti(plan, d, true, byId);
      // Single Pass の対象は、朝イチ以外すべて Single Pass で
      for (const it of d.items) {
        const r = byId(it.rideId);
        if (r?.lightningLane === "single" && it.method !== "early" && it.method !== "single") d = withMethod(d, r.id, (i) => ({ ...plain(i), method: "single" }));
      }
      const f = fill(d, consensus, used, excluded, ["S", "A", "B"], byId, DAY_LIMIT_MINUTES, true);
      return measure(plan, f.day, byId, f.added, []);
    }
    if (id === "balance") {
      const v = multiValue(plan, d0.date, byId);
      let d = setMulti(plan, d0, v?.verdict === "buy", byId);
      for (const x of singleValues(oneDay(plan, d0), byId)) {
        if (x.value.verdict === "early") continue;
        const buy = x.value.verdict === "buy";
        d = withMethod(d, x.ride.id, (i) => (buy ? { ...plain(i), method: "single" } : i.method === "single" ? { ...plain(i), method: "standby" } : i));
      }
      const f = fill(d, consensus, used, excluded, ["S", "A", "B"], byId, DAY_LIMIT_MINUTES, false);
      return measure(plan, f.day, byId, f.added, []);
    }
    // easy: パスを買わない・Bを外す・11時間を超えたら人気の低いAから外す（S・食事・自分で入れたもの・時刻の決まったショーは外さない）
    let d = setMulti(plan, d0, false, byId);
    d = { ...d, items: d.items.map((i) => (i.method === "single" ? { ...plain(i), method: "standby" } : i)) };
    const removed: string[] = [];
    const removable = (i: PlanItem): boolean => {
      const r = byId(i.rideId);
      return r !== undefined && r.kind !== "dining" && i.method !== "meal" && i.method !== "early" && !i.forced && !(r.showOnce || r.showTimes);
    };
    for (const it of d.items.filter((i) => removable(i) && rankOf(i.rideId) !== "S" && rankOf(i.rideId) !== "A")) removed.push(it.rideId);
    d = { ...d, items: d.items.filter((i) => !removed.includes(i.rideId)) };
    const aSorted = d.items
      .filter((i) => removable(i) && rankOf(i.rideId) === "A")
      .map((i) => ({ i, r: byId(i.rideId)! }))
      .sort((a, b) => (a.r.kind === "ride" ? 0 : 1) - (b.r.kind === "ride" ? 0 : 1) || (rideRanks(b.r, RIDES).park?.rank ?? 99) - (rideRanks(a.r, RIDES).park?.rank ?? 99));
    for (const { i } of aSorted) {
      if (dayTimeline(d, byId).totalMinutes <= EASY_LIMIT_MINUTES) break;
      removed.push(i.rideId);
      d = { ...d, items: d.items.filter((x) => x.rideId !== i.rideId) };
    }
    return measure(plan, d, byId, [], removed);
  });
  return summarize(id, days, consensus);
}

/** 日ごとの結果から合計を出す（日ごとに案を混ぜたときにも使う） */
export function summarize(id: StrategyId, days: DayResult[], consensus: readonly ConsensusItem[]): StrategyResult {
  const cost = days.reduce((s, d) => s + d.cost, 0);
  const inAny = new Set(days.flatMap((d) => d.day.items.map((i) => i.rideId)));
  return {
    id,
    days,
    cost,
    costTax: Math.round(cost * (1 + SALES_TAX)),
    count: days.reduce((s, d) => s + d.count, 0),
    wait: days.reduce((s, d) => s + d.wait, 0),
    latestEnd: Math.max(0, ...days.map((d) => d.end)),
    longDays: days.filter((d) => d.total > DAY_LIMIT_MINUTES).length,
    missingS: consensus.filter((c) => c.rank === "S" && !inAny.has(c.rideId)).map((c) => c.rideId),
  };
}

export const allStrategies = (plan: Plan, consensus: readonly ConsensusItem[], byId: ById): Record<StrategyId, StrategyResult> =>
  Object.fromEntries(STRATEGY_IDS.map((id) => [id, strategy(id, plan, consensus, byId)])) as Record<StrategyId, StrategyResult>;

/**
 * 日ごとに選んだ案を作戦に当てる（並び順は崩さない）。外した予定は「外したもの」に入れる。
 * Single Pass を買わない乗り物は skipSingle に入れ、組み直しても並ぶにする
 */
export function applyStrategies(plan: Plan, picks: Record<string, DayResult>, by: Plan["updatedBy"]): Plan {
  const at = Date.now();
  const removedItems = plan.days.flatMap((d) => {
    const r = picks[d.date];
    if (!r) return [];
    const keep = new Set(r.day.items.map((i) => i.rideId));
    return d.items.filter((i) => !keep.has(i.rideId)).map((i) => ({ ...i, date: d.date, by, at }));
  });
  const days = plan.days.map((d) => {
    const r = picks[d.date];
    if (!r) return d;
    const { multiPass: _m, ...base } = r.day;
    return r.multi ? { ...base, multiPass: true as const } : base;
  });
  const skip = new Set(plan.skipSingle ?? []);
  for (const d of days)
    for (const it of d.items) {
      if (it.method === "single") skip.delete(it.rideId);
      else if (it.method !== "early" && RIDES.find((x) => x.id === it.rideId)?.lightningLane === "single") skip.add(it.rideId);
    }
  const added = new Set(days.flatMap((d) => d.items.map((i) => i.rideId)));
  const excluded = [...(plan.excluded ?? []).filter((e) => !added.has(e.rideId) && !removedItems.some((x) => x.rideId === e.rideId)), ...removedItems];
  const { skipSingle: _s, excluded: _e, ...rest } = plan;
  return { ...rest, days, ...(skip.size > 0 ? { skipSingle: [...skip] } : {}), ...(excluded.length > 0 ? { excluded } : {}) };
}
