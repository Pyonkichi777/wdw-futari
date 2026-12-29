import type { LightningLane, ParkId, Ride } from "../types";

/**
 * 公式の時短パスの対象（public/ll.json）。毎朝の巡回が公式の「Lightning Lane Passes」ページから取り込む。
 * アプリはこれを読み、乗り物の時短パスの区分（Single Pass／Multi Pass 人気グループ・そのほか／なし）を公式の最新に合わせる
 */
export interface LlFeed {
  fetchedAt: string;
  sourceUrl: string;
  /** rideId → 区分（一覧にない乗り物は「なし」） */
  official: Record<string, { ll: LightningLane; tier?: 1 }>;
  /** 一覧を読み取れたパーク */
  parks: ParkId[];
  /** 改装などで休止（旅行の時点で） */
  closed: string[];
  /** 公式の注記（「〜から休止」など） */
  notes: { park: string; name: string; note: string }[];
}

const PARK_IDS: readonly ParkId[] = ["MK", "EP", "HS", "AK"];

/** ll.json を読み取る（壊れた値は捨てる。使えなければ null） */
export function parseLlFeed(data: unknown): LlFeed | null {
  if (typeof data !== "object" || data === null) return null;
  const o = data as Record<string, unknown>;
  const raw = typeof o.official === "object" && o.official !== null ? (o.official as Record<string, unknown>) : null;
  if (!raw) return null;
  const official: LlFeed["official"] = {};
  for (const [id, v] of Object.entries(raw)) {
    if (typeof v !== "object" || v === null) continue;
    const x = v as Record<string, unknown>;
    if (x.ll === "single" || x.ll === "multi") official[id] = { ll: x.ll, ...(x.tier === 1 ? { tier: 1 as const } : {}) };
  }
  const parksRaw = typeof o.parks === "object" && o.parks !== null ? Object.keys(o.parks) : [];
  const parks = PARK_IDS.filter((p) => parksRaw.includes(p));
  if (parks.length === 0 || Object.keys(official).length === 0) return null;
  const src = typeof o.source === "object" && o.source !== null ? (o.source as Record<string, unknown>) : {};
  return {
    fetchedAt: typeof o.fetchedAt === "string" ? o.fetchedAt : "",
    sourceUrl: typeof src.url === "string" ? src.url : "",
    official,
    parks,
    closed: Array.isArray(o.closed) ? o.closed.filter((x: unknown): x is string => typeof x === "string") : [],
    notes: Array.isArray(o.notes)
      ? o.notes.flatMap((n: unknown) => {
          if (typeof n !== "object" || n === null) return [];
          const x = n as Record<string, unknown>;
          return typeof x.park === "string" && typeof x.name === "string" && typeof x.note === "string" ? [{ park: x.park, name: x.name, note: x.note }] : [];
        })
      : [],
  };
}

export interface LlChange {
  ride: Ride;
  from: { ll: LightningLane; tier?: 1 | 2 };
  to: { ll: LightningLane; tier?: 1 | 2 };
}

const tierOf = (ll: LightningLane, tier: 1 | undefined, park: ParkId): 1 | 2 | undefined => (ll !== "multi" || park === "AK" ? undefined : tier === 1 ? 1 : 2);

/**
 * 公式の区分を乗り物のデータに当てる（その場で書き換える。読み取れたパークの乗り物だけ）。変わったものを返す。
 * アニマルキングダムは人気グループの分けがない
 */
export function applyLlFeed(feed: LlFeed, rides: readonly Ride[]): LlChange[] {
  const changes: LlChange[] = [];
  for (const r of rides) {
    if (!feed.parks.includes(r.park) || r.kind === "dining" || r.kind === "greet" || r.kind === "walk") continue;
    const o = feed.official[r.id];
    const ll: LightningLane = o?.ll ?? "none";
    const tier = tierOf(ll, o?.tier, r.park);
    const curTier = r.lightningLane === "multi" && r.park !== "AK" ? (r.multiPassTier ?? 2) : undefined;
    if (ll === r.lightningLane && tier === curTier) continue;
    changes.push({ ride: r, from: { ll: r.lightningLane, ...(curTier ? { tier: curTier } : {}) }, to: { ll, ...(tier ? { tier } : {}) } });
    const m = r as { lightningLane: LightningLane; multiPassTier?: 1 | 2 };
    m.lightningLane = ll;
    if (tier) m.multiPassTier = tier;
    else delete m.multiPassTier;
  }
  return changes;
}

/** 今のアプリに当たっている公式の一覧の状態（画面の「公式で○月○日に確認」に使う） */
export const llStatus: { checkedAt: string | null; changes: LlChange[]; feed: LlFeed | null } = { checkedAt: null, changes: [], feed: null };

/** 読み込んだ一覧を当て、状態を覚える */
export function takeLlFeed(feed: LlFeed, rides: readonly Ride[]): void {
  llStatus.changes = [...llStatus.changes, ...applyLlFeed(feed, rides)];
  llStatus.checkedAt = feed.fetchedAt || null;
  llStatus.feed = feed;
}

/** public/ll.json を読む（まだ無ければ null） */
export async function fetchLlFeed(): Promise<LlFeed | null> {
  const res = await fetch(`${import.meta.env.BASE_URL}ll.json?t=${Date.now()}`, { cache: "no-store" });
  if (!res.ok) return null;
  return parseLlFeed(await res.json().catch(() => null));
}
