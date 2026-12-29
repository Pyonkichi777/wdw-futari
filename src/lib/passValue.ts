import type { Ride } from "../types";
import { dayTimes } from "./bookTimes";
import { MULTI_PASS_PRICE_EXAMPLE, multiPassDiff } from "./passCompare";
import { setDayMultiPass, type DayPlan, type Plan, type PlanItem } from "./plan";
import { rebuildDay } from "./route";
import type { ConsensusItem } from "../types";

/** 損得の基準の初期値: 2人で並ぶ時間を1時間減らすのに $40 まで払う */
export const DEFAULT_VALUE_PER_HOUR = 40;

/**
 * Single Pass の値段の例（1人1本、ドル）。2026年の上限の例（トロン・ガーディアンズ・アバター $25、七人のこびと・ライズは仮に $20）。
 * 日によって変わるので、公式アプリで見た値段を入れてもらう
 */
export const SINGLE_PASS_PRICE_EXAMPLE: Readonly<Record<string, number>> = {
  tron: 25,
  guardians: 25,
  "flight-of-passage": 25,
  "seven-dwarfs": 20,
  "rise-of-the-resistance": 20,
};
const SINGLE_FALLBACK = 20;

export type Verdict = "buy" | "skip" | "early";

export interface PassValue {
  /** 2人分の値段（ドル） */
  price: number;
  /** 2人が公式アプリで見た値段か（false = 例の値段） */
  entered: boolean;
  /** 減る並ぶ時間（分） */
  minutes: number;
  /** 1時間あたりの値段（ドル）。減る時間がなければ null */
  perHour: number | null;
  /** buy = 買い得、skip = 見送り、early = 朝イチで乗るので不要 */
  verdict: Verdict;
}

const judge = (price: number, minutes: number, valuePerHour: number): { perHour: number | null; verdict: Verdict } => {
  if (minutes <= 0) return { perHour: null, verdict: "skip" };
  const perHour = Math.round((price / (minutes / 60)) * 10) / 10;
  return { perHour, verdict: perHour <= valuePerHour ? "buy" : "skip" };
};

export const valuePerHourOf = (plan: Plan): number => plan.valuePerHour ?? DEFAULT_VALUE_PER_HOUR;
export const singleKey = (date: string, rideId: string): string => `${date}:${rideId}`;

/** その日の Multi Pass の損得（2人分） */
export function multiValue(plan: Plan, date: string, rideById: (id: string) => Ride | undefined): PassValue | null {
  const day = plan.days.find((d) => d.date === date);
  if (!day) return null;
  const entered = plan.prices?.multi?.[date];
  const price = (entered ?? MULTI_PASS_PRICE_EXAMPLE[day.morningPark]) * 2;
  const diff = multiPassDiff(plan, date, rideById);
  const minutes = diff?.minutes ?? 0;
  return { price, entered: entered !== undefined, minutes, ...judge(price, minutes, valuePerHourOf(plan)) };
}

const busy = (d: DayPlan, rideById: (id: string) => Ride | undefined): number => dayTimes(d, rideById).busy;
const withItem = (d: DayPlan, rideId: string, f: (i: PlanItem) => PlanItem): DayPlan => ({ ...d, items: d.items.map((i) => (i.rideId === rideId ? f(i) : i)) });

/** 作戦に入っている Single Pass の対象ごとの損得（2人分）。朝イチで乗るものは「不要」 */
export function singleValues(plan: Plan, rideById: (id: string) => Ride | undefined): { date: string; ride: Ride; item: PlanItem; value: PassValue }[] {
  return plan.days.flatMap((d) =>
    d.items.flatMap((item) => {
      const ride = rideById(item.rideId);
      if (!ride || ride.lightningLane !== "single") return [];
      const entered = plan.prices?.single?.[singleKey(d.date, ride.id)];
      const price = (entered ?? SINGLE_PASS_PRICE_EXAMPLE[ride.id] ?? SINGLE_FALLBACK) * 2;
      if (item.method === "early") return [{ date: d.date, ride, item, value: { price, entered: entered !== undefined, minutes: 0, perHour: null, verdict: "early" as const } }];
      // 並ぶ場合と Single Pass の場合の差（その時刻の待ち時間の目安で）
      const { when: _w, ...plain } = item;
      const asStandby = withItem(d, ride.id, () => ({ ...plain, method: "standby" }));
      const asSingle = withItem(d, ride.id, () => ({ ...plain, method: "single" }));
      const minutes = Math.max(0, Math.round((busy(asStandby, rideById) - busy(asSingle, rideById)) / 5) * 5);
      return [{ date: d.date, ride, item, value: { price, entered: entered !== undefined, minutes, ...judge(price, minutes, valuePerHourOf(plan)) } }];
    }),
  );
}

