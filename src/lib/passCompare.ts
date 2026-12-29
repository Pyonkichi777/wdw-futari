import type { ParkId, Ride } from "../types";
import { dayTimes } from "./bookTimes";
import { setDayMultiPass, type Plan } from "./plan";

/** Multi Pass の値段の例（1人1日、ドル。2026年4月の例。日によって変わるので買う前に公式アプリで確認） */
export const MULTI_PASS_PRICE_EXAMPLE: Record<ParkId, number> = { MK: 39, EP: 32, HS: 37, AK: 25 };

/**
 * その日に Multi Pass を使った場合と使わない場合の違い（2人分）。
 * minutes = 使うと短くなる時間（並ぶ待ちの合計の差）、price = 2人分の値段の例。差がなければ null
 */
export function multiPassDiff(plan: Plan, date: string, rideById: (id: string) => Ride | undefined): { minutes: number; price: number } | null {
  const day = plan.days.find((d) => d.date === date);
  if (!day) return null;
  const on = day.multiPass === true;
  const other = setDayMultiPass(plan, date, !on, rideById).days.find((d) => d.date === date);
  if (!other) return null;
  const busy = (d: typeof day): number => dayTimes(d, rideById).busy;
  const minutes = on ? busy(other) - busy(day) : busy(day) - busy(other);
  if (minutes <= 0) return null;
  return { minutes: Math.round(minutes / 5) * 5, price: MULTI_PASS_PRICE_EXAMPLE[day.morningPark] * 2 };
}
