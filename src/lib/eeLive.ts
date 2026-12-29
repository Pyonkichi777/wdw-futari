import type { ParkId, Ride } from "../types";

/**
 * 公式の開園前入園（Early Theme Park Entry）の対象（public/ee.json）。毎朝の巡回が公式のページから取り込む。
 * アプリはこれを読み、乗り物の「開園前入園の対象か」を公式の最新に合わせる
 */
export interface EeFeed {
  fetchedAt: string;
  /** 対象の rideId */
  official: ReadonlySet<string>;
  /** 一覧を読み取れたパーク */
  parks: ParkId[];
}

const PARK_IDS: readonly ParkId[] = ["MK", "EP", "HS", "AK"];

export function parseEeFeed(data: unknown): EeFeed | null {
  if (typeof data !== "object" || data === null) return null;
  const o = data as Record<string, unknown>;
  const raw = typeof o.official === "object" && o.official !== null ? (o.official as Record<string, unknown>) : null;
  if (!raw) return null;
  const official = new Set(Object.entries(raw).flatMap(([k, v]) => (v === true ? [k] : [])));
  const parksRaw = typeof o.parks === "object" && o.parks !== null ? Object.keys(o.parks) : [];
  const parks = PARK_IDS.filter((p) => parksRaw.includes(p));
  if (parks.length === 0 || official.size === 0) return null;
  return { fetchedAt: typeof o.fetchedAt === "string" ? o.fetchedAt : "", official, parks };
}

export interface EeChange {
  ride: Ride;
  to: boolean;
}

/** 公式の対象を乗り物のデータに当てる（読み取れたパークの乗り物・ショーだけ。食事・グリーティングは触らない）。変わったものを返す */
export function applyEeFeed(feed: EeFeed, rides: readonly Ride[]): EeChange[] {
  const changes: EeChange[] = [];
  for (const r of rides) {
    if (!feed.parks.includes(r.park) || r.kind === "dining" || r.kind === "greet" || r.kind === "walk") continue;
    const want = feed.official.has(r.id);
    if (want === r.earlyEntry) continue;
    (r as { earlyEntry: boolean }).earlyEntry = want;
    changes.push({ ride: r, to: want });
  }
  return changes;
}

/** 今のアプリに当たっている状態（画面の「公式で○日に確認」に使う） */
export const eeStatus: { checkedAt: string | null; changes: EeChange[] } = { checkedAt: null, changes: [] };

export function takeEeFeed(feed: EeFeed, rides: readonly Ride[]): void {
  eeStatus.changes = [...eeStatus.changes, ...applyEeFeed(feed, rides)];
  eeStatus.checkedAt = feed.fetchedAt || null;
}

export async function fetchEeFeed(): Promise<EeFeed | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}ee.json?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return null;
  return parseEeFeed(await res.json().catch(() => null));
}
