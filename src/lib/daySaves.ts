import type { ParkId, PersonId } from "../types";
import { parsePlan, type DayPlan, type Plan } from "./plan";

/** 1日（そのパーク）だけの保存。2人で共有。戻すときは、今そのパークに行く日に戻す */
export interface DaySave {
  id: string;
  by: PersonId;
  savedAt: number;
  name: string;
  /** 朝のパーク（戻す先を決める） */
  park: ParkId;
  /** 保存したときのその日（予定・並び・休憩・Multi Pass・自分で決めた時刻など） */
  day: DayPlan;
  /** 戻す前に自動で残したもの */
  auto?: true;
}

/** 2人合計の上限。超えたら、保存した人のいちばん古いもの（自動の保存を先に）から消す */
export const MAX_DAY_SAVES = 30;

const isPerson = (v: unknown): v is PersonId => v === "toshi" || v === "tsuma";
const isPark = (v: unknown): v is ParkId => v === "MK" || v === "EP" || v === "HS" || v === "AK";

export function parseDaySaves(data: unknown): DaySave[] {
  const items = typeof data === "object" && data !== null ? (data as Record<string, unknown>).items : null;
  if (!Array.isArray(items)) return [];
  return items
    .flatMap((x: unknown): DaySave[] => {
      if (typeof x !== "object" || x === null) return [];
      const o = x as Record<string, unknown>;
      if (typeof o.id !== "string" || !isPerson(o.by) || typeof o.savedAt !== "number" || typeof o.name !== "string" || !isPark(o.park)) return [];
      // 1日分も作戦と同じ読み方で読み直す（壊れた予定は捨てる）
      const day = parsePlan({ days: [o.day] }).days[0];
      if (!day) return [];
      return [{ id: o.id, by: o.by, savedAt: o.savedAt, name: o.name, park: o.park, day, ...(o.auto === true ? { auto: true as const } : {}) }];
    })
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function addDaySave(list: readonly DaySave[], item: DaySave): DaySave[] {
  const next = [item, ...list];
  if (next.length <= MAX_DAY_SAVES) return next;
  const own = next.filter((s) => s.by === item.by && s.id !== item.id).sort((a, b) => Number(b.auto ?? false) - Number(a.auto ?? false) || a.savedAt - b.savedAt)[0];
  const drop = own ?? [...next].sort((a, b) => a.savedAt - b.savedAt)[0];
  return next.filter((s) => s.id !== drop?.id);
}

export const removeDaySave = (list: readonly DaySave[], id: string): DaySave[] => list.filter((s) => s.id !== id);

export const toStoredDaySaves = (list: readonly DaySave[]): { items: unknown[] } => ({ items: JSON.parse(JSON.stringify(list)) as unknown[] });

export const newDaySaveId = (): string => `d${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** 今そのパークに行く日（朝のパーク）。保存したときと同じ日付が同じパークならその日、なければ最初の日 */
export function targetDay(plan: Plan, save: DaySave): DayPlan | undefined {
  const same = plan.days.find((d) => d.date === save.day.date && d.morningPark === save.park);
  return same ?? plan.days.find((d) => d.morningPark === save.park);
}

/**
 * 保存した1日を戻す（その日だけ入れ替える。日付はそのまま）。戻す日 toDate を選ばなければ、今そのパークに行く日。
 * 別のパークの日に戻したときは、その日のパーク（朝・夕方）も保存した内容にし、作戦全体を組み直してもそのパークのままになるよう固定する。
 * 戻した日は手で並べた日として扱う（自動で並べ直さない）。戻す日がなければ null
 */
export function restoreDay(plan: Plan, save: DaySave, toDate?: string): { plan: Plan; date: string; parkChanged: boolean } | null {
  const target = toDate ? plan.days.find((d) => d.date === toDate) : targetDay(plan, save);
  if (!target) return null;
  const { date: _d, ...saved } = save.day;
  const next: DayPlan = { ...saved, date: target.date, manualOrder: true };
  const parkChanged = target.morningPark !== save.park;
  const fixedParks = parkChanged ? { ...(plan.fixedParks ?? {}), [target.date]: save.park } : plan.fixedParks;
  return {
    plan: { ...plan, ...(fixedParks ? { fixedParks } : {}), days: plan.days.map((d) => (d.date === target.date ? next : d)) },
    date: target.date,
    parkChanged,
  };
}

/** その日の予定のうち、ほかの日にも入っているもの（rideId → 入っているほかの日付） */
export function duplicatesOf(plan: Plan, date: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const day = plan.days.find((d) => d.date === date);
  if (!day) return out;
  for (const it of day.items) {
    const others = plan.days.filter((d) => d.date !== date && d.items.some((i) => i.rideId === it.rideId)).map((d) => d.date);
    if (others.length > 0) out.set(it.rideId, others);
  }
  return out;
}

/** 同じ予定が2日以上にあるとき、選んだ日にだけ残す */
export function keepOnlyOn(plan: Plan, rideId: string, date: string): Plan {
  return { ...plan, days: plan.days.map((d) => (d.date === date ? d : { ...d, items: d.items.filter((i) => i.rideId !== rideId) })) };
}
