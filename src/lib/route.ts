import { COORDS } from "../data/coords";
import { rideById } from "../data/rides";
import { distanceKm } from "./location";
import type { ConsensusItem, Rank, Ride } from "../types";
import { SLOT_ORDER, placeParkDay, type DayPlan, type Entry, type Plan, type PlanItem } from "./plan";

const pos = (id: string): { lat: number; lng: number } | null => {
  const c = COORDS[id];
  return c ? { lat: c[0], lng: c[1] } : null;
};

/**
 * 1日の順番を「近い順」に並べ直す。時間の枠（朝イチ→午前→昼→午後→夕食→夜）は崩さず、
 * 枠の中だけを、直前にいた場所からいちばん近いものを次に選ぶ方法で並べる（歩く距離を減らす）。
 */
export function orderByRoute(items: readonly PlanItem[]): PlanItem[] {
  const out: PlanItem[] = [];
  let here: { lat: number; lng: number } | null = null;
  for (const slot of SLOT_ORDER) {
    // 午前の枠に朝食があれば、その枠のいちばん初めに（食べてから回る）
    const inSlot = items.filter((i) => i.slot === slot);
    // 開園直後に並ぶものは、午前のいちばん初め（朝食より先。開園直後がいちばん空く）
    const opens = slot === "am" ? inSlot.filter((i) => i.when === "open") : [];
    for (const o of opens) {
      out.push(o);
      here = pos(o.rideId) ?? here;
    }
    const meals = slot === "am" ? inSlot.filter((i) => i.method === "meal") : [];
    for (const m of meals) {
      out.push(m);
      here = pos(m.rideId) ?? here;
    }
    const rest = inSlot.filter((i) => !meals.includes(i) && !opens.includes(i));
    // 夜の枠は、上演時刻の早い順（スターライト 19:45 → 花火 21:00 など）。道順より時刻を優先する
    if (slot === "night") {
      // 夜に並ぶ乗り物は、夜のショーの前に
      const showAt = (i: PlanItem): string => (i.when === "night" ? "00:00" : (rideById(i.rideId)?.showAt ?? "20:30"));
      rest.sort((a, b) => showAt(a).localeCompare(showAt(b)));
      for (const it of rest) {
        out.push(it);
        here = pos(it.rideId) ?? here;
      }
      continue;
    }
    while (rest.length > 0) {
      let best = 0;
      if (here) {
        let bestKm = Infinity;
        rest.forEach((it, i) => {
          const p = pos(it.rideId);
          const km = p && here ? distanceKm(here, p) : Infinity;
          if (km < bestKm) {
            bestKm = km;
            best = i;
          }
        });
      }
      const [next] = rest.splice(best, 1);
      if (!next) break;
      out.push(next);
      here = pos(next.rideId) ?? here;
    }
  }
  return out;
}

/**
 * 1日を近い順に組み直す。午前・午後の乗り物やグリーティング（時刻の決まったショーと食事は除く）は
 * いったん1本の道順にまとめ、前半を午前・後半を午後に振り分け直す（行ったり来たりを減らす）
 */
export function routeDay(d: DayPlan): DayPlan {
  // 2人が並べ替えた日は、その並びのまま
  if (d.manualOrder) return d;
  const movable = (i: PlanItem): boolean => (i.slot === "am" || i.slot === "pm") && i.method !== "show" && i.method !== "meal" && !i.pinned && !i.when;
  const flex = d.items.filter(movable);
  if (flex.length > 1) {
    const early = d.items.filter((i) => i.slot === "early");
    // 朝イチの場所から、近い順にたどる
    const path = orderByRoute([...early, ...flex.map((i) => ({ ...i, slot: "am" as const }))]).filter((i) => i.slot === "am" && !early.includes(i));
    const half = Math.ceil(path.length / 2);
    const reassigned = path.map((i, idx) => ({ ...i, slot: idx < half ? ("am" as const) : ("pm" as const) }));
    return { ...d, items: orderByRoute([...d.items.filter((i) => !movable(i)), ...reassigned]) };
  }
  return { ...d, items: orderByRoute(d.items) };
}

/** 作戦のすべての日を、いつも「近い順」にしておく（作った直後も、手で直した後も） */
export const optimizePlan = (plan: Plan): Plan => ({ ...plan, days: plan.days.map(routeDay) });

/** 1日に歩く距離のおおよそ（km、パーク間の移動は除く） */
export function walkKm(items: readonly PlanItem[], parkOf: (id: string) => string | undefined): number {
  let total = 0;
  let prev: { lat: number; lng: number; park: string | undefined } | null = null;
  for (const it of items) {
    const p = pos(it.rideId);
    if (!p) continue;
    const park = parkOf(it.rideId);
    if (prev && prev.park === park) total += distanceKm(prev, p) * 1.4; // 道は直線より長い
    prev = { ...p, park };
  }
  return total;
}

const RANK_SORT: Record<Rank, number> = { S: 0, A: 1, B: 2 };

/**
 * その日だけを組み直す（入っている予定は減らさない）。朝イチ（2人が決めたものを優先）→ 開園直後・夜に並ぶ → Single Pass・Multi Pass・並ぶ、
 * の順に乗り方と時間の枠を決め直し、近い順に並べる。手で並べた順は外す。
 * 食事・夕方からの別のパークの予定はそのまま。お土産・余裕・自分で決めた時刻・手で入れた印は引き継ぐ
 */
export function rebuildDay(plan: Plan, date: string, consensus: readonly ConsensusItem[], rideById: (id: string) => Ride | undefined): Plan {
  const day = plan.days.find((d) => d.date === date);
  if (!day) return plan;
  const keep = day.items.filter((i) => {
    const r = rideById(i.rideId);
    return !r || i.method === "meal" || r.kind === "dining" || r.park !== day.morningPark;
  });
  const order = (id: string): number => {
    const k = consensus.findIndex((c) => c.rideId === id);
    return k < 0 ? 999 : k;
  };
  const rank = (id: string): Rank => consensus.find((c) => c.rideId === id)?.rank ?? "B";
  const pool: Entry[] = day.items
    .filter((i) => !keep.includes(i))
    .flatMap((i): Entry[] => {
      const r = rideById(i.rideId);
      return r ? [{ ride: r, rank: rank(i.rideId), order: order(i.rideId) }] : [];
    })
    .sort((a, b) => RANK_SORT[a.rank] - RANK_SORT[b.rank] || a.order - b.order);
  const { manualOrder: _m, items: _i, ...base } = day;
  const fresh: DayPlan = { ...base, items: [] };
  placeParkDay(fresh, pool, new Set(), { allowB: true, noLimit: true, ...(plan.earlyPick ? { earlyPick: plan.earlyPick } : {}), ...(plan.skipSingle ? { skipSingle: plan.skipSingle } : {}) });
  const orig = new Map(day.items.map((i) => [i.rideId, i]));
  const placedIds = new Set(fresh.items.map((i) => i.rideId));
  const rebuilt = fresh.items.map((i): PlanItem => {
    const o = orig.get(i.rideId);
    if (!o) return i;
    const { slot: _s, method: _me, when: _w, pinned: _p, ...extra } = o;
    return { ...extra, ...i };
  });
  const leftovers = pool.flatMap((e) => (placedIds.has(e.ride.id) ? [] : (orig.get(e.ride.id) ?? [])));
  const next = routeDay({ ...base, items: [...rebuilt, ...keep, ...leftovers] });
  return { ...plan, days: plan.days.map((d) => (d.date === date ? next : d)) };
}