/** 全部おすすめどおりに買った場合の合計（2人分） */
export function passTotals(plan: Plan, rideById: (id: string) => Ride | undefined): { price: number; minutes: number; multiDays: number; singles: number } {
  const multis = plan.days.flatMap((d) => {
    const v = multiValue(plan, d.date, rideById);
    return v && v.verdict === "buy" ? [v] : [];
  });
  const singles = singleValues(plan, rideById).filter((x) => x.value.verdict === "buy");
  return {
    price: [...multis, ...singles.map((x) => x.value)].reduce((s, v) => s + v.price, 0),
    minutes: [...multis, ...singles.map((x) => x.value)].reduce((s, v) => s + v.minutes, 0),
    multiDays: multis.length,
    singles: singles.length,
  };
}

/**
 * おすすめどおりにする: 買い得の日は Multi Pass を使い、買い得でない Single Pass は買わない（並ぶ）。
 * そのあと、すべての日を組み直す（予定は減らさない）
 */
export function applyPassAdvice(plan: Plan, consensus: readonly ConsensusItem[], rideById: (id: string) => Ride | undefined): Plan {
  const skip = new Set(plan.skipSingle ?? []);
  for (const x of singleValues(plan, rideById)) {
    if (x.value.verdict === "buy") skip.delete(x.ride.id);
    else if (x.value.verdict === "skip") skip.add(x.ride.id);
  }
  let p: Plan = { ...plan, skipSingle: [...skip] };
  if (skip.size === 0) {
    const { skipSingle: _s, ...rest } = p;
    p = rest;
  }
  for (const d of plan.days) {
    const v = multiValue(plan, d.date, rideById);
    if (v) p = setDayMultiPass(p, d.date, v.verdict === "buy", rideById);
  }
  for (const d of p.days) p = rebuildDay(p, d.date, consensus, rideById);
  return p;
}

/** 値段を入れる（null で消す。例の値段に戻る） */
export function setPassPrice(plan: Plan, kind: "multi" | "single", key: string, price: number | null): Plan {
  const cur = { ...(plan.prices?.[kind] ?? {}) };
  if (price === null || !(price > 0)) delete cur[key];
  else cur[key] = price;
  const prices = { ...(plan.prices ?? {}), [kind]: cur };
  if (Object.keys(cur).length === 0) delete prices[kind];
  const { prices: _p, ...rest } = plan;
  return Object.keys(prices).length > 0 ? { ...rest, prices } : rest;
}

/** 予定ごとの「買うべき時短パス」のおすすめ（キー: "日付:rideId"）と、Multi Pass がお得な日 */
export interface PassAdvice {
  kind: "single" | "multi";
  value: PassValue;
}

export function passAdvice(plan: Plan, rideById: (id: string) => Ride | undefined): { items: Map<string, PassAdvice>; multiDays: Map<string, PassValue> } {
  const items = new Map<string, PassAdvice>();
  const multiDays = new Map<string, PassValue>();
  // Single Pass: 損得の判定で「買い得」のもの（朝イチで乗るものは不要なので出さない）
  for (const x of singleValues(plan, rideById)) if (x.value.verdict === "buy") items.set(singleKey(x.date, x.ride.id), { kind: "single", value: x.value });
  // Multi Pass: 「買い得」の日の、Multi Pass で乗れる予定（朝イチ・Single Pass 専用・食事は除く）
  for (const d of plan.days) {
    const v = multiValue(plan, d.date, rideById);
    if (!v || v.verdict !== "buy") continue;
    multiDays.set(d.date, v);
    for (const it of d.items) {
      const r = rideById(it.rideId);
      if (r?.lightningLane === "multi" && it.method !== "early" && it.method !== "meal") items.set(singleKey(d.date, r.id), { kind: "multi", value: v });
    }
  }
  return { items, multiDays };
}
